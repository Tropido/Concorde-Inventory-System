import { getTranslations, setRequestLocale } from "next-intl/server";
import { Scanner } from "@/components/scanner";
import { nameOf } from "@/lib/data";
import { suggestSlot } from "@/lib/server/movements";
import { caller } from "@/lib/server/context";
import { eventByCode, unitByCode } from "@/lib/server/queries";

const MODES = ["pick", "dispatch", "return"] as const;

export default async function ScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ unit?: string; done?: string; slot?: string; mode?: string; event?: string; for?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { unit: unitCode, done, slot, mode, event, for: purpose } = await searchParams;

  // ?for=cut: the scanned piece opens the cut wizard.
  if (purpose === "cut") {
    const t = await getTranslations("worker.cut");
    return <Scanner key="cut" forward={{ href: "/w/cut", title: t("askTitle"), back: "/w/cut" }} />;
  }

  // ?for=consume: the scanned roll opens the consumable screen.
  if (purpose === "consume") {
    const t = await getTranslations("worker.consume");
    return <Scanner key="consume" forward={{ href: "/w/consume", title: t("askTitle"), back: "/w/consume" }} />;
  }

  const me = await caller(locale);

  // ?mode=pick|dispatch|return: every unit scan is recorded at once (pick list, truck, return dock).
  const kind = MODES.find((m) => m === mode);
  if (kind) {
    const t = await getTranslations("worker.scan");
    const e = event ? await eventByCode(me, event) : null;
    return (
      <Scanner
        key={`${kind}${e?.code}`}
        mode={{ kind, event: e?.code, title: e ? `${t(`mode.${kind}`)} · ${e.name}` : t(`mode.${kind}`), hint: t(`modeHint.${kind}`), back: e ? `/w/pick?event=${e.code}` : "/w" }}
      />
    );
  }

  // ?unit=… is the second half of a put-away: the next scan must be a slot.
  let target;
  if (unitCode) {
    const unit = await unitByCode(me, unitCode);
    if (unit) {
      target = { code: unit.code, name: nameOf(unit.item_type, locale), suggested: await suggestSlot(me, unit.id) };
    }
  }
  return <Scanner key={unitCode ?? done ?? "scan"} target={target} done={done && slot ? { unit: done, slot } : undefined} />;
}
