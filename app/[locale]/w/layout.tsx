import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { OfflineSync } from "@/components/offline-sync";
import { ScanPopup } from "@/components/scan-popup";
import { getStaff } from "@/lib/supabase/server";

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1f5c45" };

/** Phone column (390 px in the design); framed on wider screens so desktop users can preview it. */
export default async function WorkerLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const staff = await getStaff();
  if (!staff) redirect(`/${locale}/login?error=inactive`);
  return (
    <div className="min-h-dvh md:bg-[#e4e7e2] md:py-8">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-bg text-[15px] leading-[22px] md:min-h-[844px] md:w-[390px] md:rounded-[36px] md:border md:border-border md:shadow-float">
        <OfflineSync user={staff.id} />
        {children}
        <ScanPopup />
      </div>
    </div>
  );
}
