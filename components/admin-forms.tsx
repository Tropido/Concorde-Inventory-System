"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { StatusPill, btn } from "@/components/ui";
import { createUser, receive, setUser } from "@/lib/actions";
import { GRADES, type Grade } from "@/lib/data";
import type { Database } from "@/lib/supabase/database.types";

type Role = Database["public"]["Enums"]["app_role"];
const ROLES: Role[] = ["admin", "manager", "team_lead", "worker", "viewer"];
const field = "h-10 w-full rounded-control border border-border bg-surface px-3 focus:outline-2 focus:outline-primary";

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
        <select name="type" required className={field}>{types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </label>
      <label className="grid gap-1.5"><span className="label">{t("qty")}</span><input name="qty" type="number" min={1} max={200} defaultValue={1} required className={field} /></label>
      <label className="grid gap-1.5"><span className="label">{t("grade")}</span>
        <select name="grade" className={field}>{GRADES.slice(0, 3).map((g) => <option key={g}>{g}</option>)}</select>
      </label>
      <button type="submit" disabled={pending} className={btn("primary")}>{t("receive")}</button>
      {error && <p role="alert" className="rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg md:col-span-4">{error}</p>}
      {codes && codes.length > 0 && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-control bg-grade-a-bg px-3 py-2 text-grade-a-fg md:col-span-4">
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
        <p role="status" className={`mx-5 mb-3 rounded-control px-3 py-2 font-semibold ${message.ok ? "bg-grade-a-bg text-grade-a-fg" : "bg-grade-e-bg text-grade-e-fg"}`}>{message.text}</p>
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
                    <select value={u.role} disabled={pending} aria-label={t("roleOf", { name: u.name })} onChange={(ev) => run(() => setUser(u.id, ev.target.value as Role, u.active), t("saved"))} className={`${field} w-44`}>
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
          className="grid items-end gap-3 border-t border-border p-5 md:grid-cols-3 xl:grid-cols-6"
          onSubmit={(ev) => {
            ev.preventDefault();
            const form = ev.currentTarget;
            run(() => createUser(new FormData(form)), t("created"), () => form.reset());
          }}
        >
          <label className="grid gap-1.5"><span className="label">{t("col.name")}</span><input name="name" required maxLength={120} className={field} /></label>
          <label className="grid gap-1.5"><span className="label">{t("email")}</span><input name="email" type="email" required className={field} dir="ltr" /></label>
          <label className="grid gap-1.5"><span className="label">{t("password")}</span><input name="password" type="text" required minLength={10} autoComplete="off" className={field} dir="ltr" /></label>
          <label className="grid gap-1.5"><span className="label">{t("col.role")}</span>
            <select name="role" defaultValue="worker" className={field}>{ROLES.map((r) => <option key={r} value={r}>{c(`role.${r}`)}</option>)}</select>
          </label>
          <label className="grid gap-1.5"><span className="label">{t("col.language")}</span>
            <select name="language" className={field}><option value="fr">Français</option><option value="ar">العربية</option></select>
          </label>
          <button type="submit" disabled={pending} className={btn("primary")}>{t("add")}</button>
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
