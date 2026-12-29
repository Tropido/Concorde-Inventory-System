/**
 * Decimal columns are stored as integers in their smallest unit. This list ties each one to the name
 * and the number of decimals it had in Postgres; the audit log and the data migration still use those.
 */
export const SCALED: Record<string, Record<string, readonly [oldName: string, decimals: number]>> = {
  item_category: { kerf_tenth_mm: ["kerf_mm", 1] },
  item_type: {
    replacement_value_millimes: ["replacement_value_tnd", 3],
    repair_cost_millimes: ["repair_cost_tnd", 3],
    low_stock_threshold_milli: ["low_stock_threshold", 3],
  },
  unit: { remaining_length_cm: ["remaining_length_m", 2], cost_millimes: ["cost_tnd", 3] },
  movement: { quantity_milli: ["quantity", 3] },
  event: { deposit_millimes: ["deposit_tnd", 3], deposit_deducted_millimes: ["deposit_deducted_tnd", 3] },
  damage_record: { charged_millimes: ["charged_tnd", 3] },
  service_order: { estimated_cost_millimes: ["estimated_cost_tnd", 3], actual_cost_millimes: ["actual_cost_tnd", 3] },
};

/** A number typed by a person, in the smallest unit; halves round away from zero, as Postgres does. */
export function toUnits(value: number, decimals: number): number {
  // The shortest decimal text of the number decides (1.0005 is a half, whatever its binary value is).
  const [mantissa, exp = "0"] = String(Math.abs(value)).split("e");
  const [int, frac = ""] = mantissa.split(".");
  const shift = decimals + Number(exp);
  const digits = int + frac;
  const point = int.length + shift;
  const whole = point <= 0 ? "0" : digits.slice(0, point).padEnd(point, "0");
  const next = point < 0 ? "0" : (digits[point] ?? "0");
  const units = Number(whole) + (next >= "5" ? 1 : 0);
  return value < 0 ? -units : units;
}
export const fromUnits = (units: number, decimals: number) => units / 10 ** decimals;
