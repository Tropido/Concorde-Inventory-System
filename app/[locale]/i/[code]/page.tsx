import { redirect } from "next/navigation";

/** Label QR codes point at /i/<code>; a phone camera lands here and goes to the unit page. */
export default async function LabelLink({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  redirect(`/${locale}/units/${encodeURIComponent(code.toUpperCase())}`);
}
