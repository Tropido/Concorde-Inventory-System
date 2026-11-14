import { setRequestLocale } from "next-intl/server";
import { Scanner } from "@/components/scanner";

export default async function ScanPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return <Scanner />;
}
