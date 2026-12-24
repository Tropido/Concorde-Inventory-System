import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle, ChevronRight, MapPin, Phone } from "lucide-react";
import { Link } from "@/i18n/routing";
import { ActionForm } from "@/components/action-form";
import { EventLines, type Line } from "@/components/event-lines";
import { ClientRank } from "@/components/ranks";
import { Card, PageHeader, Progress, StatusPill, Steps, btn, field } from "@/components/ui";
import { reserveKit } from "@/lib/actions";
import { EVENT_TONE, tnd, nameOf, type Named } from "@/lib/data";
import { day } from "@/lib/format";
import { availability } from "@/lib/queries";
import { createClient, getStaff } from "@/lib/supabase/server";

const STEPS = ["reservation", "availability", "allocation", "picking", "dispatch", "onEvent", "return", "inspection", "disposition", "closing"] as const;
// Where each status sits on the ten-step lifecycle.
const STEP_OF = { reservation: 2, picking: 3, dispatched: 5, returned: 7, closed: 10, cancelled: 0 } as const;

export default async function EventPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const { data: e } = await supabase.from("event").select("*, client(id, name, type, phone, rank, rank_rule(max_grade, premium))").eq("code", id.toUpperCase()).maybeSingle();
  if (!e) notFound();
  const staff = await getStaff();
  const canManage = ["admin", "manager"].includes(staff?.role ?? "");
  const rule = e.client.rank_rule;
  const [{ data: rows }, { data: types }, { data: picks }, { data: progress }, { data: kits }, free] = await Promise.all([
    supabase.from("reservation_line").select("item_type_id, quantity").eq("event_id", e.id),
    supabase.from("item_type").select("id, name_fr, name_ar, name_en, consumable, premium").order("name_fr"),
    // shortcut: PostgREST returns at most 1,000 rows, so per-line counts cap there; move to a view for bigger events.
    supabase.from("movement").select("unit_id, unit:unit_id(item_type_id)").eq("event_id", e.id).eq("kind", "pick").limit(1000),
    supabase.from("event_progress").select("*").eq("event_id", e.id).maybeSingle(),
    supabase.from("kit").select("id, name_fr, name_ar, name_en, kit_line(item_type_id, quantity)").eq("archived", false).order("name_fr"),
    availability(supabase, e.out_date, e.return_date, rule.max_grade, e.id),
  ]);
  const name = (x: Named) => nameOf(x, locale);
  const typeOf = new Map((types ?? []).map((x) => [x.id, x]));
  // A premium line stays on the event when the client's rank is lowered later: it then shows as short.
  const blocked = (typeId: string) => !rule.premium && !!typeOf.get(typeId)?.premium;
  const freeOf = (typeId: string) => (blocked(typeId) ? 0 : (free.get(typeId) ?? 0));
  const pickedOf = (typeId: string) => new Set((picks ?? []).filter((p) => p.unit?.item_type_id === typeId).map((p) => p.unit_id)).size;
  const lines: Line[] = (rows ?? [])
    .map((l) => ({ itemTypeId: l.item_type_id, name: typeOf.has(l.item_type_id) ? name(typeOf.get(l.item_type_id)!) : "—", quantity: l.quantity, picked: pickedOf(l.item_type_id), free: freeOf(l.item_type_id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // How many whole kits still fit: the scarcest component decides, after what the event already reserves.
  const kitFree = (k: { kit_line: { item_type_id: string; quantity: number }[] }) =>
    Math.max(0, Math.min(...k.kit_line.map((l) => Math.floor((freeOf(l.item_type_id) - (rows?.find((r) => r.item_type_id === l.item_type_id)?.quantity ?? 0)) / l.quantity))));
  const usableKits = (kits ?? []).filter((k) => k.kit_line.length > 0);
  const short = lines.filter((l) => l.free < l.quantity);
  const open = e.status === "reservation" || e.status === "picking";
  const step = STEP_OF[e.status];
  const t = await getTranslations("event");
  const c = await getTranslations("common");

  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <Link href="/events" className="hover:text-text">{t("events")}</Link>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span className="text-text">{e.name}</span>
      </nav>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{e.name}<StatusPill tone={EVENT_TONE[e.status]}>{t(`statusOf.${e.status}`)}</StatusPill></span>}
        subtitle={<><span className="code">{e.code}</span> · {t(`kindOf.${e.kind as "wedding"}`)}{e.city && ` · ${e.city}`} · {day(e.event_date, locale)}</>}
      >
        {open && <Link href={`/w/pick?event=${e.code}`} className={btn("secondary")}>{t("openPick")}</Link>}
        {(e.status === "returned" || e.status === "closed" || e.status === "dispatched") && <Link href={`/events/${e.code}/report`} className={btn("primary")}>{t("openReport")}</Link>}
      </PageHeader>

      <Card className="mb-4" pad={false}>
        <div className="overflow-x-auto p-4">
          <Steps labels={STEPS.map((x) => t(`step.${x}`))} current={step} doneLabel={c("stepDone")} />
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid min-w-0 content-start gap-4 xl:col-span-2">
          {open && short.length > 0 && (
            <div className="rounded-card border border-grade-c/40 bg-grade-c-bg p-4 text-grade-c-fg" role="alert">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4" aria-hidden /> {t("conflictsTitle", { n: short.length })}
              </div>
              <ul className="mt-2 list-disc space-y-1 ps-6">
                {short.map((l) => <li key={l.itemTypeId}>{t("conflict", { item: l.name, need: l.quantity, free: Math.max(0, l.free) })}</li>)}
              </ul>
            </div>
          )}

          <EventLines
            eventId={e.id}
            lines={lines}
            editable={open && canManage}
            types={(types ?? []).filter((x) => !x.consumable).map((x) => ({ id: x.id, name: name(x), free: freeOf(x.id), premium: x.premium, blocked: blocked(x.id) }))}
          />

          {open && canManage && usableKits.length > 0 && (
            <Card title={t("kitTitle")} action={<span className="text-[12.5px] text-faint">{t("kitHint")}</span>}>
              <ActionForm action={reserveKit} className="flex flex-wrap items-end gap-3" done={t("kitDone")}>
                <input type="hidden" name="event" value={e.id} />
                <label className="grid min-w-0 flex-1 basis-48 gap-1.5"><span className="label">{t("kit")}</span>
                  <select name="kit" required className={field("md", "w-full")}>
                    {usableKits.map((k) => <option key={k.id} value={k.id}>{name(k)} — {t("freeCount", { n: kitFree(k) })}</option>)}
                  </select>
                </label>
                <label className="grid gap-1.5"><span className="label">{t("col.qty")}</span><input name="times" type="number" min={1} max={1000} defaultValue={1} required className={field("md", "w-24 tabular-nums")} /></label>
                <button type="submit" className={btn("secondary")}>{t("kitAdd")}</button>
              </ActionForm>
            </Card>
          )}

          <Card title={t("progressTitle")}>
            <div className="grid gap-5 md:grid-cols-3">
              {(["picked", "dispatched", "returned"] as const).map((k) => (
                <div key={k}>
                  <div className="flex justify-between">
                    <span className="font-semibold">{t(`progress.${k}`)}</span>
                    <span className="tabular-nums text-muted">{progress?.[k] ?? 0}/{k === "returned" ? (progress?.dispatched ?? 0) : (progress?.reserved ?? 0)}</span>
                  </div>
                  <Progress className="mt-2" value={progress?.[k] ?? 0} max={k === "returned" ? (progress?.dispatched ?? 0) : (progress?.reserved ?? 0)} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <Card title={t("client")} action={<StatusPill tone="blue">{t(`clientType.${e.client.type}`)}</StatusPill>}>
            <div className="font-semibold">{e.client.name}</div>
            {e.client.phone && (
              <div className="mt-1 inline-flex items-center gap-1.5 text-muted">
                <Phone className="size-3.5" aria-hidden /> <span dir="ltr">{e.client.phone}</span>
              </div>
            )}
            <ClientRank clientId={e.client.id} rank={e.client.rank} editable={canManage} />
            <p className="mt-3 rounded-control bg-bg p-3 text-[12.5px] text-muted">{t(`rule.${rule.max_grade as "A" | "B" | "C"}`)} {t(rule.premium ? "premiumYes" : "premiumNo")}</p>
          </Card>

          <Card title={t("venue")}>
            {(e.venue || e.city) && (
              <div className="mb-4 flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 text-faint" aria-hidden />
                <div>
                  <div className="font-semibold">{e.venue}</div>
                  <div className="text-muted">{e.city}</div>
                </div>
              </div>
            )}
            <ol className="space-y-2.5 border-s-2 border-border ps-4">
              {([["out", e.out_date], ["event", e.event_date], ["return", e.return_date]] as const).map(([k, date]) => (
                <li key={k} className="relative flex justify-between gap-2">
                  <span className="absolute -start-[21px] top-1.5 size-2.5 rounded-full bg-primary ring-2 ring-surface" />
                  <span className="font-medium">{t(`d.${k}`)}</span>
                  <span className="tabular-nums text-muted">{day(date, locale)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[12.5px] text-faint">{t("bufferNote")}</p>
          </Card>

          <Card title={t("deposit")} action={<StatusPill tone={e.deposit_received_at ? "green" : "amber"}>{t(e.deposit_received_at ? "depositReceived" : "depositPending")}</StatusPill>}>
            <dl className="space-y-2">
              {([
                [t("amount"), tnd(e.deposit_tnd)],
                [t("received"), e.deposit_received_at ? day(e.deposit_received_at, locale) : "—"],
                [t("deducted"), e.deposit_deducted_tnd != null ? tnd(e.deposit_deducted_tnd) : "—"],
                [t("refunded"), e.deposit_deducted_tnd != null ? tnd(Math.max(0, e.deposit_tnd - e.deposit_deducted_tnd)) : "—"],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
