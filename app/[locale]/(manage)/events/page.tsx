import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { Card, EmptyState, PageHeader, Progress, StatusPill, btn, field as fieldStyle } from "@/components/ui";
import { createEvent } from "@/lib/actions";
import { EVENT_TONE, RANKS } from "@/lib/data";
import { day } from "@/lib/format";
import { createClient, getStaff } from "@/lib/supabase/server";

const KINDS = ["wedding", "concert", "sport", "corporate", "other"] as const;
const CLIENT_TYPES = ["particulier", "particulier_plus", "professionnel"] as const;
const field = fieldStyle("md", "w-full");

export default async function EventsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ error?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { error } = await searchParams;
  const supabase = await createClient();
  const staff = await getStaff();
  const [{ data: events }, { data: progress }] = await Promise.all([
    supabase.from("event").select("id, code, name, city, out_date, event_date, return_date, status, client(name)").order("event_date", { ascending: false }).limit(200),
    supabase.from("event_progress").select("*").limit(1000),
  ]);
  const prog = new Map((progress ?? []).map((p) => [p.event_id, p]));
  const canManage = ["admin", "manager"].includes(staff?.role ?? "");
  const t = await getTranslations("event");
  const c = await getTranslations("common");

  return (
    <>
      <PageHeader title={t("listTitle")} subtitle={t("listSubtitle")} />
      {canManage && (
        <Card className="mb-4" title={t("newTitle")}>
          {error && <p role="alert" className="mb-3 rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">{t("newError")}</p>}
          <form action={createEvent} className="grid items-end gap-3 md:grid-cols-3 xl:grid-cols-6">
            <input type="hidden" name="locale" value={locale} />
            <label className="grid gap-1.5 xl:col-span-2"><span className="label">{t("f.name")}</span><input name="name" required maxLength={160} className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("f.kind")}</span>
              <select name="kind" className={field}>{KINDS.map((k) => <option key={k} value={k}>{t(`kindOf.${k}`)}</option>)}</select>
            </label>
            <label className="grid gap-1.5 xl:col-span-2"><span className="label">{t("f.client")}</span><input name="client" required maxLength={160} className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("f.clientType")}</span>
              <select name="clientType" className={field}>{CLIENT_TYPES.map((k) => <option key={k} value={k}>{t(`clientType.${k}`)}</option>)}</select>
            </label>
            <label className="grid gap-1.5"><span className="label">{t("f.rank")}</span>
              <select name="rank" className={field}>{RANKS.map((k) => <option key={k} value={k}>{c(`rank.${k}`)}</option>)}</select>
            </label>
            <label className="grid gap-1.5"><span className="label">{t("f.phone")}</span><input name="phone" maxLength={40} className={field} dir="ltr" /></label>
            <label className="grid gap-1.5"><span className="label">{t("f.venue")}</span><input name="venue" maxLength={160} className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("f.city")}</span><input name="city" maxLength={80} className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("d.out")}</span><input name="out" type="date" required className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("d.event")}</span><input name="date" type="date" required className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("d.return")}</span><input name="return" type="date" required className={field} /></label>
            <label className="grid gap-1.5"><span className="label">{t("f.deposit")}</span><input name="deposit" type="number" min={0} step="1" defaultValue={0} className={field} /></label>
            <label className="flex h-10 items-center gap-2"><input name="depositReceived" type="checkbox" className="size-4 accent-primary" /> {t("f.depositReceived")}</label>
            <button type="submit" className={btn("primary")}>{t("create")}</button>
          </form>
        </Card>
      )}
      <Card pad={false}>
        {!events?.length ? (
          <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="border-b border-border bg-bg/60">
                  {(["event", "client", "dates", "progress", "status"] as const).map((h) => <th key={h} className="label px-5 py-2.5 text-start">{t(`list.${h}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const p = prog.get(e.id);
                  return (
                    <tr key={e.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                      <td className="px-5 py-3">
                        <Link href={`/events/${e.code}`} className="font-semibold hover:text-primary">{e.name}</Link>
                        <div className="text-[12.5px] text-faint"><span className="code">{e.code}</span>{e.city && ` · ${e.city}`}</div>
                      </td>
                      <td className="px-5 py-3 text-muted">{e.client?.name}</td>
                      <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted">{day(e.out_date, locale)} → {day(e.return_date, locale)}</td>
                      <td className="px-5 py-3">
                        <Progress value={p?.picked ?? 0} max={p?.reserved ?? 0} />
                        <div className="mt-1 text-[12px] tabular-nums text-faint">{p?.picked ?? 0}/{p?.reserved ?? 0}</div>
                      </td>
                      <td className="px-5 py-3"><StatusPill tone={EVENT_TONE[e.status]}>{t(`statusOf.${e.status}`)}</StatusPill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
