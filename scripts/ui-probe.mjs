// Read-only UI probe: signs in as the demo manager, opens every screen (GET only, no button that
// writes is pressed), and records lab timings, layout shift, page-level overflow, console errors
// and screenshots at several widths. Used for the before/after comparison of the design refresh.
// Usage: node scripts/ui-probe.mjs <outDir> [baseUrl]   (app running, e.g. `npx next start -p 3123`;
// needs guides/accounts.local.md; uses the installed Edge like scripts/walkthrough.mjs)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const OUT = process.argv[2] ?? "probe";
const BASE = process.argv[3] ?? "http://localhost:3123";
const RUNS = Number(process.env.RUNS ?? 3);
mkdirSync(OUT, { recursive: true });
const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
);

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR", reducedMotion: process.env.REDUCED === "1" ? "reduce" : "no-preference" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`${page.url()} · ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} · console: ${m.text()}`));

await page.goto(`${BASE}/fr/login`);
await page.fill('input[name="email"]', accounts.manager.email);
await page.fill('input[name="password"]', accounts.manager.password);
await Promise.all([page.waitForURL((u) => !u.pathname.endsWith("/login")), page.click('button[type="submit"]')]);

// Dynamic routes: the first event and unit the manager can see.
await page.goto(`${BASE}/fr/events`);
await page.waitForSelector('main a[href*="/events/"]').catch(() => {});
const event = await page.locator('main a[href*="/events/"]').first().getAttribute("href").catch(() => null);
await page.goto(`${BASE}/fr/dashboard`);
await page.waitForSelector("main .code").catch(() => {});
const unit = await page.evaluate(() => [...document.querySelectorAll("main .code")].map((e) => e.textContent?.trim()).find((t) => t?.startsWith("CE-")) ?? null);

const DESK = ["/dashboard", "/map", "/racks", "/catalog", "/events", ...(event ? [event.replace(/^\/fr/, ""), event.replace(/^\/fr/, "") + "/report"] : []), "/materials", "/inspections", "/settings", "/design-system", ...(unit ? [`/units/${unit}`] : [])];
const PHONE = ["/w", "/w/pick", "/w/inspect", "/w/cut", "/w/scan"];

const metrics = async () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const nav = performance.getEntriesByType("navigation")[0];
        let lcp = 0, cls = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (lcp = Math.max(lcp, e.startTime)))).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (cls += e.value))).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve({
          ttfb: Math.round(nav.responseStart - nav.requestStart),
          dcl: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
          load: Math.round(nav.loadEventEnd - nav.startTime),
          lcp: Math.round(lcp),
          cls: Number(cls.toFixed(4)),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }), 300);
      }),
  );

const rows = [];
async function probe(path, widths, locale = "fr") {
  const url = `${BASE}/${locale}${path}`;
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    await page.setViewportSize({ width: widths[0], height: 900 });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: "load" });
    // Streamed pages first show their loading skeleton: "ready" is when the real content has replaced it.
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"] > [role="status"]'), null, { timeout: 30000 });
    const ready = Date.now() - t0;
    runs.push({ ...(await metrics()), ready });
  }
  const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(runs.length / 2)];
  const row = { route: `/${locale}${path}`, ready: med("ready"), ttfb: med("ttfb"), dcl: med("dcl"), load: med("load"), lcp: med("lcp"), cls: Math.max(...runs.map((r) => r.cls)), overflow: {} };
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await page.waitForTimeout(250);
    row.overflow[w] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const name = `${locale}${path.replaceAll("/", "_")}@${w}`;
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  }
  rows.push(row);
  console.log(row.route.padEnd(34), `ready ${row.ready}`.padEnd(11), `ttfb ${row.ttfb}`.padEnd(10), `load ${row.load}`.padEnd(11), `lcp ${row.lcp}`.padEnd(10), `cls ${row.cls}`.padEnd(11), "overflow", JSON.stringify(row.overflow));
}

for (const p of DESK) await probe(p, [1440, 1024, 390, 320]);
for (const p of PHONE) await probe(p, [390, 320]);
await probe("/dashboard", [1440, 390], "ar");
await probe("/w", [390], "ar");
await probe("/w/inspect", [390], "ar");

writeFileSync(`${OUT}/probe.json`, JSON.stringify({ base: BASE, runs: RUNS, rows, errors }, null, 2));
console.log(errors.length ? `\n${errors.length} console/page errors:\n${errors.join("\n")}` : "\nno console or page errors");
await browser.close();
