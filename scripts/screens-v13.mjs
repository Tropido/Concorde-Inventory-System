// V1.3 screens in a real browser (installed Edge) against a Staging build on :3123 (see offline-check.mjs):
//   node --env-file=.env.staging.local scripts/screens-v13.mjs --allow-staging-write [screenshot dir]
// Counts, exceptions, repairs, kits, consumables, locations, event report; then every new page is
// opened in every language, on desktop and phone, and checked for sideways overflow and raw keys.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!process.argv.includes("--allow-staging-write") || !url || url !== process.env.STAGING_SUPABASE_URL) {
  console.error("REFUSED: Staging only, with --allow-staging-write.");
  process.exit(2);
}
const APP = process.env.APP_URL ?? "http://localhost:3123";
const shots = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (shots) mkdirSync(shots, { recursive: true });
const fr = JSON.parse(readFileSync("messages/fr.json", "utf8"));
const account = (role) => readFileSync("guides/accounts.local.md", "utf8").match(new RegExp(`^\\| ${role} \\| [^|]+ \\| (\\S+) \\| \`([^\`]+)\``, "m")).slice(1);
const db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const ok = ({ data, error }) => (assert.equal(error, null, error?.message), data);
{
  const [email, password] = account("manager");
  ok(await db.auth.signInWithPassword({ email, password }));
}
const tag = randomUUID().slice(0, 6).toUpperCase();
const place = (code) => db.from("location").select("id").eq("code", code).single().then(ok);
const [reception, dispatchZone, eventsPlace, category, zone] = await Promise.all([
  place("LOC-RECEPTION"),
  place("LOC-DISPATCH"),
  place("LOC-EVENTS"),
  db.from("item_category").select("id").eq("code_prefix", "CHR").single().then(ok),
  place("LOC-F"),
]);
// A rack of its own: counting a stocked slot would report real stock as absent.
const rack = ok(await db.rpc("add_rack", { p_zone: zone.id, p_levels: 1, p_slots: 1, p_capacity: 10 }));
const slot = ok(await db.from("location").select("id, code").eq("code", `${rack}-L1-S1`).single());
const type = ok(await db.from("item_type").insert({ category_id: category.id, name_fr: `E2E écran ${tag}`, replacement_value_tnd: 120, repair_cost_tnd: 30 }).select("id, name_fr").single());
const newUnit = async (grade) => ok(await db.from("unit").insert({ item_type_id: type.id, location_id: reception.id, grade }).select("id, code").single());
const move = async (unit, kind, to, more = {}) => ok(await db.from("movement").insert({ id: randomUUID(), unit_id: unit.id, kind, to_location_id: to.id, ...more }));
const [counted, absent, broken, lost, spare] = await Promise.all(["A", "A", "D", "A", "A"].map(newUnit));
await Promise.all([move(counted, "put_away", slot), move(absent, "put_away", slot), move(lost, "put_away", slot).then(() => {}), move(spare, "put_away", slot)]);
const client = ok(await db.from("client").insert({ name: `E2E écran ${tag}`, rank: "gold" }).select("id").single());
const event = ok(await db.from("event").insert({ client_id: client.id, name: `E2E écran ${tag}`, out_date: "2025-01-10", event_date: "2025-01-11", return_date: "2025-01-12" }).select("id, code").single());
ok(await db.from("reservation_line").insert({ event_id: event.id, item_type_id: type.id, quantity: 1 }));
await move(lost, "pick", dispatchZone, { event_id: event.id });
await move(lost, "dispatch", eventsPlace, { event_id: event.id });
const open = ok(await db.from("event").insert({ client_id: client.id, name: `E2E kit ${tag}`, out_date: "2031-01-10", event_date: "2031-01-11", return_date: "2031-01-12" }).select("id, code").single());
const status = async (u) => ok(await db.from("unit").select("status, grade").eq("id", u.id).single());

