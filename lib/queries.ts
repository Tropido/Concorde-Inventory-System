import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

const UNIT = "id, code, grade, grade_provisional, damage_tags, status, item_type(name_fr, name_ar), location:location_id(code, name)";

export async function unitByCode(supabase: Client, code: string) {
  const { data } = await supabase.from("unit").select(UNIT).eq("code", code.toUpperCase()).maybeSingle();
  return data;
}

/** The next unit waiting at reception, for "tap to scan" on phones without a camera reader. */
export async function nextAtReception(supabase: Client) {
  const { data: reception } = await supabase.from("location").select("id").eq("code", "LOC-RECEPTION").maybeSingle();
  if (!reception) return null;
  const { data } = await supabase.from("unit").select(UNIT).eq("location_id", reception.id).order("code").limit(1).maybeSingle();
  return data;
}

export async function suggestSlot(supabase: Client, unitId: string) {
  const { data } = await supabase.rpc("suggest_slot", { p_unit: unitId });
  return data?.[0]?.code ?? null;
}
