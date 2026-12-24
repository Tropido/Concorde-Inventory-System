import { setRequestLocale } from "next-intl/server";
import { CountSlot } from "@/components/count-slot";

export default async function CountPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return <CountSlot />;
}
