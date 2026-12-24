import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ScanPopup } from "@/components/scan-popup";
import { Sidebar, TopBar } from "@/components/shell";
import { day } from "@/lib/format";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function ManageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const staff = await getStaff();
  if (!staff) redirect(`/${locale}/login?error=inactive`);
  const { count } = await (await createClient()).from("scan_exception").select("id", { count: "exact", head: true }).is("resolved_at", null);
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar user={{ name: staff.full_name, role: staff.role }} today={day(new Date(), locale, true)} alerts={count ?? 0} />
        <main className="mx-auto max-w-[1360px] px-6 py-7 lg:px-8">{children}</main>
      </div>
      <ScanPopup />
    </div>
  );
}
