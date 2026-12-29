// V1.3 screens in a real browser (installed Edge) on the test Worker:
//   node scripts/screens-v13.mjs --allow-staging-write [screenshot dir]
// Counts, exceptions, repairs, kits, consumables, locations, event report; then every new page is
// opened in every language, on desktop and phone, and checked for sideways overflow and raw keys.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { APP, accounts, act, asRole, form, interlock, ok, redirectOf, sql } from "./worker.mjs";

interlock();
const shots = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (shots) mkdirSync(shots, { recursive: true });
const fr = JSON.parse(readFileSync("messages/fr.json", "utf8"));
const tag = randomUUID().slice(0, 6).toUpperCase();
const [manager, [category], [zone]] = await Promise.all([asRole("manager"), sql`select id from item_category where code_prefix = 'CHR'`, sql`select id from location where code = 'LOC-F'`]);
// A rack of its own: counting a stocked slot would report real stock as absent.
ok(await act(manager, "addRack", form({ zone: zone.id, levels: "1", slots: "1", capacity: "10" })));
const [slot] = await sql`select id, code from location where code like 'LOC-F-R%-L1-S1' order by code desc limit 1`;
const rack = slot.code.replace("-L1-S1", "");
const type = { name_fr: `E2E écran ${tag}` };
type.id = ok(await act(manager, "createItemType", { category_id: category.id, name_fr: type.name_fr, tracking_mode: "unit", consumable: false, uom: "pc", replacement_value_tnd: 120, repair_cost_tnd: 30, buffer_days_before: 0, buffer_days_after: 0 })).id;
const newUnit = async (grade) => ({ code: ok(await act(manager, "receive", type.id, 1, grade)).codes[0] });
const move = async (unit, kind, more = {}) => ok(await act(manager, "move", randomUUID(), unit.code, kind, more));
const [counted, absent, broken, lost, spare] = await Promise.all(["A", "A", "D", "A", "A"].map(newUnit));
await Promise.all([counted, absent, lost, spare].map((u) => move(u, "put_away", { slot: slot.code })));
const newEvent = async (name, year) => {
  const at = await redirectOf(manager, "createEvent", form({ locale: "fr", client: `E2E écran ${tag}`, clientType: "particulier", rank: "gold", name, out: `${year}-01-10`, date: `${year}-01-11`, return: `${year}-01-12` }));
  return (await sql`select id, code from event where code = ${at.split("/").pop()}`)[0];
};
const event = await newEvent(`E2E écran ${tag}`, 2025);
ok(await act(manager, "setLine", event.id, type.id, 1));
await move(lost, "pick", { event: event.code });
await move(lost, "dispatch");
const open = await newEvent(`E2E kit ${tag}`, 2031);
const status = async (u) => (await sql`select status, grade from unit where code = ${u.code}`)[0];

const browser = await chromium.launch({ channel: "msedge" });
const signIn = async (role, viewport) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("dialog", (d) => d.accept());
  const { email, password } = accounts[role];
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
      const left = await sql`select id from scan_exception where unit_code = ${absent.code} and resolved_at is null`;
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
      await until("6 reserved", async () => (await sql`select quantity from reservation_line where event_id = ${open.id}`)[0]?.quantity === 6);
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
      await until("capacity saved", async () => (await sql`select capacity from location where id = ${slot.id}`)[0].capacity === before + 1);
      ok(await act(manager, "setCapacity", form({ location: slot.id, capacity: String(before) })));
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
  await until("photo loaded", () => photo.evaluate((i) => i.src.includes("/api/files/inspections/") && i.naturalWidth > 0));
  if (shots) await desk.screenshot({ path: `${shots}/photo.png` });
});
await step(phone, "CONSUME metres leave a roll", async () => {
  const left = async (code) => (await sql`select remaining_length_cm cm from unit where code = ${code}`)[0].cm;
  const [roll] = await sql`select code, remaining_length_cm cm from unit where remaining_length_cm > 100 and status in ('available', 'in_inspection') limit 1`;
  await phone.goto(`${APP}/fr/w/consume?code=${roll.code}`);
  await phone.fill("input[name=metres]", "0.01");
  if (shots) await phone.screenshot({ path: `${shots}/consume.png` });
  await phone.getByRole("button", { name: fr.worker.consume.save, exact: true }).click();
  await phone.getByText(fr.worker.consume.done).waitFor();
  assert.equal(await left(roll.code), roll.cm - 1);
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
await sql`update event set status = 'cancelled' where id in ${[event.id, open.id]}`;
await sql`update item_type set archived = 1 where id = ${type.id}`;
