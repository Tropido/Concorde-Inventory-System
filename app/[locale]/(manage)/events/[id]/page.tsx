import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle, Check, ChevronRight, MapPin, Phone } from "lucide-react";
import { Card, PageHeader, Progress, StatusPill, cn } from "@/components/ui";
import { EVENTS, ITEMS, nameIn, num, tnd, type Tone } from "@/lib/data";

const STEPS = ["reservation", "availability", "allocation", "picking", "dispatch", "onEvent", "return", "inspection", "disposition", "closing"] as const;
const CURRENT = 2;

type Line = {
  name: string;
  code?: string;
  kind: "kit" | "item" | "unit" | "roll";
  qty: string;
  avail: string;
  tone: Tone;
  status: "partial" | "available" | "byUnit" | "toCut" | "lowStock";
  parts?: [string, string, string, Tone][];
};

export default async function EventPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  // ponytail: one event is drawn in the design; other ids 404 until events come from the database.
  if (id !== EVENTS.benSalah.id) notFound();
  const t = await getTranslations("event");
  const n = (k: keyof typeof ITEMS) => nameIn(ITEMS[k], locale);

  const LINES: Line[] = [
    {
      name: "Table mariage 10 pers.", kind: "kit", qty: "× 18", avail: "16/18", tone: "amber", status: "partial",
      parts: [
        [n("roundTable"), "× 18", "16", "amber"],
        [n("napoleon"), "× 180", "236", "green"],
        [n("tablecloth"), "× 18", "41", "green"],
        [n("centerpiece"), "× 18", "24", "green"],
      ],
    },
    { name: n("napoleon"), kind: "item", qty: "× 20", avail: num(236 - 180), tone: "green", status: "available" },
    { name: n("sofa"), code: "CE-SOF-000012", kind: "unit", qty: "× 1", avail: "—", tone: "blue", status: "byUnit" },
    { name: n("arch"), code: "CE-DEC-000044", kind: "unit", qty: "× 1", avail: "—", tone: "blue", status: "byUnit" },
    { name: n("oakPlaque"), kind: "item", qty: "× 24", avail: "18 + 6", tone: "amber", status: "toCut" },
    { name: n("organza"), kind: "roll", qty: "40 m", avail: "12 m", tone: "red", status: "lowStock" },
  ];

  const dates: [string, string, boolean?][] = [
    [t("d.prep"), "11/12/2026", true],
    [t("d.out"), "12/12/2026"],
    [t("d.event"), "14/12/2026"],
    [t("d.return"), "15/12/2026"],
    [t("d.cleaning"), "17/12/2026", true],
  ];

  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <span>{t("events")}</span>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span className="text-text">{EVENTS.benSalah.name}</span>
      </nav>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{EVENTS.benSalah.name}<StatusPill tone="blue">{t(`step.${STEPS[CURRENT]}`)}</StatusPill></span>}
        subtitle={<><span className="code">{EVENTS.benSalah.id}</span> · {t("typeWedding")} · {EVENTS.benSalah.city} · {EVENTS.benSalah.date}</>}
      />

      <Card className="mb-4" pad={false}>
        <ol className="flex overflow-x-auto p-4">
          {STEPS.map((s, i) => (
            <li key={s} className="flex min-w-[118px] flex-1 flex-col items-center gap-2 text-center">
              <div className="flex w-full items-center">
                <span className={cn("h-0.5 flex-1", i === 0 ? "invisible" : i <= CURRENT ? "bg-primary" : "bg-border")} />
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full text-[12.5px] font-bold",
                    i < CURRENT && "bg-primary text-white",
                    i === CURRENT && "bg-surface text-primary ring-2 ring-primary",
                    i > CURRENT && "bg-neutral-bg text-faint",
                  )}
                  aria-current={i === CURRENT ? "step" : undefined}
                >
                  {i < CURRENT ? <Check className="size-4" aria-hidden /> : i + 1}
                </span>
                <span className={cn("h-0.5 flex-1", i === STEPS.length - 1 ? "invisible" : i < CURRENT ? "bg-primary" : "bg-border")} />
              </div>
              <span className={cn("text-[12.5px]", i === CURRENT ? "font-semibold text-text" : "text-muted")}>{t(`step.${s}`)}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          <div className="rounded-card border border-grade-c/40 bg-grade-c-bg p-4 text-grade-c-fg">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="size-4" aria-hidden /> {t("conflictsTitle", { n: 2 })}
            </div>
            <ul className="mt-2 list-disc space-y-1 ps-6">
              <li>{t("conflict1", { item: n("roundTable"), event: EVENTS.hamdi.name, city: EVENTS.hamdi.city, date: EVENTS.hamdi.date })}</li>
              <li>{t("conflict2", { item: n("organza") })}</li>
            </ul>
          </div>

          <Card title={t("linesTitle")} action={<span className="text-[12.5px] text-faint">{t("rule")}</span>} pad={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-start">
                <thead>
                  <tr className="border-y border-border bg-bg/60 text-start">
                    {[t("col.line"), t("col.kind"), t("col.qty"), t("col.avail"), t("col.status")].map((h) => (
                      <th key={h} className="label px-5 py-2.5 text-start">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LINES.map((l) => (
                    <FragmentRows key={l.name} line={l} kindLabel={t(`kind.${l.kind}`)} statusLabel={t(`status.${l.status}`)} />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title={t("progressTitle")}>
            <div className="grid gap-5 md:grid-cols-3">
              {(["picking", "dispatch", "return"] as const).map((k) => (
                <div key={k}>
                  <div className="flex justify-between">
                    <span className="font-semibold">{t(`step.${k}`)}</span>
                    <span className="tabular-nums text-muted">0/280</span>
                  </div>
                  <Progress className="mt-2" value={0} max={280} />
                  <div className="mt-1.5 text-[12.5px] text-faint">{t(`starts.${k}`)}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card title={t("client")} action={<StatusPill tone="blue">Particulier+</StatusPill>}>
            <div className="font-semibold">Famille Ben Salah</div>
            <div className="mt-1 text-muted">Mehdi Ben Salah</div>
            <div className="mt-1 inline-flex items-center gap-1.5 text-muted">
              <Phone className="size-3.5" aria-hidden /> <span dir="ltr">+216 22 315 908</span>
            </div>
            <p className="mt-3 rounded-control bg-bg p-3 text-[12.5px] text-muted">{t("clientRule")}</p>
          </Card>

          <Card title={t("venue")}>
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 text-faint" aria-hidden />
              <div>
                <div className="font-semibold">Domaine Les Oliviers</div>
                <div className="text-muted">Route de Nabeul, {EVENTS.benSalah.city}</div>
              </div>
            </div>
            <ol className="mt-4 space-y-2.5 border-s-2 border-border ps-4">
              {dates.map(([label, date, buffer]) => (
                <li key={label} className="relative flex justify-between gap-2">
                  <span className={cn("absolute -start-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-surface", buffer ? "bg-border" : "bg-primary")} />
                  <span className={buffer ? "text-faint" : "font-medium"}>{label}</span>
                  <span className="tabular-nums text-muted">{date}</span>
                </li>
              ))}
            </ol>
          </Card>

          <Card title={t("deposit")} action={<StatusPill tone="green">{t("depositReceived")}</StatusPill>}>
            <dl className="space-y-2">
              {([[t("amount"), tnd(3000)], [t("received"), `${tnd(3000)} · 02/11/2026`], [t("deducted"), "—"], [t("refunded"), "—"]] as const).map(([k, v]) => (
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

function FragmentRows({ line, kindLabel, statusLabel }: { line: Line; kindLabel: string; statusLabel: string }) {
  return (
    <>
      <tr className={cn("border-b border-border", line.parts && "border-b-0")}>
        <td className="px-5 py-3 font-semibold">
          {line.name}
          {line.code && <span className="code ms-2 whitespace-nowrap font-normal text-muted">{line.code}</span>}
        </td>
        <td className="px-5 py-3 text-muted">{kindLabel}</td>
        <td className="whitespace-nowrap px-5 py-3 tabular-nums">{line.qty}</td>
        <td className="px-5 py-3 tabular-nums">{line.avail}</td>
        <td className="px-5 py-3"><StatusPill tone={line.tone}>{statusLabel}</StatusPill></td>
      </tr>
      {line.parts?.map(([name, qty, avail, tone], i) => (
        <tr key={name} className={cn("bg-bg/50 text-muted", i === line.parts!.length - 1 && "border-b border-border")}>
          <td className="py-2 pe-5 ps-10">
            <span className="me-2 inline-block text-faint rtl:-scale-x-100">└</span>
            {name}
          </td>
          <td />
          <td className="whitespace-nowrap px-5 py-2 tabular-nums">{qty}</td>
          <td className={cn("px-5 py-2 tabular-nums", tone === "amber" && "font-semibold text-grade-c-fg")}>{avail}</td>
          <td />
        </tr>
      ))}
    </>
  );
}
