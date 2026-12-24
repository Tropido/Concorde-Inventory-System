// Offline queue in a real browser (installed Edge) against a production build on Staging.
// Build and start with the Staging env, or the build takes Production from .env.local:
//   node --env-file=.env.staging.local node_modules/next/dist/bin/next build   (then: start -p 3123)
//   node --env-file=.env.staging.local scripts/offline-check.mjs --allow-staging-write
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!process.argv.includes("--allow-staging-write") || !url || url !== process.env.STAGING_SUPABASE_URL) {
  console.error("REFUSED: Staging only, with --allow-staging-write.");
  process.exit(2);
}
const APP = process.env.APP_URL ?? "http://localhost:3123";
const fr = JSON.parse(readFileSync("messages/fr.json", "utf8"));
const account = (role) => readFileSync("guides/accounts.local.md", "utf8").match(new RegExp(`^\\| ${role} \\| [^|]+ \\| (\\S+) \\| \`([^\`]+)\``, "m")).slice(1);
const db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const ok = ({ data, error }) => (assert.equal(error, null, error?.message), data);
{
  const [email, password] = account("manager");
  ok(await db.auth.signInWithPassword({ email, password }));
}
const [reception, type, slots] = await Promise.all([
  db.from("location").select("id").eq("code", "LOC-RECEPTION").single().then(ok),
  db.from("item_type").select("id").eq("public_ref", "TEST-SCAN").single().then(ok),
  db.from("location").select("id, code").like("code", "LOC-F-R%-S2").order("code", { ascending: false }).limit(1).then(ok),
]);
const units = ok(await db.from("unit").insert([1, 2].map(() => ({ item_type_id: type.id, location_id: reception.id, grade: "A" }))).select("id, code"));
const slot = slots[0].code;
const where = async (id) => ok(await db.from("unit").select("location:location_id(code)").eq("id", id).single()).location.code;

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
  const [email, password] = account("worker");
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
  assert.equal(await where(units[0].id), "LOC-RECEPTION");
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
  await eventually(async () => (await where(units[0].id)) === slot);
  await page.getByText("1 scan refusé").waitFor();
  const [e] = ok(await db.from("scan_exception").select("reason, detail").eq("unit_code", units[1].code));
  assert.deepEqual([e.reason, e.detail.action], ["unknownSlot", "put_away"]);
  await eventually(async () => !(await page.getByText("en attente").isVisible()));
});
await browser.close();
