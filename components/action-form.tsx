"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "@/i18n/routing";
import { cn } from "@/components/ui";
import type { Result } from "@/lib/actions";

/**
 * A plain form around a server action: shows the refusal, or clears itself and reloads the page's
 * data. It sends an `id` that only changes after a success, so a resend is recognised as the same action.
 */
export function ActionForm({ action, children, className, confirm, done }: { action: (form: FormData) => Promise<Result>; children: ReactNode; className?: string; confirm?: string; done?: string }) {
  const e = useTranslations("errors");
  const router = useRouter();
  const id = useRef<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      aria-busy={pending}
      className={cn(className, pending && "opacity-60")}
      onSubmit={(ev) => {
        ev.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const el = ev.currentTarget;
        const form = new FormData(el);
        form.set("id", (id.current ??= crypto.randomUUID()));
        startTransition(async () => {
          const r = await action(form).catch((): Result => ({ ok: false, error: "failed" }));
          setMessage(r.ok ? (done ? { ok: true, text: done } : null) : { ok: false, text: e(r.error) });
          if (!r.ok) return;
          id.current = null;
          el.reset();
          router.refresh();
        });
      }}
    >
      {children}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={cn("reveal col-span-full w-full rounded-control px-3 py-2 font-semibold", message.ok ? "bg-grade-a-bg text-grade-a-fg" : "bg-grade-e-bg text-grade-e-fg")}>{message.text}</p>
      )}
    </form>
  );
}
