import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle, ScanLine } from "lucide-react";
import { Link } from "@/i18n/routing";
import { CutWizard } from "@/components/cut-wizard";
import { btn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameOf, type Named } from "@/lib/data";
import { extractCode } from "@/lib/scan";
import { caller } from "@/lib/server/context";
import { pieceToCut } from "@/lib/server/queries";

/** Step 1 asks for the parent piece's code (typed or sent by the gun); ?code=… opens the wizard. */
export default async function CutPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code: raw } = await searchParams;
  const code = raw ? extractCode(raw) : null;
  const t = await getTranslations("worker.cut");
  const e = await getTranslations("errors");
  const me = await caller(locale);
  const name = (x: Named) => nameOf(x, locale);

  const piece = code ? await pieceToCut(me, code) : null;
  const u = piece?.unit;
  const type = u?.item_type;
  const L = u?.length_mm ?? type?.length_mm;
  const W = u?.width_mm ?? type?.width_mm;
  // Same refusals as the database (cut_unit), shown before the worker plans anything.
  const problem = !raw ? null : !u || !type ? "unknownUnit" : type.tracking_mode !== "material" || !L || !W ? "notMaterial" : u.grade_provisional ? "provisional" : !["available", "in_inspection"].includes(u.status) ? "notAvailable" : null;

  if (piece && u && type && L && W && !problem) {
    return (
      <CutWizard
        key={u.code}
        parent={{ code: u.code, name: name(type), typeId: type.id, l: Math.max(L, W), w: Math.min(L, W), t: u.thickness_mm ?? type.thickness_mm, grade: u.grade }}
        types={piece.types.map((x) => ({ id: x.id, name: name(x), l: x.length_mm, w: x.width_mm }))}
        defaults={{ margin: type.item_category.cut_margin_mm, kerf: type.item_category.kerf_mm }}
      />
    );
  }

  return (
    <>
      <MobileHeader title={t("title")} />
      <form className="flex-1 px-4 pt-6">
        <h1 className="text-mtitle">{t("askTitle")}</h1>
        <p className="mt-1 text-muted">{t("askHint")}</p>
        {problem && (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {e(problem)}
          </p>
        )}
        <input name="code" defaultValue={raw ?? ""} required autoFocus placeholder="CE-MIR-000198" aria-label={t("askTitle")} dir="ltr" autoCapitalize="characters" className="mt-5 h-16 w-full rounded-control border border-border bg-surface px-4 font-mono text-[18px]" />
        <button type="submit" className={btn("primary", "lg", "mt-4 w-full")}>{t("askGo")}</button>
        <Link href="/w/scan?for=cut" className={btn("secondary", "lg", "mt-3 w-full")}>
          <ScanLine className="size-6" aria-hidden /> {t("askScan")}
        </Link>
      </form>
    </>
  );
}
