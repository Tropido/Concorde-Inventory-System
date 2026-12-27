import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle } from "lucide-react";
import { LanguageSwitch } from "@/components/shell";
import { btn, field as fieldStyle } from "@/components/ui";
import { DemoLogins } from "@/components/demo-logins";
import { ForgetPages } from "@/components/offline-sync";
import { signIn } from "@/lib/actions";
import { demoLogins } from "@/lib/demo-logins";

const field = fieldStyle("lg", "w-full");

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { error, next } = await searchParams;
  const t = await getTranslations("login");

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <ForgetPages />
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-control bg-primary text-[14px] font-bold text-white">CS</span>
            <div className="leading-tight">
              <div className="font-bold">Concorde Stock</div>
              <div className="text-[12px] text-faint">Concorde Events</div>
            </div>
          </div>
          <LanguageSwitch className="text-muted hover:text-text" />
        </div>
        <form action={signIn} className="rounded-card border border-border bg-surface p-6 shadow-card">
          <h1 className="text-title">{t("title")}</h1>
          <p className="mt-1 text-muted">{t("subtitle")}</p>
          {error && (
            <p role="alert" className="mt-4 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 text-grade-e-fg">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t(error === "inactive" ? "inactive" : "error")}
            </p>
          )}
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="next" value={next ?? ""} />
          <label className="mt-5 grid gap-1.5">
            <span className="label">{t("email")}</span>
            <input name="email" type="email" autoComplete="username" required className={field} dir="ltr" />
          </label>
          <label className="mt-4 grid gap-1.5">
            <span className="label">{t("password")}</span>
            <input name="password" type="password" autoComplete="current-password" required className={field} dir="ltr" />
          </label>
          <button type="submit" className={btn("primary", "lg", "mt-6 w-full")}>{t("submit")}</button>
          <p className="mt-4 text-center text-[12.5px] text-faint">{t("help")}</p>
          <DemoLogins accounts={demoLogins(process.env.DEMO_LOGINS, process.env.APP_ENV ?? process.env.VERCEL_ENV)} />
        </form>
      </div>
    </main>
  );
}
