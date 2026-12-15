import { getTranslations, setRequestLocale } from "next-intl/server";
import { UsersAdmin } from "@/components/admin-forms";
import { ScannerSettings } from "@/components/scanner-settings";
import { Card, PageHeader } from "@/components/ui";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = (await getStaff())!;
  const { data: users } = await supabase.from("app_user").select("id, full_name, role, active, language").order("full_name");
  const t = await getTranslations("settings");
  return (
    <div className="space-y-4">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Card title={t("usersTitle")} action={staff.role !== "admin" && <span className="text-[12.5px] text-faint">{t("adminOnly")}</span>} pad={false}>
        <UsersAdmin me={staff.id} isAdmin={staff.role === "admin"} users={(users ?? []).map((u) => ({ id: u.id, name: u.full_name, role: u.role, active: u.active, language: u.language }))} />
      </Card>
      <ScannerSettings />
    </div>
  );
}
