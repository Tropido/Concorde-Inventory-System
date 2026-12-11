import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  ArrowLeft, Bell, Bluetooth, Camera, Check, ClipboardCheck, Flashlight, Keyboard, LayoutDashboard, Map, Package,
  Printer, Ruler, ScanLine, Scissors, Search, Truck, Warehouse, Wrench, X,
} from "lucide-react";
import { LabelPreview } from "@/components/label-preview";
import { MotionSpecimens } from "@/components/motion-specimens";
import {
  Card, DamageChip, EmptyState, FamilyNode, GRADE_CLS, GradeBadge, GunChip, KpiTile, OfflineBanner, PageHeader,
  SkeletonRows, SlotCard, StatusPill, TimelineItem, UnitCard, btn, cn,
} from "@/components/ui";
import { GRADES, ITEMS, MIRROR, PEOPLE, nameIn, num } from "@/lib/data";

const BASE: [string, string, string][] = [
  ["bg", "#F4F5F2", "bg-bg"],
  ["surface", "#FFFFFF", "bg-surface"],
  ["border", "#E3E6E1", "bg-border"],
  ["text", "#15201B", "bg-text"],
  ["text-muted", "#5B6862", "bg-muted"],
  ["text-faint", "#6B7770", "bg-faint"],
  ["primary", "#1F5C45", "bg-primary"],
  ["primary-soft", "#E6F0EA", "bg-primary-soft"],
];
const HEX: Record<string, [string, string, string]> = {
  A: ["#2E9A5E", "#E2F4E8", "#17663A"],
  B: ["#1A9494", "#DDF2F2", "#0E6464"],
  C: ["#D49A12", "#FBF1D7", "#7F5600"],
  D: ["#E8711F", "#FDE7D8", "#9E430A"],
  E: ["#D63B2F", "#FBE1DE", "#A1271D"],
  F: ["#4B514E", "#E7E8E7", "#3A3F3C"],
};
const TYPE: [string, string, string][] = [
  ["kpi", "30 / 600", "text-kpi"],
  ["pageTitle", "24 / 700", "text-title"],
  ["cardTitle", "15 / 600", "text-card"],
  ["body", "13.5 / 400", "text-body"],
  ["label", "11 / 600", "label"],
  ["codes", "Mono 12.5 / 500", "code"],
  ["mobileTitle", "22 / 700", "text-mtitle"],
  ["mobileButton", "18 / 700", "text-mbutton"],
];
const ICONS = [LayoutDashboard, Map, Warehouse, Package, Ruler, ClipboardCheck, Wrench, Truck, ScanLine, Search, Bell, Camera, Flashlight, Keyboard, Printer, Scissors, Bluetooth, Check, X, ArrowLeft];

