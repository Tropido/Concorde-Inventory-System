import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReceiveForm } from "@/components/admin-forms";
import { Card, PageHeader } from "@/components/ui";
import { nameIn, num, tnd } from "@/lib/data";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function CatalogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = await getStaff();
  const [{ data: types }, { data: stock }] = await Promise.all([
    supabase.from("item_type").select("id, name_fr, name_ar, tracking_mode, replacement_value_tnd, item_category(code_prefix, name_fr, name_ar)").order("name_fr"),
    supabase.from("item_stock").select("*"),
  ]);
  const name = (x: { name_fr: string; name_ar: string | null }) => nameIn({ fr: x.name_fr, ar: x.name_ar ?? undefined }, locale);
  const s = new Map((stock ?? []).map((x) => [x.item_type_id, x]));
  const t = await getTranslations("catalog");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { n: types?.length ?? 0 })} />
      {staff?.role !== "viewer" && (
        <Card className="mb-4" title={t("receiveTitle")} action={<span className="text-[12.5px] text-faint">{t("receiveHint")}</span>}>
          <ReceiveForm types={(types ?? []).map((x) => ({ id: x.id, name: name(x) }))} />
        </Card>
      )}
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-b border-border bg-bg/60">
                {(["item", "category", "mode", "total", "rentable", "out", "value"] as const).map((h) => (
                  <th key={h} className={`label px-5 py-2.5 ${["total", "rentable", "out", "value"].includes(h) ? "text-end" : "text-start"}`}>{t(`col.${h}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(types ?? []).map((x) => (
                <tr key={x.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-2.5 font-semibold" dir="auto">{name(x)}</td>
                  <td className="px-5 py-2.5 text-muted">{x.item_category && <><span className="code">{x.item_category.code_prefix}</span> · {name(x.item_category)}</>}</td>
                  <td className="px-5 py-2.5 text-muted">{t(`mode.${x.tracking_mode}`)}</td>
                  <td className="px-5 py-2.5 text-end tabular-nums">{num(s.get(x.id)?.total ?? 0)}</td>
                  <td className="px-5 py-2.5 text-end tabular-nums">{num(s.get(x.id)?.rentable ?? 0)}</td>
                  <td className="px-5 py-2.5 text-end tabular-nums">{num(s.get(x.id)?.out_now ?? 0)}</td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-end tabular-nums">{tnd(x.replacement_value_tnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
