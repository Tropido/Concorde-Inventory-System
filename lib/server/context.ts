import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { nextCookies } from "better-auth/next-js";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { authFor, passwordSignIn, staffOf } from "./auth.ts";
import type { Ctx } from "./db.ts";

declare global {
  interface CloudflareEnv {
    DB: D1Database;
    FILES: R2Bucket;
  }
}

// The only file that reaches the bindings (lib/server/access.test.mjs checks that).
const bindings = async () => (await getCloudflareContext({ async: true })).env;
const auth = (db: D1Database) =>
  authFor({ db, secret: process.env.BETTER_AUTH_SECRET ?? "", url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000", plugins: [nextCookies()] });

/** The bindings and who is asking (`me` is null for a visitor or suspended staff). Once per request. */
export const ctx = cache(async (): Promise<Ctx> => {
  const { DB: db, FILES: files } = await bindings();
  return { db, files, me: await staffOf(auth(db), db, await headers()) };
});

export async function openSession(email: string, password: string) {
  const { DB: db } = await bindings();
  return passwordSignIn(auth(db), db, await headers(), email, password);
}
export async function closeSession() {
  const { DB: db } = await bindings();
  await auth(db).api.signOut({ headers: await headers() });
}
