import { getTranslations, setRequestLocale } from "next-intl/server";
import { MessageCircle } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Card, DamageChip, EmptyState, GradeBadge, PageHeader, StatusPill, btn, field } from "@/components/ui";
import { Link } from "@/i18n/routing";
import { addProvider, openServiceOrder, returnServiceUnit, setServiceCost } from "@/lib/actions";
import { GRADES, tnd, nameOf, type Named } from "@/lib/data";
import { day } from "@/lib/format";
import { createClient, getStaff } from "@/lib/supabase/server";

const input = field("md", "w-full");
const TYPE = "item_type(name_fr, name_ar, name_en)";

/** Service orders: what is waiting for repair or cleaning, what is away, where, and since when. */
export default async function RepairsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ unit?: string }> }) {
  const { locale } = await params;
  const { unit: asked } = await searchParams;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = await getStaff();
  const [{ data: waiting }, { data: orders }, { data: providers }] = await Promise.all([
    supabase.from("unit").select(`code, grade, damage_tags, ${TYPE}`).in("status", ["available", "in_inspection"]).eq("grade_provisional", false).or("grade.in.(D,E),damage_tags.cs.{needs_cleaning}").order("code").limit(200),
    supabase
      .from("service_order")
      .select(`id, kind, reason, expected_return, estimated_cost_tnd, actual_cost_tnd, created_at, closed_at, provider(name, phone), service_order_unit(unit_id, returned_at, grade_after, unit(code, grade, ${TYPE}))`)
      .order("closed_at", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("provider").select("id, name, service, phone, address").order("name"),
  ]);
  const t = await getTranslations("repairs");
  const canLead = ["admin", "manager", "team_lead"].includes(staff?.role ?? "");
  const today = new Date().toISOString().slice(0, 10);
  const name = (x: Named | null | undefined) => (x ? nameOf(x, locale) : "");
  const phone = (p: string) => (
    <a href={`https://wa.me/${p.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
      <MessageCircle className="size-3.5" aria-hidden /> <span dir="ltr">{p}</span>
    </a>
  );

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div className="grid min-w-0 gap-4 xl:col-span-2">
          <Card title={t("ordersTitle")} pad={false}>
            {!orders?.length ? (
              <EmptyState title={t("noOrders")} hint={t("noOrdersHint")} />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {orders.map((o) => {
                  const overdue = !o.closed_at && o.expected_return != null && o.expected_return < today;
                  return (
                    <li key={o.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold">{t(`kind.${o.kind as "repair"}`)} · {o.provider?.name ?? t("workshop")}</span>
                        <StatusPill tone={o.closed_at ? "green" : overdue ? "red" : "amber"}>{t(o.closed_at ? "closed" : overdue ? "overdue" : "open")}</StatusPill>
                        {o.provider?.phone && !o.closed_at && phone(o.provider.phone)}
                      </div>
                      <p className="mt-0.5 text-[12.5px] text-faint">
                        {[t("sent", { date: day(o.created_at, locale) }), o.expected_return && t("expectedOn", { date: day(o.expected_return, locale) }), o.estimated_cost_tnd != null && t("estimated", { cost: tnd(o.estimated_cost_tnd) }), o.reason].filter(Boolean).join(" · ")}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {o.service_order_unit.map((x) => (
                          <li key={x.unit_id} className="flex flex-wrap items-center gap-2">
                            <Link href={`/units/${x.unit.code}`} className="code font-semibold hover:text-primary">{x.unit.code}</Link>
                            <span className="min-w-0 flex-1 truncate" dir="auto">{name(x.unit.item_type)}</span>
                            {x.returned_at || !canLead ? (
                              <GradeBadge grade={x.grade_after ?? x.unit.grade} variant="letter" />
                            ) : (
                              <ActionForm action={returnServiceUnit} className="flex flex-wrap items-center gap-2">
                                <input type="hidden" name="order" value={o.id} />
                                <input type="hidden" name="unit" value={x.unit_id} />
                                <select name="grade" aria-label={t("gradeAfter", { code: x.unit.code })} defaultValue={o.kind === "repair" && x.unit.grade > "B" ? "B" : x.unit.grade} className={field("md", "w-20")}>
                                  {GRADES.map((g) => <option key={g}>{g}</option>)}
                                </select>
                                <button type="submit" className={btn("secondary")}>{t("back")}</button>
                              </ActionForm>
                            )}
                          </li>
                        ))}
                      </ul>
                      {canLead ? (
                        <ActionForm action={setServiceCost} className="mt-3 flex flex-wrap items-center gap-2" done={t("costSaved")}>
                          <input type="hidden" name="order" value={o.id} />
                          <label className="flex items-center gap-2"><span className="text-muted">{t("actualCost")}</span>
                            <input name="cost" key={o.actual_cost_tnd} type="number" min={0} step="0.001" defaultValue={o.actual_cost_tnd ?? ""} className={field("md", "w-28 tabular-nums")} />
                          </label>
                          <button type="submit" className={btn("ghost")}>{t("save")}</button>
                        </ActionForm>
                      ) : (
                        o.actual_cost_tnd != null && <p className="mt-2 text-muted">{t("actualCost")} : {tnd(o.actual_cost_tnd)}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="grid min-w-0 gap-4">
          <Card title={t("waitingTitle", { n: waiting?.length ?? 0 })}>
            <ActionForm action={openServiceOrder} className="grid gap-3" done={t("orderOpened")}>
              {waiting?.length ? (
                <ul className="max-h-80 space-y-1 overflow-y-auto">
                  {waiting.map((x) => (
                    <li key={x.code}>
                      <label className="flex min-h-9 flex-wrap items-center gap-2">
                        {canLead && <input type="checkbox" name="unit" value={x.code} className="size-4 accent-primary" />}
                        <GradeBadge grade={x.grade} variant="letter" />
                        <span className="code">{x.code}</span>
                        <span className="min-w-0 flex-1 truncate text-muted" dir="auto">{name(x.item_type)}</span>
                        {x.damage_tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">{t("waitingNone")}</p>
              )}
              {canLead && (
                <>
                  <label className="grid gap-1.5"><span className="label">{t("more")}</span><input name="more" defaultValue={asked} placeholder="CE-CHR-000412, …" dir="ltr" className={input} /></label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1.5"><span className="label">{t("type")}</span>
                      <select name="kind" className={input}>{(["repair", "cleaning"] as const).map((k) => <option key={k} value={k}>{t(`kind.${k}`)}</option>)}</select>
                    </label>
                    <label className="grid gap-1.5"><span className="label">{t("where")}</span>
                      <select name="provider" className={input}>
                        <option value="">{t("workshop")}</option>
                        {(providers ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1.5"><span className="label">{t("expected")}</span><input name="expected" type="date" min={today} className={input} /></label>
                    <label className="grid gap-1.5"><span className="label">{t("estimate")}</span><input name="estimate" type="number" min={0} step="0.001" className={input} /></label>
                  </div>
                  <label className="grid gap-1.5"><span className="label">{t("reason")}</span><input name="reason" maxLength={500} className={input} /></label>
                  <button type="submit" className={btn("primary")}>{t("send")}</button>
                </>
              )}
            </ActionForm>
          </Card>

          <Card title={t("providersTitle")}>
            <ul className="space-y-2">
              {(providers ?? []).map((p) => (
                <li key={p.id}>
                  <div className="font-semibold">{p.name} <span className="font-normal text-faint">· {t(`service.${p.service as "both"}`)}</span></div>
                  <div className="flex flex-wrap gap-x-3 text-[13px] text-muted">{p.phone && phone(p.phone)}{p.address}</div>
                </li>
              ))}
            </ul>
            {canLead && (
              <ActionForm action={addProvider} className="mt-4 grid gap-3 border-t border-border pt-4">
                <label className="grid gap-1.5"><span className="label">{t("name")}</span><input name="name" required maxLength={120} className={input} /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1.5"><span className="label">{t("type")}</span>
                    <select name="service" className={input}>{(["repair", "cleaning", "both"] as const).map((k) => <option key={k} value={k}>{t(`service.${k}`)}</option>)}</select>
                  </label>
                  <label className="grid gap-1.5"><span className="label">{t("phone")}</span><input name="phone" type="tel" maxLength={40} dir="ltr" placeholder="+216 …" className={input} /></label>
                </div>
                <label className="grid gap-1.5"><span className="label">{t("address")}</span><input name="address" maxLength={200} className={input} /></label>
                <button type="submit" className={btn("secondary")}>{t("addProvider")}</button>
              </ActionForm>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
