"use client";

import { useTranslations } from "next-intl";
import { UserRound } from "lucide-react";
import { btn } from "@/components/ui";

/** Test phase only: one click fills the login form with a test account and signs in. */
export function DemoLogins({ accounts }: { accounts: { email: string; password: string }[] }) {
  const t = useTranslations("login");
  if (!accounts.length) return null;
  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="label">{t("demo")}</div>
      <div className="mt-2 grid gap-2">
        {accounts.map((a) => (
          <button
            key={a.email}
            type="button"
            dir="ltr"
            className={btn("secondary", "md", "w-full justify-start")}
            onClick={(ev) => {
              const form = ev.currentTarget.form!;
              (form.elements.namedItem("email") as HTMLInputElement).value = a.email;
              (form.elements.namedItem("password") as HTMLInputElement).value = a.password;
              form.requestSubmit();
            }}
          >
            <UserRound className="size-4" aria-hidden /> {a.email}
          </button>
        ))}
      </div>
    </div>
  );
}
