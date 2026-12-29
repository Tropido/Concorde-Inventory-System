// What the other scripts leave out, on the deployed test Worker in the installed Edge: every page in fr, ar and
// en at 390 px and desktop width, a CSV round trip, a cut with a plan and a photo, and a printed QR code.
//   node scripts/flows-check.mjs --allow-staging-write [screenshot dir]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { parseCatalogCsv } from "../lib/catalog-csv.ts";
import { APP, act, asRole, interlock, ok, sql } from "./worker.mjs";

interlock();
const PRINTED = "https://concorde-inventory-d1.yassinebahri-business.workers.dev"; // the address the build puts on labels
const shots = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (shots) mkdirSync(shots, { recursive: true });
const fr = JSON.parse(readFileSync("messages/fr.json", "utf8"));
const tag = randomUUID().slice(0, 6).toUpperCase();
const [manager, lead, worker] = [await asRole("manager"), await asRole("team_lead"), await asRole("worker")];
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const browser = await chromium.launch({ channel: "msedge" });
const open = async (cookie, viewport) => {
  const context = await browser.newContext({ viewport });
  await context.addCookies(cookie.split("; ").map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1), url: APP.replace("http:", "https:"), secure: true })));
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  return page;
};
let failed = 0;
const step = async (page, name, run) => {
  try {
    console.log(`PASS  ${name}  (${await run()})`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}: ${err.message.split("\n").slice(0, 8).join(" | ")}`);
    if (shots) await page.screenshot({ path: `${shots}/fail-${name.slice(0, 10).replace(/\W/g, "")}.png`, fullPage: true }).catch(() => {});
  }
};

const [[event], [chair], [toInspect], [mirror]] = await Promise.all([
  sql`select code from event order by status = 'cancelled', code limit 1`,
  sql`select code from unit where code like 'CE-CHR-%' and status = 'available' order by code limit 1`,
  sql`select u.code from inspection_queue q join unit u on u.id = q.unit_id limit 1`,
  sql`select t.id, t.length_mm l, t.width_mm w from item_type t join item_category c on c.id = t.category_id where c.code_prefix = 'MIR' and t.name_fr = 'Miroir biseauté 120×80'`,
]);
const MANAGE = ["dashboard", "map", "racks", "locations", "catalog", "kits", "events", `events/${event.code}`, `events/${event.code}/report`, "materials", "inspections", "exceptions", "repairs", `labels?codes=${chair.code}`, "settings", `units/${chair.code}`];
const WORK = ["w", "w/pick", `w/pick?event=${event.code}`, "w/scan", "w/scan?mode=return", "w/count", "w/consume", "w/cut", `w/inspect${toInspect ? `?code=${toInspect.code}` : ""}`];

const look = async (locale, viewport) => {
  const wide = viewport === DESKTOP;
  const pages = { manage: await open(manager, viewport), work: await open(worker, viewport) };
  const name = `PAGES ${locale} at ${viewport.width} px`;
  await step(pages.manage, name, async () => {
    const wrong = [];
    await Promise.all(Object.entries(pages).map(async ([kind, page]) => {
      let path = "";
      page.on("pageerror", (e) => wrong.push(`${path}: ${e.message.slice(0, 120)}`));
      page.on("console", (m) => m.type() === "error" && wrong.push(`${path}: ${m.text().slice(0, 120)}`));
      page.on("response", (r) => r.status() >= 400 && wrong.push(`${path}: HTTP ${r.status()} ${new URL(r.url()).pathname}`));
      for (path of kind === "manage" ? MANAGE : WORK) {
        await page.goto(`${APP}/${locale}/${path}`, { waitUntil: "load" });
        await page.waitForFunction(() => !document.querySelector('[aria-busy="true"] > [role="status"]'));
        const r = await page.evaluate(() => ({ at: location.pathname, over: document.documentElement.scrollWidth - innerWidth, dir: document.documentElement.dir, text: document.body.innerText }));
        if (shots) await page.screenshot({ path: `${shots}/${locale}-${wide ? "desk" : "phone"}-${path.replace(/\W+/g, "_")}.png` });
        if (r.at !== `/${locale}/${path.split("?")[0]}`) wrong.push(`${path}: went to ${r.at}`);
        if (r.over > 0) wrong.push(`${path}: ${r.over}px sideways`);
        if (r.dir !== (locale === "ar" ? "rtl" : "ltr")) wrong.push(`${path}: ${r.dir}`);
        const raw = r.text.match(/\b(dashboard|catalog|map|racks|labels|settings|unit|materials|exceptions|repairs|kits|locations|worker|event|events|errors|common)\.[a-z][A-Za-z.]+\b/);
        if (raw) wrong.push(`${path}: raw key ${raw[0]}`);
      }
      await page.context().close();
    }));
    assert.deepEqual(wrong, []);
    return `${MANAGE.length + WORK.length} pages`;
  });
};

const csv = async () => {
  const page = await open(manager, DESKTOP);
  await step(page, "CSV two items go in through the screen and come out the same", async () => {
    await page.goto(`${APP}/fr/catalog`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: fr.catalog.importCsv }).click();
    const text = ["category_prefix;name_fr;name_ar;tracking_mode;replacement_value_tnd;repair_cost_tnd;public_ref", `CHR;"Chaise; ""dorée"" ${tag}";كرسي ${tag};unit;88,505;15,25;FLOW-A-${tag}`, `CHR;Tabouret ${tag};;unit;0,001;0;FLOW-B-${tag}`].join("\n");
    await page.locator('[role="dialog"] input[type="file"]').setInputFiles({ name: "articles.csv", mimeType: "text/csv", buffer: Buffer.from(`\uFEFF${text}`) });
    await page.getByRole("button", { name: fr.catalog.csvConfirmImport.replace("{n}", "2") }).click();
    await page.getByText(fr.catalog.csvImported.replace("{n}", "2")).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: fr.catalog.exportCsv }).click()]);
    const out = parseCatalogCsv(readFileSync(await download.path(), "utf8"), (await sql`select code_prefix from item_category`).map((c) => c.code_prefix));
    const mine = out.rows.filter((r) => r.name_fr.includes(tag)).sort((a, b) => a.public_ref.localeCompare(b.public_ref));
    assert.deepEqual(mine.map((r) => [r.name_fr, r.name_ar, r.replacement_value_tnd, r.repair_cost_tnd]), [[`Chaise; "dorée" ${tag}`, `كرسي ${tag}`, 88.505, 15.25], [`Tabouret ${tag}`, null, 0.001, 0]]);
    await sql`update item_type set archived = 1 where public_ref in ${[`FLOW-A-${tag}`, `FLOW-B-${tag}`]}`;
    return `${out.rows.length} rows exported, ${out.errors.length} unreadable`;
  });
};

const cut = async () => {
  const [code] = ok(await act(manager, "receive", mirror.id, 1, "E")).codes;
  const page = await open(lead, PHONE);
  const t = fr.worker.cut;
  await step(page, "CUT a plan with a photo, new pieces and the photo on the unit page", async () => {
    await page.goto(`${APP}/fr/w/cut?code=${code}`, { waitUntil: "networkidle" });
    await page.locator('input[type="file"]').first().setInputFiles({ name: "piece.jpg", mimeType: "image/jpeg", buffer: await page.screenshot({ type: "jpeg", quality: 80 }) });
    await page.getByRole("button", { name: t.photoStraighten }).click();
    await page.getByText(t.photoDone).waitFor();
    await page.getByRole("button", { name: t.next }).click();
    await page.getByRole("radio", { name: t.tools.corner }).click();
    const plan = page.locator(`svg[aria-label="${t.planAlt}"]`);
    const [x, y] = await plan.evaluate((s, l) => {
      const p = s.createSVGPoint();
      [p.x, p.y] = [l - 50, 50];
      const q = p.matrixTransform(s.getScreenCTM());
      return [q.x, q.y];
    }, mirror.l);
    await page.mouse.click(x, y);
    await page.getByRole("button", { name: t.next }).click();
    await page.getByRole("button", { name: t.auto }).click();
    await page.getByRole("button", { name: t.next }).click();
    await page.getByRole("button", { name: /^Découper/ }).click();
    await page.getByText(t.doneTitle).waitFor();
    const children = await sql`select c.code, c.status from unit c join unit p on p.id = c.parent_unit_id where p.code = ${code}`;
    assert.ok(children.length > 0);
    assert.equal((await sql`select status from unit where code = ${code}`)[0].status, "transformed");
    const desk = await open(manager, DESKTOP);
    await desk.goto(`${APP}/fr/units/${code}`, { waitUntil: "networkidle" });
    const photos = await desk.evaluate(() => [...document.querySelectorAll("image, img")].map((i) => i.getAttribute("href") ?? i.getAttribute("src")).filter((u) => u?.includes("/api/files/cuts/")));
    assert.ok(photos.length > 0, "the photo is on the plan");
    assert.equal(await desk.evaluate((u) => fetch(u).then((r) => r.headers.get("content-type")), photos[0]), "image/jpeg");
    if (shots) await desk.screenshot({ path: `${shots}/cut-photo.png` });
    return `${code} → ${children.length} pieces`;
  });
};

const label = async () => {
  const page = await open(manager, DESKTOP);
  await step(page, "LABEL a printed QR code opens the unit on this address", async () => {
    await page.goto(`${APP}/fr/labels?codes=${chair.code}`, { waitUntil: "networkidle" });
    prepareZXingModule({ overrides: { wasmBinary: readFileSync("public/zxing/zxing_reader.wasm").buffer }, fireImmediately: true });
    await page.evaluate(() => (document.body.style.zoom = "2"));
    const found = await readBarcodes(new Blob([await page.screenshot({ fullPage: true })]), { formats: ["QRCode"], tryHarder: true });
    assert.equal(found[0]?.text, `${PRINTED}/i/${chair.code}`);
    const link = found[0].text.replace(PRINTED, APP);
    await page.goto(link);
    await page.waitForURL(`**/units/${chair.code}`);
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(link);
    assert.match(visitor.url(), /\/login\?next=/, "a visitor signs in first");
    return found[0].text;
  });
};

await Promise.all([csv(), cut(), label()]);
for (const viewport of [DESKTOP, PHONE]) await Promise.all(["fr", "ar", "en"].map((l) => look(l, viewport)));
await browser.close();
console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
