import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { CutPlan } from "@/components/cut-plan";
import { LabelPreview } from "@/components/label-preview";
import { RemoveUnit } from "@/components/remove-unit";
import { ProductVisual } from "@/components/product-visual";
import { buildPlan, rectOf, type Cut, type Damage, type PlanRect, type Sheet } from "@/lib/cut";
import { Card, DamageChip, EmptyState, FamilyNode, GradeBadge, PageHeader, Photo, StatusPill, TimelineItem, btn, type MoveKind } from "@/components/ui";
import { num, tnd, type Tone, nameOf } from "@/lib/data";
import { day, shortLoc, time } from "@/lib/format";
import { photoUrls } from "@/lib/queries";
import { createClient, getStaff } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

type Status = Database["public"]["Enums"]["unit_status"];
const STATUS_TONE: Record<Status, Tone> = {
  available: "green",
  reserved: "blue",
  picked: "blue",
  on_event: "blue",
  in_inspection: "amber",
  in_service: "amber",
  transformed: "neutral",
  missing: "red",
  written_off: "neutral",
};
const REVIEW_TONE = { provisional: "amber", approved: "green", adjusted: "blue", rejected: "red" } as const;
/** transformation.plan as cut_unit stores it (see lib/cut.ts). */
type StoredPlan = { sheet: Sheet; damage?: Damage[]; margin?: number; kerf?: number; cuts?: Cut[]; rects?: PlanRect[] };

// The input that made a scan (movement.device_id, written by the move action).
const SOURCES = ["camera-qr", "camera-code128", "gun", "typed"] as const;
type Source = (typeof SOURCES)[number];

