import type { D1Database } from "@cloudflare/workers-types";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { first, stamp, type Staff } from "./db.ts";
import { hashPassword, verifyPassword } from "./users.ts";

type Options = { db: D1Database; secret: string; url: string; plugins?: BetterAuthOptions["plugins"] };

/**
 * Better Auth on D1, made for each request. It has no public address: lib/actions.ts signs in and out
 * through `auth.api`, so sign-up, password and profile routes do not exist from outside.
 */
export function authFor({ db, secret, url, plugins }: Options) {
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET is missing or shorter than 32 characters");
  return betterAuth({
    database: db as never,
    secret,
    baseURL: url,
    plugins,
    telemetry: { enabled: false },
    // Our own limit (login_limit) is shared by all copies of the Worker; the built-in one is not.
    rateLimit: { enabled: false },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] }, database: { generateId: "uuid" } },
    emailAndPassword: { enabled: true, disableSignUp: true, password: { hash: hashPassword, verify: verifyPassword } },
    // Thirty days from the sign-in. Not extended: a page cannot send the longer cookie while it renders.
    session: { expiresIn: 30 * 86_400, disableSessionRefresh: true },
    databaseHooks: {
      session: {
        create: {
          before: async ({ userId }) => {
            const banned = await db.prepare("select 1 as n from user where id = ? and banned_until > ?").bind(userId, stamp()).first("n");
            return banned ? false : undefined;
          },
        },
      },
    },
  });
}
type Auth = ReturnType<typeof authFor>;

const WINDOW = 5 * 60_000;
const ATTEMPTS = 30;
/**
 * Counts a sign-in attempt for the visitor's address: 30 in the current and previous five minutes, as
 * strict as the old service or stricter. An IPv6 visitor owns a whole /64, so its first half counts.
 */
export async function attemptAllowed(db: D1Database, ip: string | null, now = Date.now()) {
  const key = !ip ? "unknown" : ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
  const w = Math.floor(now / WINDOW);
  const [, , sum] = await db.batch<{ n: number }>([
    db.prepare("delete from login_limit where window < ?").bind(w - 1),
    db.prepare("insert into login_limit (key, window, attempts) values (?, ?, 1) on conflict (key, window) do update set attempts = attempts + 1").bind(key, w),
    db.prepare("select sum(attempts) as n from login_limit where key = ?").bind(key),
  ]);
  return sum.results[0].n <= ATTEMPTS;
}

/** The staff member behind a session cookie, read from the database each time: a suspended one is null at once. */
export async function staffOf(auth: Auth, db: D1Database, headers: Headers): Promise<Staff | null> {
  const cookie = headers.get("cookie");
  if (!cookie) return null;
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) return null;
  const c = { db, files: null as never, me: null };
  return first<Staff>(c, "select id, full_name, role, language, phone, active, created_at from app_user where id = ? and active", [session.user.id], { active: "bool" });
}

/** Signs in with a password; the cookie is set by the plugin that `auth` was made with. */
export async function passwordSignIn(auth: Auth, db: D1Database, headers: Headers, email: string, password: string): Promise<Staff | "credentials" | "inactive"> {
  const ip = headers.get("cf-connecting-ip");
  if (!(await attemptAllowed(db, ip))) return "credentials";
  // Only what the session row keeps goes on: no cookie or origin of the browser decides anything here.
  const kept = new Headers({ "user-agent": headers.get("user-agent") ?? "", ...(ip && { "cf-connecting-ip": ip }) });
  let id: string;
  try {
    id = (await auth.api.signInEmail({ body: { email: email.toLowerCase(), password }, headers: kept })).user.id;
  } catch (err) {
    if (!(err instanceof Error) || !("statusCode" in err)) throw err;
    return "credentials"; // unknown address, wrong password or banned: the same answer
  }
  const staff = await first<Staff>({ db, files: null as never, me: null }, "select id, full_name, role, language, phone, active, created_at from app_user where id = ? and active", [id], { active: "bool" });
  if (staff) return staff;
  await db.prepare("delete from session where userId = ?").bind(id).run();
  return "inactive";
}
