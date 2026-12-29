import { setRequestLocale } from "next-intl/server";
import { ScanPopup } from "@/components/scan-popup";
import { Sidebar, TopBar } from "@/components/shell";
import { day } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { openExceptions } from "@/lib/server/queries";

export default async function ManageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await caller(locale);
  const [{ me: staff }, alerts] = [me, await openExceptions(me)];
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar user={{ name: staff.full_name, role: staff.role }} today={day(new Date(), locale, true)} alerts={alerts} />
        <main className="mx-auto max-w-[1360px] px-6 py-7 lg:px-8">{children}</main>
      </div>
      <ScanPopup />
    </div>
  );
}