export default async function DesignSystemPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("ds");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-4">
        <Card title={t("colours")} action={<span className="code text-faint">--brand</span>}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            {BASE.map(([name, hex, cls]) => (
              <div key={name}>
                <div className={cn("h-16 rounded-control border border-border", cls)} />
                <div className="mt-2 font-semibold">{name}</div>
                <div className="code text-faint">{hex}</div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-muted">{t("recolour")}</p>
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card title={t("scale")} pad={false}>
            <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-y border-border bg-bg/60">
                  {(["grade", "dot", "pill", "rentable"] as const).map((h) => <th key={h} className="label px-5 py-2.5 text-start">{t(`col.${h}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {GRADES.map((x) => (
                  <tr key={x} className="border-b border-border last:border-0">
                    <td className="px-5 py-2.5"><GradeBadge grade={x} /></td>
                    <td className="px-5 py-2.5"><span className="inline-flex items-center gap-2"><span className={cn("size-3 rounded-full", GRADE_CLS[x].dot)} /><span className="code text-faint">{HEX[x][0]}</span></span></td>
                    <td className="px-5 py-2.5 code text-faint">{HEX[x][1]} · {HEX[x][2]}</td>
                    <td className="px-5 py-2.5 text-muted">{t(`rentable.${x}` as "rentable.A")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Card>

          <Card title={t("type")}>
            <ul className="space-y-3">
              {TYPE.map(([k, spec, cls]) => (
                <li key={k} className="flex items-baseline justify-between gap-4 border-b border-border pb-3 last:border-0 last:pb-0">
                  <span className={cn(cls, "truncate")}>{k === "codes" ? MIRROR.code : t(`typeSample.${k}` as "typeSample.kpi")}</span>
                  <span className="shrink-0 text-[12px] text-faint">{t(`typeRole.${k}` as "typeRole.kpi")} · {spec}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[12.5px] text-faint">{t("fonts")}</p>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card title={t("status")}>
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="green">{t("pill.green")}</StatusPill>
              <StatusPill tone="amber">{t("pill.amber")}</StatusPill>
              <StatusPill tone="red">{t("pill.red")}</StatusPill>
              <StatusPill tone="blue">{t("pill.blue")}</StatusPill>
              <StatusPill tone="neutral">{t("pill.neutral")}</StatusPill>
            </div>
            <div className="label mb-2 mt-5">{t("gradeBadge")}</div>
            <div className="flex flex-wrap items-center gap-2">
              <GradeBadge grade="A" />
              <GradeBadge grade="C" variant="letter" />
              <GradeBadge grade="B" variant="dot" />
              <GradeBadge grade="D" provisional />
            </div>
            <div className="label mb-2 mt-5">{t("chips")}</div>
            <div className="flex flex-wrap gap-1.5">
              <DamageChip tag="burnt" />
              <DamageChip tag="cracked" on />
              <DamageChip tag="stained" on />
            </div>
          </Card>

          <Card title={t("shape")}>
            <div className="label mb-2">{t("radii")}</div>
            <div className="flex items-end gap-3">
              {[["8", "rounded-chip"], ["10", "rounded-control"], ["14", "rounded-card"], ["18", "rounded-mcard"]].map(([r, cls]) => (
                <div key={r} className="text-center">
                  <div className={cn("size-14 border-2 border-primary bg-primary-soft", cls)} />
                  <div className="mt-1 text-[12px] text-faint">{r}</div>
                </div>
              ))}
            </div>
            <div className="label mb-2 mt-5">{t("spacing")}</div>
            <div className="flex items-end gap-2">
              {[4, 8, 12, 16, 24, 32].map((s) => (
                <div key={s} className="text-center">
                  <div className="bg-primary/70" style={{ width: s, height: s }} />
                  <div className="mt-1 text-[11px] text-faint">{s}</div>
                </div>
              ))}
            </div>
            <div className="label mb-2 mt-5">{t("shadows")}</div>
            <div className="flex gap-3">
              <div className="grid h-14 flex-1 place-items-center rounded-card bg-surface text-[12px] text-muted shadow-card">{t("resting")}</div>
              <div className="grid h-14 flex-1 place-items-center rounded-card bg-surface text-[12px] text-muted shadow-float">{t("floating")}</div>
            </div>
          </Card>

          <Card title={t("buttons")}>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn("primary")}>{t("btn.primary")}</button>
              <button type="button" className={btn("secondary")}>{t("btn.secondary")}</button>
              <button type="button" className={btn("danger")}>{t("btn.danger")}</button>
              <button type="button" className={btn("ghost")}>{t("btn.ghost")}</button>
            </div>
            <button type="button" className={btn("primary", "lg", "mt-4 w-full")}>
              <ScanLine className="size-6" aria-hidden /> {t("btn.mobile")}
            </button>
            <div className="mt-4 flex flex-wrap gap-2">
              <GunChip />
              <span className="rounded-full bg-[#0e1512] p-1"><GunChip dark /></span>
            </div>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <KpiTile label={t("kpiSample")} value={num(4812)} badge={{ tone: "green", text: "+36" }} bars={[40, 44, 43, 47, 46, 50, 52]} />
          <Card title={t("slotCard")}>
            <div className="flex flex-wrap gap-3 rounded-control bg-[#e2e5df] p-3">
              <SlotCard code="A-R03-L2-S4" name={nameIn(ITEMS.napoleon, locale)} qty={18} cap={24} grade="A" assignLabel={t("assign")} />
              <SlotCard code="A-R03-L3-S3" assignLabel={t("assign")} />
            </div>
          </Card>
          <Card title={t("unitCard")}>
            <UnitCard name={nameIn(ITEMS.napoleon, locale)} code="CE-CHR-000415" grade="B" location="A-R03-L2-S4" />
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card title={t("timeline")}>
            <ol>
              <TimelineItem kind="inspect" highlight title={t("timelineSample")} meta={`11/11/2026 09:20 · ${PEOPLE.worker}`}>
                <GradeBadge grade="B" variant="letter" /> <span className="inline-block rtl:-scale-x-100">→</span> <GradeBadge grade="E" variant="letter" provisional />
              </TimelineItem>
              <TimelineItem kind="put_away" title={t("timelineSample2")} meta={`10:42 · ${PEOPLE.worker}`} />
            </ol>
          </Card>
          <Card title={t("family")}>
            <div className="grid grid-cols-2 gap-2">
              <FamilyNode code="CE-MIR-000041" name={nameIn(ITEMS.rawMirror, locale)} size="2400 × 1600" grade="B" status={t("transformed")} />
              <FamilyNode code={MIRROR.code} name={nameIn(MIRROR.name, locale)} size="1200 × 800" grade="E" status={t("current")} current />
            </div>
          </Card>
          <Card title={t("label")} action={<span className="text-[12px] text-faint">50 × 25 mm</span>}>
            <LabelPreview code={MIRROR.code} name={MIRROR.name.fr} />
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card title={t("banners")}>
            <div className="grid gap-2">
              <div className="flex items-center gap-3 rounded-mcard bg-grade-a-fg p-3 font-semibold text-white"><Check className="size-6" aria-hidden /> {t("bannerOk")}</div>
              <div className="flex items-center gap-3 rounded-mcard bg-grade-e-fg p-3 font-semibold text-white"><X className="size-6" aria-hidden /> {t("bannerRefused")}</div>
              <OfflineBanner count={12} />
            </div>
          </Card>
          <Card title={t("empty")}>
            <EmptyState title={t("emptyTitle")} hint={t("emptyHint")} />
          </Card>
          <Card title={t("loading")}>
            <SkeletonRows rows={4} />
          </Card>
        </div>

        <MotionSpecimens />

        <Card title={t("icons")} action={<span className="text-[12px] text-faint">Lucide · 1.75 px</span>}>
          <div className="flex flex-wrap gap-2">
            {ICONS.map((Icon, i) => (
              <span key={i} className="grid size-11 place-items-center rounded-control border border-border text-muted">
                <Icon className={cn("size-5", Icon === ArrowLeft && "rtl:-scale-x-100")} aria-hidden />
              </span>
            ))}
          </div>
          <p className="mt-3 text-[12.5px] text-faint">{t("iconsHint")}</p>
        </Card>
      </div>
    </>
  );
}
