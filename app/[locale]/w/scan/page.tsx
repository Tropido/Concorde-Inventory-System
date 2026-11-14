import { setRequestLocale } from "next-intl/server";
import { Scanner } from "@/components/scanner";
import { nameIn } from "@/lib/data";
import { suggestSlot, unitByCode } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

export default async function ScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ unit?: string; done?: string; slot?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { unit: unitCode, done, slot } = await searchParams;

  // ?unit=… is the second half of a put-away: the next scan must be a slot.
  let target;
  if (unitCode) {
    const supabase = await createClient();
    const unit = await unitByCode(supabase, unitCode);
    if (unit?.item_type) {
      target = { code: unit.code, name: nameIn({ fr: unit.item_type.name_fr, ar: unit.item_type.name_ar ?? undefined }, locale), suggested: await suggestSlot(supabase, unit.id) };
    }
  }
  return <Scanner key={unitCode ?? done ?? "scan"} target={target} done={done && slot ? { unit: done, slot } : undefined} />;
}
