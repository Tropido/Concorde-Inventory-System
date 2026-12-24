"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Check, Circle, Printer } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { Busy, StatusPill, btn, cn, field } from "@/components/ui";
import { createUser, receive, setUser } from "@/lib/actions";
import { GRADES, PASSWORD_MIN, type Grade } from "@/lib/data";
import type { Database } from "@/lib/supabase/database.types";

type Role = Database["public"]["Enums"]["app_role"];
const ROLES: Role[] = ["admin", "manager", "team_lead", "worker", "viewer"];

/** Catalogue: creates labelled units of an item type at reception. */
export function ReceiveForm({ types }: { types: { id: string; name: string }[] }) {
  const t = useTranslations("catalog");
  const e = useTranslations("errors");
  const router = useRouter();
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="grid items-end gap-3 md:grid-cols-[1fr_7rem_7rem_auto]"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        startTransition(async () => {
          const r = await receive(String(f.get("type")), Number(f.get("qty")), String(f.get("grade")) as Grade);
          setError(r.ok ? null : e(r.error));
          setCodes(r.ok ? (r.codes ?? []) : null);
          router.refresh();
        });
      }}
    >
      <label className="grid gap-1.5"><span className="label">{t("item")}</span>
        <select name="type" required className={field("md", "w-full")}>{types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </label>
      <label className="grid gap-1.5"><span className="label">{t("qty")}</span><input name="qty" type="number" min={1} max={200} defaultValue={1} required className={field("md", "w-full tabular-nums")} /></label>
      <label className="grid gap-1.5"><span className="label">{t("grade")}</span>
        <select name="grade" className={field("md", "w-full")}>{GRADES.slice(0, 3).map((g) => <option key={g}>{g}</option>)}</select>
      </label>
      <button type="submit" disabled={pending} aria-busy={pending} className={btn("primary")}><Busy on={pending} />{t("receive")}</button>
      {error && <p role="alert" className="reveal rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg md:col-span-4">{error}</p>}
      {codes && codes.length > 0 && (
        <p role="status" className="reveal flex flex-wrap items-center gap-3 rounded-control bg-grade-a-bg px-3 py-2 text-grade-a-fg md:col-span-4">
          <span className="font-semibold">{t("received", { n: codes.length, first: codes[0], last: codes[codes.length - 1] })}</span>
          {/* shortcut: codes travel in the URL, so one batch of 200 is the ceiling; store label_print_job rows for bigger runs. */}
          <Link href={`/labels?codes=${codes.join(",")}`} className="inline-flex items-center gap-1.5 font-semibold underline">
            <Printer className="size-4" aria-hidden /> {t("printLabels")}
          </Link>
        </p>
      )}
    </form>
  );
}

export type StaffRow = { id: string; name: string; role: Role; active: boolean; language: string };

