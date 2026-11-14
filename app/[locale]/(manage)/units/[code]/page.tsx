import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight, Scissors } from "lucide-react";
import { Link } from "@/i18n/routing";
import { LabelPreview } from "@/components/label-preview";
import { Card, DamageChip, FamilyNode, GradeBadge, PageHeader, Photo, StatusPill, TimelineItem, btn } from "@/components/ui";
import { EVENTS, ITEMS, MIRROR, PEOPLE, nameIn, tnd } from "@/lib/data";

export default async function UnitPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  // ponytail: one unit is drawn in the design; other codes 404 until units come from the database.
  if (decodeURIComponent(code).toUpperCase() !== MIRROR.code) notFound();
  const t = await getTranslations("unit");
  const name = nameIn(MIRROR.name, locale);

  const facts: [string, React.ReactNode][] = [
    [t("type"), name],
    [t("category"), t("categoryValue")],
    [t("dimensions"), <span key="d" dir="ltr">1200 × 800 × 5 mm</span>],
    [t("location"), <span key="l" className="code">{t("inspectionLoc")}</span>],
    [t("home"), <span key="h" className="code">{MIRROR.home}</span>],
    [t("lastEvent"), `${EVENTS.trabelsi.name} · ${EVENTS.trabelsi.date}`],
    [t("value"), tnd(MIRROR.value)],
    [t("acquired"), "12/03/2024"],
    [t("owner"), "Concorde Events"],
  ];

  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <span>{t("categoryValue")}</span>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span>{name}</span>
      </nav>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono tracking-tight" dir="ltr">{MIRROR.code}</span>
            <GradeBadge grade="E" provisional />
            <StatusPill tone="amber">{t("statusInspection")}</StatusPill>
          </span>
        }
        subtitle={name}
      >
        <Link href="/w/cut" className={btn("primary")}>
          <Scissors className="size-4" aria-hidden /> {t("transform")}
        </Link>
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          <Card pad={false}>
            <div className="grid gap-3 p-4 md:grid-cols-[1.6fr_1fr]">
              <Photo className="aspect-[4/3] rounded-control" label={t("photoMain")} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-1 md:grid-rows-2">
                <div className="relative">
                  <Photo className="h-full min-h-28 rounded-control" label={t("photoCrack")} />
                  <StatusPill tone="red" className="absolute start-2 top-2">{t("photoTag", { date: "11/11" })}</StatusPill>
                </div>
                <div className="relative">
                  <Photo className="h-full min-h-28 rounded-control" label={t("photoChip")} />
                  <StatusPill tone="red" className="absolute start-2 top-2">{t("photoTag", { date: "11/11" })}</StatusPill>
                </div>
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
              <TimelineItem kind="inspect" highlight title={t("tInspect")} meta={`11/11/2026 09:20 · ${PEOPLE.worker}`}>
                <GradeBadge grade="B" variant="letter" />
                <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                <GradeBadge grade="E" variant="letter" provisional />
                {MIRROR.tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}
                <span className="text-[12.5px] text-faint">{t("photos", { n: 2 })}</span>
              </TimelineItem>
              <TimelineItem kind="return" title={t("tReturn", { event: EVENTS.trabelsi.name })} meta={`10/11/2026 18:05 · ${PEOPLE.worker2}`} />
              <TimelineItem kind="dispatch" title={t("tDispatch", { event: EVENTS.trabelsi.name })} meta={`07/11/2026 14:30 · ${PEOPLE.worker2}`}>
                <span className="text-[12.5px] text-faint">{t("snapshot")}</span>
                <GradeBadge grade="B" variant="letter" />
              </TimelineItem>
              <TimelineItem kind="pick" title={t("tPick")} meta={`06/11/2026 11:12 · ${PEOPLE.worker}`}>
                <span className="code text-muted">{MIRROR.home} → X-QUAI-1</span>
              </TimelineItem>
              <TimelineItem kind="inspect" title={t("tInspectOk")} meta={`21/09/2026 16:40 · ${PEOPLE.lead}`}>
                <GradeBadge grade="B" variant="letter" />
                <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                <GradeBadge grade="B" variant="letter" />
                <StatusPill tone="green">{t("approved")}</StatusPill>
              </TimelineItem>
              <TimelineItem kind="cut" title={t("tCut")} meta={`12/03/2024 09:00 · ${PEOPLE.lead}`}>
                <span className="code text-muted">CE-MIR-000041</span>
              </TimelineItem>
            </ol>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card title={t("label")} action={<span className="text-[12px] text-faint">50 × 25 mm</span>}>
            <LabelPreview code={MIRROR.code} name={MIRROR.name.fr} />
          </Card>

          <Card title={t("family")}>
            <FamilyNode code="CE-MIR-000041" name={nameIn(ITEMS.rawMirror, locale)} size="2400 × 1600" grade="B" status={t("transformed")} />
            <div className="mx-auto h-4 w-px bg-border" aria-hidden />
            <div className="relative grid grid-cols-2 gap-2 border-t border-border pt-4">
              <FamilyNode code="CE-MIR-000197" name={name} size="1200 × 800" grade="B" status={t("available")} />
              <FamilyNode code="CE-MIR-000198" name={name} size="1200 × 800" grade="E" status={t("inInspection")} current />
              <FamilyNode code="CE-MIR-000199" name={name} size="1200 × 800" grade="A" status={t("onEvent")} />
              <FamilyNode code="CE-MIR-000200" name={name} size="1200 × 800" grade="B" status={t("available")} />
            </div>
            <p className="mt-3 text-[12.5px] text-faint">{t("familyHint")}</p>
          </Card>

          <Card title={t("damages")} pad={false}>
            <ul className="divide-y divide-border border-t border-border">
              <li className="px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{EVENTS.trabelsi.name}</span>
                  <StatusPill tone="amber">{t("pending")}</StatusPill>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-faint">
                  08/11/2026 · <GradeBadge grade="B" variant="letter" /> → <GradeBadge grade="E" variant="letter" /> · {t("estimated", { amount: tnd(480) })}
                </div>
              </li>
              <li className="px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Soirée Lumières · La Marsa</span>
                  <StatusPill tone="green">{t("charged", { amount: tnd(35) })}</StatusPill>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-faint">
                  21/06/2025 · <DamageChip tag="scratched" on />
                </div>
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
