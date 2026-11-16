import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrintButton } from "@/components/admin-forms";
import { LabelPreview } from "@/components/label-preview";
import { EmptyState, PageHeader } from "@/components/ui";
import { extractCode } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";

/** /labels?codes=CE-…,CE-… : a sheet of 50 × 25 mm labels to print from the browser. */
export default async function LabelsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ codes?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const codes = ((await searchParams).codes ?? "").split(",").map((c) => extractCode(c)).filter((c): c is string => !!c).slice(0, 200);
  const supabase = await createClient();
  const { data: units } = codes.length ? await supabase.from("unit").select("code, item_type(name_fr)").in("code", codes).order("code") : { data: [] };
  const t = await getTranslations("labels");
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("title")} subtitle={t("subtitle", { n: units?.length ?? 0 })}>
          {!!units?.length && <PrintButton label={t("print")} />}
        </PageHeader>
      </div>
      {!units?.length ? (
        <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3 print:grid-cols-3 print:gap-2">
          {units.map((u) => <div key={u.code} className="break-inside-avoid"><LabelPreview code={u.code} name={u.item_type?.name_fr ?? ""} /></div>)}
        </div>
      )}
    </>
  );
}
