import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { PrintButton } from "@/components/admin-forms";
import { LabelPreview } from "@/components/label-preview";
import { EmptyState, PageHeader, cn } from "@/components/ui";
import { extractCode } from "@/lib/scan";
import type { LabelFormat } from "@/lib/scanner-prefs";
import { createClient } from "@/lib/supabase/server";

const FORMATS: LabelFormat[] = ["dual-70x35", "dual-50x25", "qr-50x25"];

/** /labels?codes=CE-…,CE-…&format=dual-70x35 : printable sheet of QR + Code 128 labels. */
export default async function LabelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ codes?: string; format?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const format: LabelFormat = FORMATS.includes(sp.format as LabelFormat) ? (sp.format as LabelFormat) : "dual-70x35";
  const codes = (sp.codes ?? "")
    .split(",")
    .map((c) => extractCode(c))
    .filter((c): c is string => !!c)
    .slice(0, 200);
  const supabase = await createClient();
  const [{ data: ce }, { data: loc }] = codes.length
    ? await Promise.all([
        supabase.from("unit").select("code, item_type(name_fr)").in("code", codes).order("code"),
        supabase.from("location").select("code, name").in("code", codes).order("code"),
      ])
    : [{ data: [] }, { data: [] }];
  const units = [...(ce ?? []).map((u) => ({ code: u.code, name: u.item_type?.name_fr ?? "" })), ...(loc ?? []).map((l) => ({ code: l.code, name: l.name ?? "" }))];
  const t = await getTranslations("labels");
  const rawCodes = codes.join(",");

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("title")} subtitle={t("subtitle", { n: units.length, format: t(`format.${format}`) })}>
          {units.length > 0 && (
            <>
              <div className="inline-flex rounded-control border border-border bg-surface p-0.5 shadow-card" role="group" aria-label={t("formatLabel")}>
                {FORMATS.map((f) => (
                  <Link
                    key={f}
                    href={`/labels?codes=${encodeURIComponent(rawCodes)}&format=${f}`}
                    aria-current={format === f ? "true" : undefined}
                    className={cn(
                      "rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                      format === f ? "bg-primary text-white" : "text-muted hover:text-text",
                    )}
                  >
                    {t(`format.${f}`)}
                  </Link>
                ))}
              </div>
              <PrintButton label={t("print")} />
            </>
          )}
        </PageHeader>
      </div>
      {!units.length ? (
        <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
      ) : (
        <div
          className={cn(
            "grid gap-3",
            format === "dual-70x35"
              ? "grid-cols-[repeat(auto-fill,minmax(300px,1fr))] print:grid-cols-2 print:gap-2"
              : "grid-cols-[repeat(auto-fill,minmax(260px,1fr))] print:grid-cols-3 print:gap-2",
          )}
        >
          {units.map((u) => (
            <div key={u.code} className="break-inside-avoid">
              <LabelPreview code={u.code} name={u.name} format={format} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
