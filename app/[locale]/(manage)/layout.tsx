import { setRequestLocale } from "next-intl/server";
import { Sidebar, TopBar } from "@/components/shell";

export default async function ManageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar />
        <main className="mx-auto max-w-[1360px] px-6 py-7 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
