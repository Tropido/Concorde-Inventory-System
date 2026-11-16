import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { InspectionForm } from "@/components/inspection-form";
import { EmptyState, btn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameIn } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { unitByCode, unitById } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

/** Inspects ?code=… when given, otherwise the next returned unit nobody has inspected yet. */
export default async function InspectPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code } = await searchParams;
  const supabase = await createClient();
  const { data: queue } = await supabase.from("inspection_queue").select("unit_id, event_id").order("returned_at").limit(500);
  const unit = code ? await unitByCode(supabase, code) : queue?.[0]?.unit_id ? await unitById(supabase, queue[0].unit_id) : null;

  if (!unit) {
    const t = await getTranslations("worker.inspect");
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="flex-1 pt-10">
          <EmptyState title={t("emptyTitle")} hint={t("emptyHint")} />
        </div>
        <div className="p-4">
          <Link href="/w" className={btn("secondary", "lg", "w-full")}>{t("home")}</Link>
        </div>
      </>
    );
  }
  const eventId = queue?.find((q) => q.unit_id === unit.id)?.event_id;
  const { data: event } = eventId ? await supabase.from("event").select("name").eq("id", eventId).maybeSingle() : { data: null };
  return (
    <InspectionForm
      key={unit.code}
      unit={{
        code: unit.code,
        name: unit.item_type ? nameIn({ fr: unit.item_type.name_fr, ar: unit.item_type.name_ar ?? undefined }, locale) : unit.code,
        grade: unit.grade,
        location: unit.location ? shortLoc(unit.location.code) : "—",
      }}
      context={event?.name ?? null}
      left={queue?.length ?? 0}
    />
  );
}
