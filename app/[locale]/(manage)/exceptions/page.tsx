import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/action-form";
import { RemoveUnit } from "@/components/remove-unit";
import { Card, EmptyState, KpiTile, PageHeader, btn } from "@/components/ui";
import { Link } from "@/i18n/routing";
import { resolveException } from "@/lib/actions";
import { nameOf, type Named } from "@/lib/data";
import { day, shortLoc, time } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { exceptions } from "@/lib/server/queries";

const KINDS = ["put_away", "pick", "dispatch", "return"] as const;

/** What the team lead has to settle: scans refused after the fact, count differences, units that did not come back. */
export default async function ExceptionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await caller(locale);
  const { me: staff } = me;
  const { open, late, missing } = await exceptions(me);
  const t = await getTranslations("exceptions");
  const u = await getTranslations("unit");
  const e = await getTranslations("errors");
  const canLead = ["admin", "manager", "team_lead"].includes(staff.role);
  const name = (x: Named) => nameOf(x, locale);
  const unitLink = (code: string) => <Link href={`/units/${code}`} className="code font-semibold hover:text-primary">{code}</Link>;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-3">
        <KpiTile label={t("openTitle")} value={open.length} />
        <KpiTile label={t("lateTitle")} value={late.length} />
        <KpiTile label={t("missingTitle")} value={missing.length} />
      </div>
      <div className="grid gap-4">
        <Card title={t("openTitle")} pad={false}>
          {!open.length ? (
            <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {open.map((x) => {
                const d = x.detail as { action?: string; slot?: string; event?: string; grade?: string };
                const kind = KINDS.find((k) => k === d.action);
                return (
                  <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-64">
                      <div className="flex flex-wrap items-center gap-2">
                        {unitLink(x.unit_code)}
                        <span className="text-muted">
                          {[x.kind === "count" ? t("count") : d.action === "inspect" ? `${u("tInspect")} ${d.grade ?? ""}` : kind ? u(`kind.${kind}`) : null, d.slot && shortLoc(d.slot), d.event].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      <p className="font-semibold text-grade-e-fg">{e.has(x.reason as "failed") ? e(x.reason as "failed") : x.reason}</p>
                      <p className="text-[12.5px] text-faint">{day(x.happened_at, locale)} {time(x.happened_at)} · {x.by?.full_name ?? "—"}</p>
                    </div>
                    {canLead && (
                      <div className="flex flex-wrap items-start gap-2">
                        {x.reason === "countMissing" && <RemoveUnit code={x.unit_code} to="missing" />}
                        <ActionForm action={resolveException}>
                          <input type="hidden" name="exception" value={x.id} />
                          <button type="submit" className={btn("primary", "sm")}>{t("resolve")}</button>
                        </ActionForm>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {([["late", late], ["missing", missing]] as const).map(([key, rows]) => (
          <Card key={key} title={t(`${key}Title`)} pad={false}>
            {!rows.length ? (
              <p className="px-5 pb-5 text-muted">{t(`${key}None`)}</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {rows.map((x) => (
                  <li key={x.code} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-64">
                      {unitLink(x.code)} <span dir="auto">{name(x.item_type)}</span>
                      {x.event && (
                        <p className="text-[12.5px] text-faint">
                          <Link href={`/events/${x.event.code}`} className="hover:text-primary">{x.event.name}</Link>
                          {"return_date" in x.event && ` · ${t("due", { date: day(x.event.return_date as string, locale) })}`}
                        </p>
                      )}
                    </div>
                    {canLead && <RemoveUnit code={x.code} to={key === "late" ? "missing" : "write_off"} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
