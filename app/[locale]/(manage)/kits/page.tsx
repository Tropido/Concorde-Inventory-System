import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, PageHeader, btn, field } from "@/components/ui";
import { addKit, archiveKit, setKitLine } from "@/lib/actions";
import { nameOf, type Named } from "@/lib/data";
import { createClient, getStaff } from "@/lib/supabase/server";

/** Kits: named sets of item types, reserved in one go from an event page. */
export default async function KitsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = await getStaff();
  const [{ data: kits }, { data: types }] = await Promise.all([
    supabase.from("kit").select("id, name_fr, name_ar, name_en, kit_line(item_type_id, quantity, item_type(name_fr, name_ar, name_en))").eq("archived", false).order("name_fr"),
    supabase.from("item_type").select("id, name_fr, name_ar, name_en").eq("archived", false).eq("consumable", false).order("name_fr"),
  ]);
  const t = await getTranslations("kits");
  const canManage = ["admin", "manager"].includes(staff?.role ?? "");
  const name = (x: Named) => nameOf(x, locale);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {canManage && (
        <Card className="mb-4" title={t("newTitle")}>
          <ActionForm action={addKit} className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
            <label className="grid gap-1.5"><span className="label">{t("nameFr")}</span><input name="name_fr" required maxLength={160} placeholder={t("example")} className={field("md", "w-full")} /></label>
            <label className="grid gap-1.5"><span className="label">{t("nameAr")}</span><input name="name_ar" maxLength={160} dir="rtl" className={field("md", "w-full")} /></label>
            <button type="submit" className={btn("primary")}>{t("create")}</button>
          </ActionForm>
        </Card>
      )}
      {!kits?.length ? (
        <Card><EmptyState title={t("noneTitle")} hint={t("noneHint")} /></Card>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {kits.map((k) => (
            <Card
              key={k.id}
              title={<span dir="auto">{name(k)}</span>}
              action={
                canManage && (
                  <ActionForm action={archiveKit} confirm={t("confirmArchive", { name: name(k) })}>
                    <input type="hidden" name="kit" value={k.id} />
                    <button type="submit" className={btn("dangerGhost", "sm")}>{t("archive")}</button>
                  </ActionForm>
                )
              }
            >
              <ul className="space-y-2">
                {k.kit_line.map((l) => (
                  <li key={l.item_type_id} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 font-medium" dir="auto">{name(l.item_type)}</span>
                    {canManage ? (
                      <ActionForm key={l.quantity} action={setKitLine} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="kit" value={k.id} />
                        <input type="hidden" name="item" value={l.item_type_id} />
                        <input name="quantity" type="number" min={0} max={5000} required defaultValue={l.quantity} aria-label={t("quantityOf", { name: name(l.item_type) })} className={field("md", "w-20 tabular-nums")} />
                        <button type="submit" className={btn("ghost")}>{t("save")}</button>
                      </ActionForm>
                    ) : (
                      <span className="tabular-nums">× {l.quantity}</span>
                    )}
                  </li>
                ))}
                {!k.kit_line.length && <li className="text-muted">{t("empty")}</li>}
              </ul>
              {canManage && (
                <ActionForm action={setKitLine} className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4">
                  <input type="hidden" name="kit" value={k.id} />
                  <select name="item" required aria-label={t("addItem")} defaultValue="" className={field("md", "min-w-0 flex-1 basis-40")}>
                    <option value="" disabled>{t("addItem")}</option>
                    {(types ?? []).filter((x) => !k.kit_line.some((l) => l.item_type_id === x.id)).map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
                  </select>
                  <input name="quantity" type="number" min={1} max={5000} required defaultValue={1} aria-label={t("quantity")} className={field("md", "w-20 tabular-nums")} />
                  <button type="submit" className={btn("secondary")}>{t("add")}</button>
                </ActionForm>
              )}
              {canManage && k.kit_line.length > 0 && <p className="mt-2 text-[12.5px] text-faint">{t("zeroHint")}</p>}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
