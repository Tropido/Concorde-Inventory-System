import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { History } from "lucide-react";
import { UsersAdmin } from "@/components/admin-forms";
import { LabelPreview } from "@/components/label-preview";
import { RankRules } from "@/components/ranks";
import { NewTestUnit, ScannerSettings } from "@/components/scanner-settings";
import { Card, PageHeader, btn } from "@/components/ui";
import { Link } from "@/i18n/routing";
import { testRun } from "@/lib/queries";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = (await getStaff())!;
  if (staff.role === "worker") redirect(`/${locale}/w`);
  const [{ data: users }, { data: rules }, run] = await Promise.all([
    supabase.from("app_user").select("id, full_name, role, active, language").order("full_name"),
    supabase.from("rank_rule").select("rank, max_grade, premium").order("rank"),
    testRun(supabase),
  ]);
  const t = await getTranslations("settings");
  const [slot1, slot2] = run.slots;
  return (
    <div className="space-y-4">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Card title={t("usersTitle")} action={staff.role !== "admin" && <span className="text-[12.5px] text-faint">{t("adminOnly")}</span>} pad={false}>
        <UsersAdmin me={staff.id} isAdmin={staff.role === "admin"} users={(users ?? []).map((u) => ({ id: u.id, name: u.full_name, role: u.role, active: u.active, language: u.language }))} />
      </Card>
      <Card title={t("ranks.title")} action={staff.role !== "admin" && <span className="text-[12.5px] text-faint">{t("adminOnly")}</span>} pad={false}>
        <RankRules rules={rules ?? []} isAdmin={staff.role === "admin"} />
      </Card>
      <ScannerSettings />
      <Card title={t("testRun.title")}>
        <p className="text-[13px] text-muted">{t("testRun.intro")}</p>
        <div className="mt-3">
          <NewTestUnit />
        </div>
        {run.unit && (
          <>
            <ol className="mt-4 list-decimal space-y-1.5 ps-5 text-[13px]">
              <li>{t("testRun.step1", { slot: slot1 ?? "—" })}</li>
              <li>{t("testRun.step2", { slot: slot2 ?? "—" })}</li>
              <li>{t("testRun.step3")}</li>
            </ol>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <LabelPreview code={run.unit} name={t("testRun.unitLabel")} />
              {slot1 && <LabelPreview code={slot1} name={t("testRun.slotLabel", { n: 1 })} />}
              {slot2 && <LabelPreview code={slot2} name={t("testRun.slotLabel", { n: 2 })} />}
            </div>
            <Link href={`/units/${run.unit}`} className={btn("secondary", "md", "mt-4")}>
              <History className="size-4" aria-hidden /> {t("testRun.history", { code: run.unit })}
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
