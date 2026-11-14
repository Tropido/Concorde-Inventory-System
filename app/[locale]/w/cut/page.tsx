import { setRequestLocale } from "next-intl/server";
import { CutWizard } from "@/components/cut-wizard";

export default async function CutPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return <CutWizard />;
}
