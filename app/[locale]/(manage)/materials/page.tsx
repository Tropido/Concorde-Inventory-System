import { getTranslations, setRequestLocale } from "next-intl/server";
import { Scissors } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, EmptyState, GradeBadge, PageHeader, Progress, StatusPill, btn, cn, field as fieldStyle } from "@/components/ui";
import { num, nameOf, type Named } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { materials as stockOf, piecesFor } from "@/lib/server/queries";

const field = fieldStyle("md", "w-full");
const int = (v: string | undefined, fallback: number) => Math.max(0, Math.round(Number(v)) || fallback);

/** Offcut search: stored material pieces that fit a requested size, smallest first to keep waste low. */
export default async function MaterialsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ cat?: string; l?: string; w?: string; th?: string; qty?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const q = await searchParams;
  const me = await caller(locale);
  const name = (x: Named) => nameOf(x, locale);

  const types = await stockOf(me);
  const materials = types.filter((x) => x.tracking_mode === "material");
  const categories = [...new Map(materials.map((x) => [x.item_category.id, x.item_category])).values()];
  const thicknesses = [...new Set(materials.map((x) => x.thickness_mm).filter((x): x is number => x != null))].sort((a, b) => a - b);
  const cat = categories.find((c) => c.id === q.cat) ?? categories[0];
  const L = int(q.l, 400), W = int(q.w, 300), qty = Math.max(1, int(q.qty, 1));
  const th = thicknesses.find((x) => String(x) === q.th);

  const sorted = await piecesFor(me, cat?.id ?? null, L, W, th ?? null);
  const shown = sorted.slice(0, Math.max(qty, 12));
  const covered = Math.min(sorted.length, qty);
  const scale = 150 / Math.max(L, W, ...shown.map((p) => Math.max(p.length_mm, p.width_mm)));
  const t = await getTranslations("materials");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4">
          <Card title={t("searchTitle")}>
            <form className="grid items-end gap-3 md:grid-cols-3 xl:grid-cols-6">
              <label className="grid gap-1.5"><span className="label">{t("material")}</span>
                <select name="cat" defaultValue={cat?.id} className={field}>{categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}</select>
              </label>
              <label className="grid gap-1.5"><span className="label">{t("thickness")}</span>
                <select name="th" defaultValue={th ?? ""} className={field}>
                  <option value="">{t("anyThickness")}</option>
                  {thicknesses.map((x) => <option key={x} value={x}>{x} mm</option>)}
                </select>
              </label>
              <label className="grid gap-1.5"><span className="label">{t("minLength")}</span><input name="l" type="number" min={1} step={10} defaultValue={L} className={field} /></label>
              <label className="grid gap-1.5"><span className="label">{t("minWidth")}</span><input name="w" type="number" min={1} step={10} defaultValue={W} className={field} /></label>
              <label className="grid gap-1.5"><span className="label">{t("qty")}</span><input name="qty" type="number" min={1} defaultValue={qty} className={field} /></label>
              <button type="submit" className={btn("primary")}>{t("search")}</button>
            </form>
          </Card>

          <Card title={t("results", { n: sorted.length })} action={<span className="text-[12.5px] text-faint">{t("smallestFirst")}</span>}>
            <div className="mb-5 rounded-control bg-bg p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className="text-card">{t("covered", { covered, qty })}</div>
                {covered < qty ? (
                  <StatusPill tone="amber"><Scissors className="size-3.5" aria-hidden /> {t("cutsLeft", { n: qty - covered })}</StatusPill>
                ) : (
                  <StatusPill tone="green">{t("allCovered")}</StatusPill>
                )}
              </div>
              <Progress className="mt-3" value={covered} max={qty} tone={covered < qty ? "amber" : "primary"} />
            </div>
            {shown.length === 0 ? (
              <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {shown.map((p, i) => {
                  const long = Math.max(p.length_mm, p.width_mm), short = Math.min(p.length_mm, p.width_mm);
                  return (
                    <li key={p.code} className={cn("rounded-card border p-3", i < covered ? "border-primary/40 bg-surface" : "border-border bg-bg/60 opacity-75")}>
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/units/${p.code}`} className="code text-primary hover:underline">{p.code}</Link>
                        <GradeBadge grade={p.grade} variant="letter" />
                      </div>
                      <svg viewBox="0 0 160 160" className="mt-2 h-32 w-full" aria-label={`${long} × ${short} mm`} role="img">
                        <rect x="4" y={156 - short * scale} width={long * scale} height={short * scale} rx="2" fill="#e6f0ea" stroke="var(--color-primary)" strokeWidth="1.5" />
                        <rect x="4" y={156 - Math.min(L, W) * scale} width={Math.max(L, W) * scale} height={Math.min(L, W) * scale} fill="none" stroke="#5b6862" strokeDasharray="4 3" strokeWidth="1" />
                      </svg>
                      <div className="font-semibold tabular-nums" dir="ltr">{long} × {short}{p.thickness_mm ? ` × ${p.thickness_mm}` : ""} mm</div>
                      <div className="truncate text-[12.5px] text-faint" dir="auto">{p.is_offcut ? `${t("offcut")} · ` : ""}{name(p.item_type)}</div>
                      <div className="code text-[11.5px] text-muted">{shortLoc(p.location.code)}</div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-4 flex items-center gap-2 text-[12.5px] text-faint">
              <span className="inline-block h-0 w-5 border-t border-dashed border-muted" aria-hidden /> {t("legend")}
            </p>
          </Card>
        </div>

        <Card title={t("stockTitle")} className="self-start">
          <div className="label mb-1.5">{t("g.pieces")}</div>
          <ul className="space-y-1.5">
            {materials.map((x) => (
              <li key={x.id} className="flex justify-between gap-2">
                <span className="truncate text-muted" dir="auto">{name(x)}</span>
                <span className="font-semibold tabular-nums">{num(x.total)}</span>
              </li>
            ))}
          </ul>
          <div className="label mb-1.5 mt-4">{t("g.rolls")}</div>
          <ul className="space-y-1.5">
            {types.filter((x) => x.tracking_mode === "roll").map((x) => (
              <li key={x.id} className="flex justify-between gap-2">
                <span className="truncate text-muted" dir="auto">{name(x)}</span>
                <span className="font-semibold tabular-nums">{num(x.meters, 1)} m</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
