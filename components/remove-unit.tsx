import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/action-form";
import { btn } from "@/components/ui";
import { removeUnit } from "@/lib/actions";

/** Team lead: declares a unit missing, or takes it out of the stock for good. */
export function RemoveUnit({ code, to }: { code: string; to: "missing" | "write_off" }) {
  const t = useTranslations("exceptions");
  return (
    <ActionForm action={removeUnit} confirm={t(to === "missing" ? "confirmMissing" : "confirmWriteOff", { code })}>
      <input type="hidden" name="unit" value={code} />
      <input type="hidden" name="to" value={to} />
      <button type="submit" className={btn(to === "missing" ? "secondary" : "dangerGhost", "sm")}>{t(to === "missing" ? "declareMissing" : "writeOff")}</button>
    </ActionForm>
  );
}
