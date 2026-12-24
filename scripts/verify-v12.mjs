// Read-only Playwright verification for Concorde Stock V1.2 (Catalogue V2, Dual Labels, Scanner Diagnostics, RTL).
// Never submits any mutation to Supabase. Usage: node --env-file=.env.local scripts/verify-v12.mjs [baseUrl]
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:3123";
const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map(
    (m) => [m[1], { email: m[2], password: m[3] }],
  ),
);

const results = [];
const check = (id, name, ok, detail = "") => {
  results.push({ id, name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(6)} ${name}${detail ? `  (${detail})` : ""}`);
};

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });

async function session(role, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, locale: "fr-FR" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/fr/login`);
  await page.fill('input[name="email"]', accounts[role].email);
  await page.fill('input[name="password"]', accounts[role].password);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith("/login")), page.click('button[type="submit"]')]);
  return { context, page, errors };
}

/* 1. Catalogue V2: Grid/Table, Search, Modals (read-only), Responsive & Arabic RTL */
{
  const { context, page, errors } = await session("manager", { width: 1440, height: 900 });
  await page.goto(`${BASE}/fr/catalog`, { waitUntil: "load" });
  await page.waitForSelector('button:has-text("Nouvel article")');

  const cardsCount = await page.locator("article").count();
  check("CAT-1", "Catalogue grid view renders visual product cards", cardsCount > 0, `${cardsCount} cards`);

  // Switch to table view
  await page.click('button:has-text("Tableau")');
  const rowsCount = await page.locator("tbody tr").count();
  check("CAT-2", "Catalogue table view switches cleanly with matching row count", rowsCount === cardsCount, `${rowsCount} rows`);

  // Filter via live search
  await page.fill('input[placeholder*="Rechercher par nom"]', "Napoléon");
  const filteredRows = await page.locator("tbody tr").count();
  check("CAT-3", "Catalogue search narrows results live", filteredRows > 0 && filteredRows < rowsCount, `${filteredRows}/${rowsCount}`);
  await page.click('button:has-text("Réinitialiser les filtres")');
  const restoredRows = await page.locator("tbody tr").count();
  check("CAT-4", "Clear filters restores full catalogue", restoredRows === rowsCount, `${restoredRows}`);

  // Product modal opens & closes with Escape (never submitted)
  await page.click('button:has-text("Nouvel article")');
  await page.waitForSelector('[role="dialog"]');
  const hasPreview = (await page.locator('[role="dialog"] :text("Aperçu illustratif")').count()) > 0;
  const hasInitReceive = (await page.locator('[role="dialog"] :text("Réceptionner du stock physique immédiatement")').count()) > 0;
  check("CAT-5", "New product modal shows live visual preview and optional receiving", hasPreview && hasInitReceive);
  await page.keyboard.press("Escape");
  check("CAT-6", "Product modal closes on Escape", (await page.locator('[role="dialog"]').count()) === 0);

  // Categories modal
  await page.click('button:has-text("Catégories")');
  await page.waitForSelector('[role="dialog"]');
  const catRows = await page.locator('[role="dialog"] tbody tr').count();
  check("CAT-7", "Categories modal lists existing categories with margin/kerf", catRows >= 5, `${catRows} categories`);
  await page.keyboard.press("Escape");

  // CSV Import modal
  await page.click('button:has-text("Importer CSV")');
  await page.waitForSelector('[role="dialog"]');
  const hasTemplate = (await page.locator('[role="dialog"] button:has-text("Modèle CSV")').count()) > 0;
  check("CAT-8", "CSV import modal renders template download and upload dropzone", hasTemplate);
  await page.keyboard.press("Escape");

  // Dual-format labels page
  await page.goto(`${BASE}/fr/labels?codes=CE-CHR-000377&format=dual-70x35`, { waitUntil: "load" });
  const hasCode128 = (await page.locator('svg[aria-label="Code 128 CE-CHR-000377"]').count()) === 1;
  const svgCount = await page.locator("main svg").count();
  check("LBL-1", "Dual-format 70x35 label renders both QR and Code 128 SVGs", hasCode128 && svgCount >= 2, `svgs=${svgCount}`);

  await page.click('a:has-text("50 × 25 mm · QR seul")');
  await page.waitForURL(/format=qr-50x25/);
  const noCode128 = (await page.locator('svg[aria-label="Code 128 CE-CHR-000377"]').count()) === 0;
  check("LBL-2", "Legacy 50x25 QR-only format preserved via switcher", noCode128);

  // Unit detail page visual + dual label
  await page.goto(`${BASE}/fr/units/CE-CHR-000377`, { waitUntil: "load" });
  const unitIllust = (await page.locator(':text("Aperçu illustratif")').count()) > 0;
  const unitBar = (await page.locator('svg[aria-label="Code 128 CE-CHR-000377"]').count()) === 1;
  check("UNI-1", "Unit detail displays labelled illustrative preview + dual Code 128 label", unitIllust && unitBar);

  // Arabic RTL overflow check on catalog
  await page.goto(`${BASE}/ar/catalog`, { waitUntil: "load" });
  const arOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("RTL-1", "Arabic RTL /ar/catalog has 0 horizontal overflow at 1440", arOverflow === 0, `${arOverflow}px`);
  check("ERR-1", "No page errors across manager routes", errors.length === 0, errors.join(" | "));
  await context.close();
}