export default async function UnitPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const { data: u } = await supabase
    .from("unit")
    .select("*, item_type(*, item_category(code_prefix, name_fr, name_ar, name_en), home:home_location_id(code)), location:location_id(code, name)")
    .eq("code", decodeURIComponent(code).toUpperCase())
    .maybeSingle();
  if (!u || !u.item_type) notFound();

  const relatives = u.parent_unit_id ? `parent_unit_id.eq.${u.parent_unit_id},id.eq.${u.parent_unit_id},parent_unit_id.eq.${u.id}` : `parent_unit_id.eq.${u.id}`;
  const [{ data: moves }, { data: inspections }, { data: family }, { data: transforms }] = await Promise.all([
    supabase
      .from("movement")
      .select("id, kind, server_time, note, device_id, from:from_location_id(code), to:to_location_id(code), user:user_id(full_name)")
      .eq("unit_id", u.id)
      .order("server_time", { ascending: false }),
    supabase
      .from("inspection")
      .select("id, created_at, grade_before, grade_after, grade_reviewed, damage_tags, photos, review_status, note, inspector:inspector_id(full_name)")
      .eq("unit_id", u.id)
      .order("created_at", { ascending: false }),
    supabase.from("unit").select("id, code, grade, status, parent_unit_id, length_mm, width_mm, item_type(name_fr, name_ar, name_en)").or(relatives).order("code"),
    // Cut plans: the one this piece was cut with, and its parent's (where this piece came from).
    supabase
      .from("transformation")
      .select("parent_unit_id, plan, photo_path, created_at, operator:operator_id(full_name)")
      .in("parent_unit_id", [u.id, ...(u.parent_unit_id ? [u.parent_unit_id] : [])]),
  ]);
  const t = await getTranslations("unit");
  const plans = await Promise.all(
    (transforms ?? [])
      .sort((a, b) => Number(b.parent_unit_id === u.parent_unit_id) - Number(a.parent_unit_id === u.parent_unit_id))
      .map(async (x) => {
        const p = x.plan as unknown as StoredPlan;
        const photo = x.photo_path ? (await supabase.storage.from("cuts").createSignedUrl(x.photo_path, 3600)).data?.signedUrl : null;
        const own = x.parent_unit_id === u.id;
        return {
          key: x.parent_unit_id,
          own,
          photo,
          plan: p,
          lines: buildPlan(p.sheet, p.cuts ?? [], p.kerf ?? 0).lines,
          highlight: own ? undefined : rectOf(p.rects ?? [], u.code)?.path,
          by: t("planBy", { date: day(x.created_at, locale), name: x.operator?.full_name ?? "—" }),
        };
      }),
  );

  const canLead = ["admin", "manager", "team_lead"].includes((await getStaff())?.role ?? "");
  const inHouse = u.status === "available" || u.status === "in_inspection";

  const type = u.item_type;
  const name = nameOf(type, locale);
  const category = type.item_category ? nameOf(type.item_category, locale) : "";
  const dims = (x: { length_mm: number | null; width_mm: number | null }) => (x.length_mm && x.width_mm ? `${x.length_mm} × ${x.width_mm}` : "—");
  const L = u.length_mm ?? type.length_mm;
  const W = u.width_mm ?? type.width_mm;
  const T = u.thickness_mm ?? type.thickness_mm;

  const facts: [string, React.ReactNode][] = [
    [t("type"), name],
    [t("category"), `${category} (${type.item_category?.code_prefix})`],
    [t("dimensions"), L && W ? <span key="d" dir="ltr">{[L, W, T].filter(Boolean).join(" × ")} mm</span> : "—"],
    [t("location"), u.location ? <span key="l"><span className="code">{shortLoc(u.location.code)}</span>{u.location.name && ` · ${u.location.name}`}</span> : "—"],
    [t("home"), type.home ? <span key="h" className="code">{shortLoc(type.home.code)}</span> : "—"],
    ...(u.remaining_length_m != null ? [[t("remaining"), `${num(u.remaining_length_m, 1)} m`] as [string, string]] : []),
    ...(u.contents_count != null ? [[t("contents"), String(u.contents_count)] as [string, string]] : []),
    [t("value"), tnd(type.replacement_value_tnd)],
    [t("acquired"), u.acquired_at ? day(u.acquired_at, locale) : "—"],
    [t("owner"), u.owner],
  ];

  // Movements and inspections in one history, newest first.
  const timeline = [
    ...(moves ?? []).map((m) => ({ at: m.server_time, kind: m.kind as MoveKind, m })),
    ...(inspections ?? []).map((i) => ({ at: i.created_at, kind: "inspect" as const, i })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const parent = family?.find((f) => f.id === u.parent_unit_id);
  const siblings = family?.filter((f) => f.parent_unit_id === u.parent_unit_id && u.parent_unit_id) ?? [];
  const children = family?.filter((f) => f.parent_unit_id === u.id) ?? [];
  const famName = (f: NonNullable<typeof family>[number]) => (f.item_type ? nameOf(f.item_type, locale) : f.code);
  const damages = (inspections ?? []).filter((i) => i.grade_after > i.grade_before || i.damage_tags.length > 0);
  const lastPhotos = inspections?.find((i) => i.photos.length > 0);
  const signedInspectionPhotos = await photoUrls(supabase, (lastPhotos?.photos ?? []).slice(0, 2));

  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <span>{category}</span>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span>{name}</span>
      </nav>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono tracking-tight" dir="ltr">{u.code}</span>
            <GradeBadge grade={u.grade} provisional={u.grade_provisional} />
            <StatusPill tone={STATUS_TONE[u.status]}>{t(`status.${u.status}`)}</StatusPill>
          </span>
        }
        subtitle={name}
      >
        {canLead && inHouse && <Link href={`/repairs?unit=${u.code}`} className={btn("secondary", "sm")}>{t("sendService")}</Link>}
        {canLead && (inHouse || u.status === "picked" || u.status === "on_event") && <RemoveUnit code={u.code} to="missing" />}
        {canLead && (inHouse || u.status === "missing") && <RemoveUnit code={u.code} to="write_off" />}
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          <Card pad={false}>
            <div className="grid gap-3 p-4 md:grid-cols-[1.6fr_1fr]">
              <ProductVisual
                categoryPrefix={type.item_category?.code_prefix}
                name={type.name_fr}
                trackingMode={type.tracking_mode}
                alt={t("photoMain")}
                illustrativeLabel={t("illustrativePreview")}
                className="aspect-[4/3] rounded-control border border-border"
              />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-1 md:grid-rows-2">
                {[0, 1].map((n) => {
                  const path = lastPhotos?.photos[n];
                  const url = path ? signedInspectionPhotos.get(path) : undefined;
                  return (
                    <div key={n} className="relative overflow-hidden rounded-control">
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={url} alt={t("photoInspection")} loading="lazy" className="h-full min-h-28 w-full object-cover" />
                      ) : (
                        <Photo className="h-full min-h-28 rounded-control" label={path ? t("photoInspection") : undefined} />
                      )}
                      {path && (
                        <StatusPill tone="red" className="absolute start-2 top-2">{t("photoTag", { date: day(lastPhotos.created_at, locale).slice(0, 5) })}</StatusPill>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border p-5 md:grid-cols-3">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="label">{k}</dt>
                  <dd className="mt-1 font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title={t("timeline")}>
            <ol>
              {timeline.map((e) =>
                "m" in e ? (
                  <TimelineItem
                    key={e.m.id}
                    kind={e.kind}
                    title={t(`kind.${e.m.kind}`)}
                    meta={`${day(e.at, locale)} ${time(e.at)} · ${e.m.user?.full_name ?? t("system")}`}
                  >
                    {(e.m.from || e.m.to) && (
                      <span className="code text-muted" dir="ltr">
                        {[e.m.from?.code, e.m.to?.code].filter(Boolean).map((c) => shortLoc(c!)).join(" → ")}
                      </span>
                    )}
                    {e.m.note && <span className="text-[12.5px] text-faint">{e.m.note}</span>}
                    {SOURCES.includes(e.m.device_id as Source) && <StatusPill tone="blue">{t(`source.${e.m.device_id as Source}`)}</StatusPill>}
                  </TimelineItem>
                ) : (
                  <TimelineItem
                    key={e.i.id}
                    kind="inspect"
                    highlight={e.i.grade_after > e.i.grade_before}
                    title={t("tInspect")}
                    meta={`${day(e.at, locale)} ${time(e.at)} · ${e.i.inspector?.full_name ?? t("system")}`}
                  >
                    <GradeBadge grade={e.i.grade_before} variant="letter" />
                    <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                    <GradeBadge grade={e.i.grade_reviewed ?? e.i.grade_after} variant="letter" provisional={e.i.review_status === "provisional"} />
                    {e.i.damage_tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}
                    {e.i.photos.length > 0 && <span className="text-[12.5px] text-faint">{t("photos", { n: e.i.photos.length })}</span>}
                    <StatusPill tone={REVIEW_TONE[e.i.review_status]}>{t(`review.${e.i.review_status}`)}</StatusPill>
                  </TimelineItem>
                ),
              )}
            </ol>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card
            title={t("label")}
            action={
              <Link href={`/labels?codes=${u.code}`} className="text-[12.5px] font-semibold text-primary hover:underline">
                {t("printLabel")}
              </Link>
            }
          >
            <LabelPreview code={u.code} name={type.name_fr} format="dual-70x35" />
          </Card>

          <Card title={t("family")}>
            {plans.map((p) => (
              <figure key={p.key} className="mb-4">
                <figcaption className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold">{t("plan")}</span>
                  {p.highlight && <span className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-primary">{t("planOwn")}</span>}
                </figcaption>
                <CutPlan
                  sheet={p.plan.sheet}
                  photo={p.photo}
                  damage={p.plan.damage ?? []}
                  margin={p.plan.margin ?? 0}
                  lines={p.lines}
                  kerf={p.plan.kerf ?? 0}
                  rects={p.plan.rects ?? []}
                  labels="codes"
                  highlight={p.highlight}
                  title={t("plan")}
                  className="w-full rounded-control border border-border"
                />
                <p className="mt-1.5 text-[12px] text-faint">{t("planLegend")}</p>
                <p className="text-[12px] text-faint">{p.by}</p>
              </figure>
            ))}
            {parent || children.length ? (
              <>
                {parent && (
                  <>
                    <Link href={`/units/${parent.code}`} className="block">
                      <FamilyNode code={parent.code} name={famName(parent)} size={dims(parent)} grade={parent.grade} status={t(`status.${parent.status}`)} />
                    </Link>
                    <div className="mx-auto h-4 w-px bg-border" aria-hidden />
                  </>
                )}
                <div className={`grid grid-cols-2 gap-2 ${parent ? "border-t border-border pt-4" : ""}`}>
                  {(parent ? siblings : [u]).map((f) => (
                    <Link key={f.id} href={`/units/${f.code}`} className="block">
                      <FamilyNode code={f.code} name={famName(f)} size={dims(f)} grade={f.grade} status={t(`status.${f.status}`)} current={f.id === u.id} />
                    </Link>
                  ))}
                </div>
                {children.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-dashed border-border pt-4">
                    {children.map((f) => (
                      <Link key={f.id} href={`/units/${f.code}`} className="block">
                        <FamilyNode code={f.code} name={famName(f)} size={dims(f)} grade={f.grade} status={t(`status.${f.status}`)} />
                      </Link>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="text-muted">{t("noFamily")}</p>
            )}
          </Card>

          <Card title={t("damages")} pad={false}>
            {damages.length === 0 ? (
              <EmptyState title={t("noDamage")} hint={t("noDamageHint")} />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {damages.map((i) => (
                  <li key={i.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{day(i.created_at, locale)}</span>
                      <StatusPill tone={REVIEW_TONE[i.review_status]}>{t(`review.${i.review_status}`)}</StatusPill>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-faint">
                      <GradeBadge grade={i.grade_before} variant="letter" />
                      <span className="inline-block rtl:-scale-x-100">→</span>
                      <GradeBadge grade={i.grade_reviewed ?? i.grade_after} variant="letter" />
                      {i.damage_tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}
                    </div>
                    {i.note && <p className="mt-1.5 text-[12.5px] text-muted">{i.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
