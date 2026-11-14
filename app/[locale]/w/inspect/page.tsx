import { setRequestLocale } from "next-intl/server";
import { InspectionForm } from "@/components/inspection-form";

export default async function InspectPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return <InspectionForm />;
}
