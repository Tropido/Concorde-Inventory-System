import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { InspectionForm } from "@/components/inspection-form";
import { EmptyState, btn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameOf } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { inspectionQueue, unitByCode, unitById } from "@/lib/server/queries";

/** Inspects ?code=… when given, otherwise the next returned unit nobody has inspected yet. */
export default async function InspectPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code } = await searchParams;
  const me = await caller(locale);
  const queue = await inspectionQueue(me);
  const unit = code ? await unitByCode(me, code) : queue.length ? await unitById(me, queue[0].unit_id) : null;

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
  return (
    <InspectionForm
      key={unit.code}
      unit={{
        code: unit.code,
        name: nameOf(unit.item_type, locale),
        grade: unit.grade,
        location: shortLoc(unit.location.code),
      }}
      context={queue.find((q) => q.unit_id === unit.id)?.event ?? null}
      left={queue.length}
    />
  );
}
