// Signing in on D1: old bcrypt passwords, suspended and banned accounts, limits, no way to sign up.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createAuthMiddleware } from "better-auth/api";
import { attemptAllowed, authFor, passwordSignIn, staffOf } from "./auth.ts";
import { stamp } from "./db.ts";
import { insertRows, testBindings } from "./testing.mjs";
import { accountRows } from "./users.ts";

let t, auth, ids;
const PASSWORD = "correct horse 1";
/** Signs in and gives back the cookie a browser would keep. */
async function browser(email, password = PASSWORD, headers = {}) {
  const cookies = [];
  const plugin = { id: "keep", hooks: { after: [{ matcher: () => true, handler: createAuthMiddleware(async (c) => void cookies.push(...(c.context.responseHeaders?.getSetCookie() ?? []))) }] } };
  const result = await passwordSignIn(authFor({ ...options(), plugins: [plugin] }), t.db, new Headers({ "cf-connecting-ip": "203.0.113.1", ...headers }), email, password);
  return { result, cookies, headers: new Headers({ cookie: cookies.map((c) => c.split(";")[0]).join("; ") }) };
}
const options = () => ({ db: t.db, secret: "Q7r9xT2mK4vB8nL1pZ6cW3yH5dF0gJ-test", url: "https://stock.example.test" });

before(async () => {
  t = await testBindings();
  auth = authFor(options());
  ids = {};
  for (const name of ["admin", "worker", "suspended", "banned", "unbanned"]) {
    const { user, account, staff } = await accountRows({ email: `${name}@example.test`, password: PASSWORD, name, role: name === "worker" ? "worker" : "admin", language: "fr" });
    ids[name] = user.id;
    const banned_until = name === "banned" ? stamp(Date.now() + 1e9) : name === "unbanned" ? stamp(Date.now() - 1e9) : null;
    // Supabase wrote its hashes with the $2a$ prefix.
    await insertRows(t.db, "user", [{ ...user, banned_until }]);
    await insertRows(t.db, "account", [{ ...account, password: account.password.replace(/^\$2b/, "$2a") }]);
    await insertRows(t.db, "app_user", [{ ...staff, active: name === "suspended" ? 0 : 1 }]);
  }
});
after(() => t.stop());
const clearLimit = () => t.db.prepare("delete from login_limit").run();

test("a copied password signs in; the session belongs to that person and lasts 30 days", async () => {
  const b = await browser("Worker@Example.test", PASSWORD, { "user-agent": "phone" });
  assert.equal(b.result.id, ids.worker);
  const me = await staffOf(auth, t.db, b.headers);
  assert.equal(me.role, "worker");
  assert.equal(me.active, true);
  assert.equal(b.cookies.length, 1);
  assert.match(b.cookies[0], /^__Secure-.*HttpOnly.*SameSite=Lax/i);
  const row = await t.db.prepare("select * from session where userId = ?").bind(ids.worker).first();
  assert.equal(row.ipAddress, "203.0.113.1");
  assert.equal(row.userAgent, "phone");
  assert.equal(Math.round((new Date(row.expiresAt) - Date.now()) / 86_400_000), 30);
});

test("a wrong password, an unknown address and a banned account get the same answer and no session", async () => {
  await clearLimit();
  for (const [email, password] of [["worker@example.test", "wrong"], ["nobody@example.test", PASSWORD], ["banned@example.test", PASSWORD], ["", ""]]) {
    const b = await browser(email, password);
    assert.equal(b.result, "credentials", email);
    assert.deepEqual(b.cookies.filter((c) => !/Max-Age=0/i.test(c)), []);
  }
  assert.equal((await browser("unbanned@example.test")).result.id, ids.unbanned);
});

test("suspended staff cannot sign in, and lose a running session at once", async () => {
  await clearLimit();
  const refused = await browser("suspended@example.test");
  assert.equal(refused.result, "inactive");
  assert.equal(await staffOf(auth, t.db, refused.headers), null);
  const b = await browser("admin@example.test");
  assert.equal((await staffOf(auth, t.db, b.headers)).id, ids.admin);
  await t.db.prepare("update app_user set active = 0 where id = ?").bind(ids.admin).run();
  assert.equal(await staffOf(auth, t.db, b.headers), null);
  await t.db.prepare("update app_user set active = 1, role = 'viewer' where id = ?").bind(ids.admin).run();
  assert.equal((await staffOf(auth, t.db, b.headers)).role, "viewer"); // the new role counts at once
});

test("a changed, foreign or signed-out cookie is nobody", async () => {
  await clearLimit();
  const b = await browser("worker@example.test");
  const cookie = b.headers.get("cookie");
  assert.equal(await staffOf(auth, t.db, new Headers()), null);
  assert.equal(await staffOf(auth, t.db, new Headers({ cookie: cookie.replace(/=./, "=x") })), null);
  assert.equal(await staffOf(authFor({ ...options(), secret: "o".repeat(40) }), t.db, b.headers), null);
  await auth.api.signOut({ headers: b.headers });
  assert.equal(await staffOf(auth, t.db, b.headers), null);
});

test("nobody can sign up", async () => {
  const before = await t.db.prepare("select count(*) as n from user").first("n");
  await assert.rejects(auth.api.signUpEmail({ body: { email: "new@example.test", password: PASSWORD, name: "New", role: "admin" } }));
  assert.equal(await t.db.prepare("select count(*) as n from user").first("n"), before);
});

test("30 attempts for one address, also when they come at once; other addresses go on", async () => {
  await clearLimit();
  const now = 1_800_000_000_000;
  const tries = await Promise.all(Array.from({ length: 40 }, () => attemptAllowed(t.db, "198.51.100.7", now)));
  assert.equal(tries.filter(Boolean).length, 30);
  assert.equal(await attemptAllowed(t.db, "198.51.100.8", now), true);
  assert.equal(await attemptAllowed(t.db, "198.51.100.7", now + 5 * 60_000), false);
  assert.equal(await attemptAllowed(t.db, "198.51.100.7", now + 11 * 60_000), true);
  // One IPv6 visitor cannot walk through their own addresses.
  const six = await Promise.all(Array.from({ length: 31 }, (_, i) => attemptAllowed(t.db, `2001:db8:1:2:${i}::1`, now)));
  assert.equal(six.filter(Boolean).length, 30);
  await clearLimit();
  await t.db.prepare("insert into login_limit values ('203.0.113.1', ?, 30)").bind(Math.floor(Date.now() / 300_000)).run();
  assert.equal((await browser("worker@example.test")).result, "credentials");
});
