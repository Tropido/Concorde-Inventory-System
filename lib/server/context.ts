import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nextCookies } from "better-auth/next-js";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { authFor, passwordSignIn, staffOf } from "./auth.ts";
import type { Ctx, Staff } from "./db.ts";

declare global {
  interface CloudflareEnv {
    DB: D1Database;
    FILES: R2Bucket;
    BETTER_AUTH_SECRET: string;
  }
}

// The only file that reaches the bindings (lib/server/access.test.mjs checks that).
const bindings = async () => (await getCloudflareContext({ async: true })).env;
const auth = ({ DB: db, BETTER_AUTH_SECRET: secret }: CloudflareEnv) =>
  authFor({ db, secret, url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000", plugins: [nextCookies()] });

/** The bindings and who is asking (`me` is null for a visitor or suspended staff). Once per request. */
export const ctx = cache(async (): Promise<Ctx> => {
  const h = await headers(); // first: it tells Next.js that this page depends on the visitor and is never pre-rendered
  const env = await bindings();
  return { db: env.DB, files: env.FILES, me: await staffOf(auth(env), env.DB, h) };
});

/** The same for a page: whoever is not active staff goes to the login page. Layouts alone would not protect a page. */
export async function caller(locale: string): Promise<Ctx & { me: Staff }> {
  const c = await ctx();
  if (!c.me) redirect(`/${locale}/login?error=inactive`);
  return { ...c, me: c.me };
}

export async function openSession(email: string, password: string) {
  const env = await bindings();
  return passwordSignIn(auth(env), env.DB, await headers(), email, password);
}
export async function closeSession() {
  await auth(await bindings()).api.signOut({ headers: await headers() });
}
