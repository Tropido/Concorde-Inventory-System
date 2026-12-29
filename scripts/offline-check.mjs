// Offline queue in a real browser (installed Edge) on the test Worker.
//   node scripts/offline-check.mjs --allow-staging-write
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { APP, accounts, act, asRole, interlock, ok, sql } from "./worker.mjs";

interlock();
const fr = JSON.parse(readFileSync("messages/fr.json", "utf8"));
const [manager, [type], [{ code: slot }]] = await Promise.all([
  asRole("manager"),
  sql`select id from item_type where public_ref = 'TEST-SCAN'`,
  sql`select code from location where code like 'LOC-F-R%-S2' order by code desc limit 1`,
]);
const units = ok(await act(manager, "receive", type.id, 2, "A")).codes.map((code) => ({ code }));
const where = async (code) => (await sql`select l.code from unit u join location l on l.id = u.location_id where u.code = ${code}`)[0].code;

const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
page.setDefaultTimeout(15_000);
const step = async (name, run) => {
  try {
    await run();
    console.log(`PASS  ${name}`);
  } catch (err) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}: ${err.message.split("\n").slice(0, 4).join(" | ")}`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/fail-${Date.now()}.png` });
  }
};
const scan = async (code) => {
  const input = page.locator("form input[dir=ltr]");
  if (!(await input.isVisible())) await page.getByRole("button", { name: fr.worker.scan.type }).click();
  await input.fill(code);
  await page.getByRole("button", { name: fr.worker.scan.ok, exact: true }).click();
};
const eventually = async (check, ms = 12_000) => {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 300))) {
    if (await check()) return;
    if (Date.now() > end) throw new Error("timed out");
  }
};

await step("worker home saves the pages for offline use", async () => {
  const { email, password } = accounts.worker;
  await page.goto(`${APP}/fr/login`);
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.locator("form button[type=submit]").first().click();
  await page.waitForURL("**/fr/w");
  await page.waitForFunction(() => sessionStorage.getItem("offline-pages-fr"), null, { timeout: 45_000 });
});
await step("the scanner opens and saves a put-away without a signal", async () => {
  await context.setOffline(true);
  await page.goto(`${APP}/fr/w/scan`);
  await scan(units[0].code);
  await page.getByText(fr.worker.scan.heldHint).waitFor();
  await scan(slot);
  await page.getByText(fr.worker.scan.queued).waitFor();
  await page.getByText("1 scan en attente").waitFor();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/offline.png` });
  assert.equal(await where(units[0].code), "LOC-RECEPTION");
});
await step("queued scans survive a reload", async () => {
  await page.reload();
  await page.getByText("1 scan en attente").waitFor();
  await scan(units[1].code);
  await scan("LOC-F-R99-L9-S9"); // no such slot: the server will refuse it
  await page.getByText("2 scans en attente").waitFor();
});
await step("back online: both are sent, the refused one is reported", async () => {
  await context.setOffline(false);
  await eventually(async () => (await where(units[0].code)) === slot);
  await page.getByText("1 scan refusé").waitFor();
  const [e] = await sql`select reason, detail from scan_exception where unit_code = ${units[1].code}`;
  assert.deepEqual([e.reason, JSON.parse(e.detail).action], ["unknownSlot", "put_away"]);
  await eventually(async () => !(await page.getByText("en attente").isVisible()));
});

/* The same phone, next person: what the first one saw is gone, what they scanned is not. */
const cached = () => page.evaluate(async () => (await (await caches.open("pages-v1")).keys()).length);
const signInHere = async (role) => {
  await page.fill("input[name=email]", accounts[role].email);
  await page.fill("input[name=password]", accounts[role].password);
  await page.locator("form button[type=submit]").first().click();
  await page.waitForURL((u) => !u.pathname.includes("login"));
};
await step("a session that ends keeps the queued scans, and nobody else sends them", async () => {
  const [u] = ok(await act(manager, "receive", type.id, 1, "A")).codes;
  await context.setOffline(true);
  await page.goto(`${APP}/fr/w/scan`);
  await scan(u);
  await page.getByText(fr.worker.scan.heldHint).waitFor();
  await scan(slot);
  await page.getByText("1 scan en attente").waitFor();
  await context.clearCookies();
  await context.setOffline(false);
  await page.goto(`${APP}/fr/w`);
  await page.waitForURL("**/login**");
  await eventually(async () => (await cached()) === 0);
  await signInHere("team_lead");
  await page.goto(`${APP}/fr/w`);
  await page.waitForTimeout(3000);
  assert.equal(await where(u), "LOC-RECEPTION", "another person's session must not send it");
  await context.clearCookies();
  await page.goto(`${APP}/fr/login`);
  await signInHere("worker");
  await eventually(async () => (await where(u)) === slot);
});
await step("after sign-out: no saved page, no photo, no page from the back button", async () => {
  await page.goto(`${APP}/fr/w`);
  await page.waitForFunction(() => sessionStorage.getItem("offline-pages-fr"), null, { timeout: 45_000 });
  assert.ok((await cached()) > 0);
  const [photo] = await sql`select json_extract(photos, '$[0]') path from inspection where json_array_length(photos) > 0 order by created_at desc limit 1`;
  const file = `${APP}/api/files/inspections/${photo.path}`;
  const status = () => page.evaluate((u) => fetch(u).then((r) => r.status), file);
  assert.equal(await status(), 200);
  await page.locator("form", { has: page.locator("input[name=locale]") }).locator("button[type=submit]").first().click();
  await page.waitForURL("**/login**");
  await eventually(async () => (await cached()) === 0);
  assert.equal(await status(), 401, "photo after sign-out");
  await page.goBack();
  await page.waitForTimeout(1500);
  assert.match(page.url(), /login/, "back button");
  await context.setOffline(true);
  await page.goto(`${APP}/fr/w`).catch(() => {});
  assert.equal(await page.getByText(fr.worker.home.countTitle).count(), 0, "worker home without a signal after sign-out");
});
await browser.close();
