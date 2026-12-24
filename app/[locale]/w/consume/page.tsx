import { getTranslations, setRequestLocale } from "next-intl/server";
import { ScanLine } from "lucide-react";
import { Link } from "@/i18n/routing";
import { ActionForm } from "@/components/action-form";
import { EmptyState, btn, field } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { consume } from "@/lib/actions";
import { num, nameOf } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

/** Metres cut from a roll, charged to an event or to the warehouse. ?code=… is the scanned roll. */
export default async function ConsumePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code } = await searchParams;
  const supabase = await createClient();
  const [{ data: roll }, { data: events }] = await Promise.all([
    code ? supabase.from("unit").select("code, status, remaining_length_m, item_type(name_fr, name_ar, name_en)").eq("code", code.toUpperCase()).maybeSingle() : { data: null },
    supabase.from("event").select("code, name").in("status", ["reservation", "picking", "dispatched"]).order("out_date").limit(50),
  ]);
  const t = await getTranslations("worker.consume");
  const usable = roll?.remaining_length_m != null && !["transformed", "written_off"].includes(roll.status);
  return (
    <>
      <MobileHeader title={t("title")} />
      <div className="flex-1 space-y-4 px-4 pt-5">
        {!roll || !usable ? (
          <EmptyState title={t(code ? "notRoll" : "askTitle")} hint={t("askHint")} />
        ) : (
          <>
            <div className="rounded-mcard border border-border bg-surface p-4 shadow-card">
              <div className="text-[17px] font-bold" dir="auto">{roll.item_type && nameOf(roll.item_type, locale)}</div>
              <div className="code text-muted">{roll.code}</div>
              <div className="mt-2 text-[26px] font-bold tabular-nums">{t("left", { m: num(roll.remaining_length_m!, 2) })}</div>
            </div>
            <ActionForm action={consume} className="grid gap-4" done={t("done")}>
              <input type="hidden" name="unit" value={roll.code} />
              <label className="grid gap-1.5"><span className="font-semibold">{t("metres")}</span>
                <input name="metres" type="number" inputMode="decimal" min={0.01} max={roll.remaining_length_m!} step="0.01" required className={field("lg", "w-full tabular-nums")} />
              </label>
              <label className="grid gap-1.5"><span className="font-semibold">{t("event")}</span>
                <select name="event" className={field("lg", "w-full")}>
                  <option value="">{t("noEvent")}</option>
                  {(events ?? []).map((e) => <option key={e.code} value={e.code}>{e.name}</option>)}
                </select>
              </label>
              <button type="submit" className={btn("primary", "lg", "w-full")}>{t("save")}</button>
            </ActionForm>
          </>
        )}
      </div>
      <div className="p-4">
        <Link href="/w/scan?for=consume" className={btn(usable ? "secondary" : "primary", "lg", "w-full")}><ScanLine className="size-6" aria-hidden /> {t("scan")}</Link>
      </div>
    </>
  );
}