/** Settings: staff accounts. Only an admin sees the controls; the database refuses anyone else. */
export function UsersAdmin({ users, me, isAdmin }: { users: StaffRow[]; me: string; isAdmin: boolean }) {
  const t = useTranslations("settings");
  const c = useTranslations("common");
  const e = useTranslations("errors");
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: Parameters<typeof e>[0] }>, done: string, after?: () => void) =>
    startTransition(async () => {
      const r = await work();
      setMessage(r.ok ? { ok: true, text: done } : { ok: false, text: e(r.error) });
      if (r.ok) after?.();
      router.refresh();
    });

  return (
    <>
      {message && (
        <p key={message.text} role="status" className={`reveal mx-5 mb-3 rounded-control px-3 py-2 font-semibold ${message.ok ? "bg-grade-a-bg text-grade-a-fg" : "bg-grade-e-bg text-grade-e-fg"}`}>{message.text}</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="border-y border-border bg-bg/60">
              {(["name", "role", "language", "status"] as const).map((h) => <th key={h} className="label px-5 py-2.5 text-start">{t(`col.${h}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-border">
                <td className="px-5 py-3 font-semibold">{u.name}{u.id === me && <span className="ms-2 text-[12px] font-normal text-faint">{t("you")}</span>}</td>
                <td className="px-5 py-3">
                  {isAdmin && u.id !== me ? (
                    <select value={u.role} disabled={pending} aria-label={t("roleOf", { name: u.name })} onChange={(ev) => run(() => setUser(u.id, ev.target.value as Role, u.active), t("saved"))} className={field("md", "w-44")}>
                      {ROLES.map((r) => <option key={r} value={r}>{c(`role.${r}`)}</option>)}
                    </select>
                  ) : (
                    c(`role.${u.role}`)
                  )}
                </td>
                <td className="px-5 py-3 uppercase text-muted">{u.language}</td>
                <td className="px-5 py-3">
                  <span className="flex items-center gap-3">
                    <StatusPill tone={u.active ? "green" : "neutral"}>{t(u.active ? "active" : "inactive")}</StatusPill>
                    {isAdmin && u.id !== me && (
                      <button type="button" disabled={pending} className={btn("ghost", "sm")} onClick={() => run(() => setUser(u.id, u.role, !u.active), t("saved"))}>
                        {t(u.active ? "deactivate" : "activate")}
                      </button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isAdmin && (
        <form
          className="grid items-start gap-3 border-t border-border p-5 md:grid-cols-3 xl:grid-cols-6"
          onSubmit={(ev) => {
            ev.preventDefault();
            const form = ev.currentTarget;
            run(() => createUser(new FormData(form)), t("created"), () => form.reset());
          }}
        >
          <label className="grid gap-1.5"><span className="label">{t("col.name")}</span><input name="name" required maxLength={120} className={field("md", "w-full")} /></label>
          <label className="grid gap-1.5"><span className="label">{t("email")}</span><input name="email" type="email" required className={field("md", "w-full")} dir="ltr" /></label>
          <PasswordField label={t("password")} />
          <label className="grid gap-1.5"><span className="label">{t("col.role")}</span>
            <select name="role" defaultValue="worker" className={field("md", "w-full")}>{ROLES.map((r) => <option key={r} value={r}>{c(`role.${r}`)}</option>)}</select>
          </label>
          <label className="grid gap-1.5"><span className="label">{t("col.language")}</span>
            <select name="language" className={field("md", "w-full")}><option value="fr">Français</option><option value="ar">العربية</option><option value="en">English</option></select>
          </label>
          {/* Top-aligned row (the password rule adds a line): the button lines up with the inputs, below their labels. */}
          <button type="submit" disabled={pending} aria-busy={pending} className={btn("primary", "md", "md:mt-[22px]")}><Busy on={pending} />{t("add")}</button>
        </form>
      )}
    </>
  );
}

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className={btn("primary")} onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden /> {label}
    </button>
  );
}

/**
 * New account password with its rule checked as the admin types (M19): the same PASSWORD_MIN the
 * createUser action enforces, shown in words and with an icon, never colour alone. The rule line is
 * the field's description, so it is read with the field, not announced on every keystroke. The
 * value stays in the form only (no state, no logging).
 */
function PasswordField({ label }: { label: string }) {
  const t = useTranslations("settings");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [ok, setOk] = useState(false);
  // The form is reset after an account is created: the rule goes back to unmet with it.
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => setOk(false);
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  return (
    <label className="grid gap-1.5">
      <span className="label">{label}</span>
      <input
        ref={input}
        name="password"
        type="text"
        required
        minLength={PASSWORD_MIN}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={id}
        onInput={(ev) => setOk(ev.currentTarget.value.length >= PASSWORD_MIN)}
        className={field("md", "w-full")}
        dir="ltr"
      />
      <span id={id} className={cn("flex items-center gap-1.5 text-[12px] transition-colors duration-[var(--t-fast)]", ok ? "text-grade-a-fg" : "text-muted")}>
        {ok ? <Check className="size-3.5 shrink-0" aria-hidden /> : <Circle className="size-3.5 shrink-0" aria-hidden />}
        {ok ? t("passwordOk") : t("passwordRule", { n: PASSWORD_MIN })}
      </span>
    </label>
  );
}
