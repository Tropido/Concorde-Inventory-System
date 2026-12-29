import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReceiveForm } from "@/components/admin-forms";
import { CatalogManager } from "@/components/catalog-manager";
import { Card, PageHeader } from "@/components/ui";
import { nameOf, type Named } from "@/lib/data";
import { caller } from "@/lib/server/context";
import { catalogue } from "@/lib/server/queries";

export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale } = await params;
  const { q = "" } = await searchParams;
  setRequestLocale(locale);
  const me = await caller(locale);
  const { me: staff } = me;

  const { items, categories, slots } = await catalogue(me);
  const canManage = staff.role === "admin" || staff.role === "manager";
  const canWrite = staff.role !== "viewer";
  const name = (x: Named) => nameOf(x, locale);
  const t = await getTranslations("catalog");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { n: items.length })} />
      {canWrite && (
        <Card className="mb-4" title={t("receiveTitle")} action={<span className="text-[12.5px] text-faint">{t("receiveHint")}</span>}>
          <ReceiveForm types={items.map((x) => ({ id: x.id, name: name(x) }))} />
        </Card>
      )}
      <CatalogManager
        items={items}
        categories={categories}
        locations={slots}
        canManage={canManage}
        canWrite={canWrite}
        initialQuery={q}
      />
    </>
  );
}