const browser = await chromium.launch({ channel: "msedge" });
const signIn = async (role, viewport) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("dialog", (d) => d.accept());
  const [email, password] = account(role);
  await page.goto(`${APP}/fr/login`);
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.locator("form button[type=submit]").first().click();
  await page.waitForURL((u) => !u.pathname.includes("login"));
  return page;
};
const step = async (page, name, run) => {
  try {
    await run();
    console.log(`PASS  ${name}`);
  } catch (err) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}: ${err.message.split("\n").slice(0, 5).join(" | ")}`);
    if (shots) await page.screenshot({ path: `${shots}/fail-${name.slice(0, 12).replace(/\W/g, "")}.png`, fullPage: true });
  }
};
const until = async (what, check, ms = 12_000) => {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 300))) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
  }
};
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const [phone, desk, desk2] = await Promise.all([signIn("worker", PHONE), signIn("team_lead", DESKTOP), signIn("manager", DESKTOP)]);
const scan = async (code) => {
  const input = phone.locator("form input[dir=ltr]");
  if (!(await input.isVisible())) await phone.getByRole("button", { name: fr.worker.scan.type }).click();
  await input.fill(code);
  await phone.getByRole("button", { name: fr.worker.scan.ok, exact: true }).click();
};

await Promise.all([
  (async () => {
    await step(phone, "COUNT a worker counts a slot and sees what is absent", async () => {
      await phone.goto(`${APP}/fr/w`);
      await phone.getByRole("link", { name: fr.worker.home.countTitle }).click();
      await scan(counted.code);
      await phone.getByText(fr.worker.count.slotFirst).waitFor();
      await scan(slot.code);
      await phone.getByText(fr.worker.count.counted).waitFor();
      await scan(counted.code);
      await scan(spare.code);
      if (shots) await phone.screenshot({ path: `${shots}/count.png` });
      await phone.getByRole("button", { name: fr.worker.count.finish }).click();
      await phone.getByText(fr.worker.count.differences).waitFor();
      await phone.getByText(absent.code).waitFor();
      if (shots) await phone.screenshot({ path: `${shots}/count-result.png` });
    });
    await step(desk, "EXCEPTIONS a team lead settles the count: missing, then written off", async () => {
      await desk.goto(`${APP}/fr/exceptions`);
      const row = desk.locator("li", { has: desk.getByRole("link", { name: absent.code }) });
      await row.getByText(fr.errors.countMissing).waitFor();
      if (shots) await desk.screenshot({ path: `${shots}/exceptions.png`, fullPage: true });
      await row.getByRole("button", { name: fr.exceptions.declareMissing }).click();
      await until("unit missing", async () => (await status(absent)).status === "missing");
      await row.getByRole("button", { name: fr.exceptions.writeOff }).click();
      await until("unit written off", async () => (await status(absent)).status === "written_off");
      const left = ok(await db.from("scan_exception").select("id").eq("unit_code", absent.code).is("resolved_at", null));
      assert.equal(left.length, 0, "the count exception should be settled");
    });
    await step(desk, "REPORT an overdue unit declared missing is charged to its event", async () => {
      await desk.goto(`${APP}/fr/exceptions`);
      await desk.locator("li", { has: desk.getByRole("link", { name: lost.code }) }).getByRole("button", { name: fr.exceptions.declareMissing }).click();
      await until("unit missing", async () => (await status(lost)).status === "missing");
      await desk.goto(`${APP}/fr/events/${event.code}/report`);
      await desk.getByText(lost.code).first().waitFor();
      if (shots) await desk.screenshot({ path: `${shots}/report.png`, fullPage: true });
    });
    await step(desk, "REPAIRS a unit goes to a provider and comes back better", async () => {
      await desk.goto(`${APP}/fr/repairs`);
      await desk.fill("input[name=name]", `Atelier ${tag}`);
      await desk.fill("input[name=phone]", "+216 00 000 000");
      await desk.getByRole("button", { name: fr.repairs.addProvider }).click();
      await desk.locator("select[name=provider] option", { hasText: `Atelier ${tag}` }).waitFor({ state: "attached" });
      await desk.locator("label", { hasText: broken.code }).locator("input").check();
      await desk.selectOption("select[name=provider]", { label: `Atelier ${tag}` });
      await desk.fill("input[name=estimate]", "25.5");
      await desk.getByRole("button", { name: fr.repairs.send }).click();
      await until("unit in service", async () => (await status(broken)).status === "in_service");
      const order = desk.locator("li", { hasText: `Atelier ${tag}` }).filter({ hasText: broken.code }).first();
      await order.waitFor();
      if (shots) await desk.screenshot({ path: `${shots}/repairs.png`, fullPage: true });
      await order.getByRole("button", { name: fr.repairs.back }).click();
      await until("unit back with grade B", async () => {
        const u = await status(broken);
        return u.status !== "in_service" && u.grade === "B";
      });
      await order.getByText(fr.repairs.closed).waitFor();
    });
  })(),
  (async () => {
    await step(desk2, "KITS a manager builds a kit and adds it to an event", async () => {
      await desk2.goto(`${APP}/fr/kits`);
      await desk2.fill("input[name=name_fr]", `Kit ${tag}`);
      await desk2.getByRole("button", { name: fr.kits.create }).click();
      const card = desk2.locator("section", { has: desk2.getByRole("heading", { name: `Kit ${tag}` }) });
      await card.locator("select[name=item]").selectOption({ label: type.name_fr });
      await card.locator("input[name=quantity]").last().fill("2");
      await card.getByRole("button", { name: fr.kits.add, exact: true }).click();
      await card.getByLabel(fr.kits.quantityOf.replace("{name}", type.name_fr)).waitFor();
      if (shots) await desk2.screenshot({ path: `${shots}/kits.png`, fullPage: true });
      await desk2.goto(`${APP}/fr/events/${open.code}`);
      const kit = desk2.locator("select[name=kit]");
      await kit.selectOption({ label: await kit.locator("option", { hasText: `Kit ${tag}` }).textContent() });
      await desk2.fill("input[name=times]", "3");
      await desk2.getByRole("button", { name: fr.event.kitAdd, exact: true }).last().click();
      await until("6 reserved", async () => ok(await db.from("reservation_line").select("quantity").eq("event_id", open.id))[0]?.quantity === 6);
      await desk2.getByText(fr.event.kitDone).waitFor();
      if (shots) await desk2.screenshot({ path: `${shots}/event.png`, fullPage: true });
      await desk2.goto(`${APP}/fr/kits`);
      await card.getByRole("button", { name: fr.kits.archive }).click();
      await card.waitFor({ state: "detached" });
    });
    await step(desk2, "LOCATIONS a slot's capacity changes and its label prints", async () => {
      await desk2.goto(`${APP}/fr/locations?rack=${rack}`);
      const short = slot.code.replace("LOC-", "");
      const field = desk2.getByLabel(fr.locations.capacityOf.replace("{code}", short), { exact: true });
      const before = Number(await field.inputValue());
      await field.fill(String(before + 1));
      await field.press("Enter");
      await until("capacity saved", async () => ok(await db.from("location").select("capacity").eq("id", slot.id).single()).capacity === before + 1);
      ok(await db.from("location").update({ capacity: before }).eq("id", slot.id));
      if (shots) await desk2.screenshot({ path: `${shots}/locations.png` });
      await desk2.goto(`${APP}/fr/labels?codes=${slot.code}`);
      await desk2.getByText(slot.code, { exact: true }).waitFor();
    });
  })(),
]);
await step(phone, "SETTINGS a worker is sent back to the phone screens", async () => {
  await phone.goto(`${APP}/fr/settings`);
  await phone.waitForURL("**/fr/w");
});
await step(phone, "PHOTO an inspection photo is uploaded and opens on the unit page", async () => {
  const unit = await newUnit("A");
  await phone.goto(`${APP}/fr/w/inspect?code=${unit.code}`);
  await phone.getByRole("radio").nth(3).click(); // D: a lower grade needs a photo
  await phone.setInputFiles("input[type=file]", { name: "photo.png", mimeType: "image/png", buffer: await phone.screenshot() });
  await phone.getByRole("button", { name: fr.worker.inspect.save, exact: true }).click();
  await phone.getByText(fr.worker.inspect.savedTitle).waitFor();
  await desk.goto(`${APP}/fr/units/${unit.code}`);
  const photo = desk.getByRole("img", { name: fr.unit.photoInspection }).first();
  await photo.scrollIntoViewIfNeeded();
  await until("photo loaded", () => photo.evaluate((i) => i.src.includes("/sign/inspections/") && i.naturalWidth > 0));
  if (shots) await desk.screenshot({ path: `${shots}/photo.png` });
});
await step(phone, "CONSUME metres leave a roll", async () => {
  const [roll] = ok(await db.from("unit").select("id, code, remaining_length_m").gt("remaining_length_m", 1).in("status", ["available", "in_inspection"]).limit(1));
  await phone.goto(`${APP}/fr/w/consume?code=${roll.code}`);
  await phone.fill("input[name=metres]", "0.01");
  if (shots) await phone.screenshot({ path: `${shots}/consume.png` });
  await phone.getByRole("button", { name: fr.worker.consume.save, exact: true }).click();
  await phone.getByText(fr.worker.consume.done).waitFor();
  const now = ok(await db.from("unit").select("remaining_length_m").eq("id", roll.id).single()).remaining_length_m;
  assert.ok(Math.abs(roll.remaining_length_m - now - 0.01) < 1e-6, `${roll.remaining_length_m} → ${now}`);
});

// Every new or changed page, every language, desktop and phone.
const PAGES = ["/exceptions", "/repairs", "/kits", "/locations", "/settings", "/catalog", `/events/${open.code}`, `/units/${counted.code}`, "/dashboard"];
const look = async (page, locale, path, size, name) => {
  const errors = [];
  const listen = (m) => m.type() === "error" && errors.push(m.text());
  page.on("console", listen);
  await page.setViewportSize(size);
  await page.goto(`${APP}/${locale}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, dir: document.documentElement.dir, text: document.body.innerText }));
  page.off("console", listen);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
  const raw = r.text.match(/\b(exceptions|repairs|kits|locations|worker|event|errors)\.[a-z][\w.]+/);
  assert.ok(r.over <= 0, `${name}: ${r.over}px sideways`);
  assert.equal(r.dir, locale === "ar" ? "rtl" : "ltr", name);
  assert.equal(raw, null, `${name}: raw key ${raw?.[0]}`);
  assert.deepEqual(errors, [], name);
};
await Promise.all([
  step(desk2, "PAGES desktop, every language", async () => {
    for (const l of ["fr", "ar", "en"]) for (const p of PAGES) await look(desk2, l, p, DESKTOP, `${l}-desk-${p.split("/")[1]}`);
  }),
  step(desk, "PAGES phone width, every language", async () => {
    for (const l of ["fr", "ar", "en"]) for (const p of PAGES) await look(desk, l, p, PHONE, `${l}-phone-${p.split("/")[1]}`);
  }),
  step(phone, "PAGES worker app, every language", async () => {
    for (const l of ["fr", "ar", "en"]) for (const p of ["/w", "/w/count", "/w/consume"]) await look(phone, l, p, PHONE, `${l}-worker-${p.split("/")[2] ?? "home"}`);
  }),
]);
await browser.close();
// The events and the item type leave the working lists; units and movements are append-only.
await Promise.all([
  db.from("event").update({ status: "cancelled" }).in("id", [event.id, open.id]),
  db.from("item_type").update({ archived: true }).eq("id", type.id),
]);
