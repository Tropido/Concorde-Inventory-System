import { getTranslations, setRequestLocale } from "next-intl/server";
import { Scanner } from "@/components/scanner";
import { nameOf } from "@/lib/data";
import { suggestSlot, unitByCode } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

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

  const supabase = await createClient();

  // ?mode=pick|dispatch|return: every unit scan is recorded at once (pick list, truck, return dock).
  const kind = MODES.find((m) => m === mode);
  if (kind) {
    const t = await getTranslations("worker.scan");
    const { data: e } = event ? await supabase.from("event").select("code, name").eq("code", event.toUpperCase()).maybeSingle() : { data: null };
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
    const unit = await unitByCode(supabase, unitCode);
    if (unit?.item_type) {
      target = { code: unit.code, name: nameOf(unit.item_type, locale), suggested: await suggestSlot(supabase, unit.id) };
    }
  }
  return <Scanner key={unitCode ?? done ?? "scan"} target={target} done={done && slot ? { unit: done, slot } : undefined} />;
}