/* 2. Settings Scanner & Hardware diagnostics + AZERTY HID simulation */
{
  const { context, page, errors } = await session("admin", { width: 1440, height: 900 });
  await page.goto(`${BASE}/fr/settings`, { waitUntil: "load" });
  await page.waitForSelector('button:has-text("Activer l’écoute HID")');
  const sampleBars = await page.locator('svg[aria-label="CE-CHR-000412"], svg[aria-label="LOC-A-R03-L2-S4"]').count();
  check("SCN-1", "Settings renders Code 128 hardware test strip", sampleBars === 2, `samples=${sampleBars}`);

  // Simulate AZERTY-garbled HID input from YHD-1100LB. The HTML shows before React listens to it, so
  // text typed at once is not seen: type it again until the bench answers.
  const ready = Date.now();
  do {
    await page.fill('input[placeholder*="CE-CHR-000412"]', "");
    await page.fill('input[placeholder*="CE-CHR-000412"]', "CE)CHR)ààà'&é");
    await page.click('button:has-text("Tester")');
    await page.waitForTimeout(100);
  } while (Date.now() - ready < 5000 && !(await page.locator(':text("AZERTY corrigé")').count()));
  const resolved = (await page.locator(':text("CE-CHR-000412")').count()) > 0;
  const azertyPill = (await page.locator(':text("AZERTY corrigé")').count()) > 0;
  check("SCN-2", "Scanner test bench decodes AZERTY HID burst to CE-CHR-000412", resolved && azertyPill, `${Date.now() - ready} ms`);

  // Mobile 390px overflow checks on catalog & settings
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/fr/catalog`, { waitUntil: "load" });
  const mobCatOv = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("MOB-1", "/fr/catalog has 0 page-level overflow at 390px", mobCatOv === 0, `${mobCatOv}px`);

  await page.goto(`${BASE}/fr/settings`, { waitUntil: "load" });
  const mobSetOv = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("MOB-2", "/fr/settings has 0 page-level overflow at 390px", mobSetOv === 0, `${mobSetOv}px`);

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`${BASE}/fr/catalog`, { waitUntil: "load" });
  const narrowCatOv = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("MOB-3", "/fr/catalog has 0 page-level overflow at 320px", narrowCatOv === 0, `${narrowCatOv}px`);

  check("ERR-2", "No page errors across settings and mobile checks", errors.length === 0, errors.join(" | "));
  await context.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} V1.2 checks passed`);
process.exit(failed.length ? 1 : 0);
