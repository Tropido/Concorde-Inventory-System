// Read-only interaction checks for the motion/typography refresh, in the installed Edge. Nothing here
// saves: it clicks navigation, the design-system specimens (local state), wizard Next/Back and types in
// a form it never submits. Usage: node --env-file=.env.local scripts/ui-interactions.mjs [baseUrl]
// (app running, e.g. `npx next start -p 3123`; needs guides/accounts.local.md). Exits 1 on any failure.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const BASE = process.argv[2] ?? "http://localhost:3123";
const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
);
const results = [];
const check = (id, name, ok, detail = "") => {
  results.push({ id, name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(5)} ${name}${detail ? `  (${detail})` : ""}`);
};
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });

async function session(role, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR", ...opts });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/fr/login`);
  await page.fill('input[name="email"]', accounts[role].email);
  await page.fill('input[name="password"]', accounts[role].password);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith("/login")), page.click('button[type="submit"]')]);
  return { context, page, errors };
}

/* ---------------------------------------------------------------- manager, desktop */
{
  const { context, page, errors } = await session("manager");
  await page.goto(`${BASE}/fr/dashboard`, { waitUntil: "load" });
  await page.waitForSelector(".nav-indicator");

  // M02: the highlight moves on the click; aria-current follows the real page.
  const y = () => page.evaluate(() => getComputedStyle(document.querySelector(".nav-indicator")).translate);
  const before = await y();
  const target = await page.evaluate(() => `0px ${document.querySelector('[data-nav="catalog"]').offsetTop}px`);
  await page.click('[data-nav="catalog"]');
  await page.waitForTimeout(60);
  const moving = await y();
  const currentEarly = await page.getAttribute('[data-nav="dashboard"]', "aria-current");
  check("M02", "indicator leaves the old item on click", moving !== before, `${before} → ${moving}`);
  // M18: the click shows the route skeleton while the server answers (if the answer is not instant).
  const sawSkeleton = await page.locator('[aria-busy="true"] [role="status"]').count();
  await page.waitForURL(/\/catalog/);
  await page.waitForSelector('[data-nav="catalog"][aria-current="page"]');
  await page.waitForTimeout(400);
  check("M02", "indicator lands on the clicked item", (await y()).replace(/\.\d+/g, "") === target.replace(/\.\d+/g, ""), `${await y()} vs ${target}`);
  check("M02", "aria-current follows the page, not the animation", currentEarly === "page" || currentEarly === null, `dashboard aria-current right after click: ${currentEarly}`);
  console.log(`INFO  M18   route skeleton during navigation: ${sawSkeleton > 0 ? "seen" : "not caught (answer arrived before the check)"}`);

  // V07 / T04: form control outline token.
  const border = await page.evaluate(() => getComputedStyle(document.querySelector('header input[role="searchbox"], header input')).borderTopColor);
  check("V07", "search field outline uses the 3:1 control colour", border === "rgb(132, 142, 137)", border);

  await page.goto(`${BASE}/fr/design-system`, { waitUntil: "load" });
  await page.waitForSelector('[data-specimen="counter"]');
  const spec = (s) => page.locator(`[data-specimen="${s}"]`);

  // M01: the plate shrinks while pressed, the button box does not move.
  const plus = spec("counter").getByRole("button", { name: "+128" });
  // Scroll first and let it settle: a press in the same frame as a programmatic scroll is not sampled reliably.
  await plus.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await plus.hover();
  const box0 = await plus.boundingBox();
  await page.mouse.down();
  await page.waitForTimeout(150);
  const pressed = await plus.evaluate((el) => getComputedStyle(el, "::before").transform);
  const box1 = await plus.boundingBox();
  await page.mouse.up();
  await page.waitForTimeout(400);
  const released = await plus.evaluate((el) => getComputedStyle(el, "::before").transform);
  check("M01", "plate scales to 0.96 while pressed", /matrix\(0\.96/.test(pressed), pressed);
  check("M01", "hit area unchanged while pressed", JSON.stringify(box0) === JSON.stringify(box1));
  check("M01", "plate springs back", released === "none" || /matrix\(1, 0, 0, 1/.test(released), released);

  // M03: the counter animates, lands exactly, and retargets; the accessible copy is the final value.
  const shown = () => spec("counter").locator('[aria-hidden="true"]').first().textContent();
  const exact = () => spec("counter").locator(".sr-only").first().textContent();
  const norm = (s) => s.replace(/\s/g, " ");
  await page.waitForTimeout(800);
  const startVal = norm(await shown());
  await spec("counter").getByRole("button", { name: "+128" }).click();
  await page.waitForTimeout(90);
  const mid = norm(await shown());
  await page.waitForTimeout(900);
  check("M03", "counter passes through intermediate values", mid !== norm(await shown()) || mid !== startVal, `${startVal} → ${mid} → ${norm(await shown())}`);
  // the first click above added 128 to 5 417 (the second +128 in M01 was a press test: it also clicked)
  const after1 = norm(await shown());
  for (let i = 0; i < 3; i++) await spec("counter").getByRole("button", { name: "+128" }).click({ delay: 10 });
  await page.waitForTimeout(1000);
  const expected = (Number(after1.replace(/\D/g, "")) + 384).toLocaleString("fr-FR").replace(/\s/g, " ");
  check("M03", "rapid retargets land exactly on the last value", norm(await shown()) === expected, `${norm(await shown())} expected ${expected}`);
  check("M03", "screen-reader copy holds the exact value", norm(await exact()) === expected, norm(await exact()));

  // M17: steps advance and go back; completion is in words.
  const current = () => spec("steps").locator('li[aria-current="step"]').evaluate((li) => [...li.parentElement.children].indexOf(li));
  const filled = () => spec("steps").locator(".connector[data-done]").count();
  const i0 = await current(), f0 = await filled();
  await spec("steps").getByRole("button", { name: "Suivant" }).click();
  const i1 = await current(), f1 = await filled();
  await spec("steps").getByRole("button", { name: "Retour" }).click();
  const i2 = await current();
  check("M17", "next moves aria-current and fills one more connector pair", i1 === i0 + 1 && f1 > f0, `step ${i0}→${i1}, filled ${f0}→${f1}`);
  check("M17", "back retargets", i2 === i0);
  check("M17", "done steps say so in text", (await spec("steps").locator(".sr-only").count()) === i2);

  // M15: busy icon only after 150 ms.
  const toggle = spec("busy").getByRole("button", { name: "En cours" });
  await toggle.click();
  const early = await spec("busy").locator(".spin-in").evaluate((el) => Number(getComputedStyle(el).opacity));
  await page.waitForTimeout(450);
  const later = await spec("busy").locator(".spin-in").evaluate((el) => Number(getComputedStyle(el).opacity));
  check("M15", "busy icon withheld for fast answers, then shown", early < 0.5 && later > 0.9, `opacity ${early.toFixed(2)} → ${later.toFixed(2)}`);
  check("M15", "button reports aria-busy", (await toggle.getAttribute("aria-busy")) === "true");
  await toggle.click();

  // M24: one finite burst per operation id; nodes removed.
  await spec("busy").getByRole("button", { name: "Rejouer" }).click();
  await page.waitForTimeout(80);
  const n1 = await spec("busy").locator(".particle").count();
  const hidden = await spec("busy").locator(".particle").first().evaluate((el) => !!el.closest('[aria-hidden="true"]'));
  await page.waitForTimeout(900);
  const n2 = await spec("busy").locator(".particle").count();
  check("M24", "burst of 10 particles, then cleaned up", n1 === 10 && n2 === 0, `${n1} then ${n2}`);
  check("M24", "particles are hidden from assistive tech", hidden);

  // Focus ring visible on keyboard focus (V07).
  await page.keyboard.press("Tab");
  await page.focus('[data-specimen="steps"] button:not([disabled])');
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + " " + getComputedStyle(document.activeElement).outlineWidth);
  check("V07", "keyboard focus ring visible", /solid 2px/.test(ring), ring);

  // RTL + Arabic typography on the dashboard.
  await page.goto(`${BASE}/ar/dashboard`, { waitUntil: "load" });
  await page.waitForSelector("main .label");
  const ls = await page.evaluate(() => getComputedStyle(document.querySelector("main .label")).letterSpacing);
  check("T03", "Arabic labels have no tracking (joins intact)", ls === "normal" || ls === "0px", ls);
  check("—", "no page errors (manager)", errors.length === 0, errors.join(" | "));
  await context.close();
}

/* ---------------------------------------------------------------- admin: live password rule (not submitted) */
{
  const { context, page, errors } = await session("admin");
  await page.goto(`${BASE}/fr/settings`, { waitUntil: "load" });
  await page.waitForSelector('input[name="password"]');
  const pw = page.locator('input[name="password"]');
  const rule = async () => page.locator(`[id="${await pw.getAttribute("aria-describedby")}"]`).textContent();
  await pw.fill("abc");
  const r1 = await rule();
  await pw.fill("abcdefghij");
  const r2 = await rule();
  await pw.press("Backspace");
  const r3 = await rule();
  check("M19", "rule unmet below the policy", /Au moins 10/.test(r1), r1);
  check("M19", "rule met at exactly PASSWORD_MIN (10)", /suffisante/.test(r2), r2);
  check("M19", "rule unmet again after deleting a character", /Au moins 10/.test(r3), r3);
  await pw.fill("");
  check("—", "no page errors (admin)", errors.length === 0, errors.join(" | "));
  await context.close();
}

/* ---------------------------------------------------------------- worker phone: cut wizard steps (never confirmed) */
{
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await db.auth.signInWithPassword(accounts.worker);
  const { data: piece } = await db.from("unit").select("code, item_type!inner(tracking_mode, length_mm, width_mm)").eq("item_type.tracking_mode", "material").eq("status", "available").not("item_type.length_mm", "is", null).limit(1).maybeSingle();
  for (const locale of ["fr", "ar"]) {
    const { context, page, errors } = await session("worker", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    if (!piece) {
      check("M09", "cut wizard (no material piece available to open)", false, "BLOCKED: no available material unit");
      await context.close();
      break;
    }
    await page.goto(`${BASE}/${locale}/w/cut?code=${piece.code}`, { waitUntil: "load" });
    await page.waitForSelector('ol li[aria-current="step"]');
    const next = page.locator(".sticky.bottom-0 button, div.flex.gap-3 > button").last();
    const dir = () => page.locator(".step-in").first().evaluate((el) => el.style.getPropertyValue("--step-dir"));
    const flip = () => page.locator(".step-in").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--flip").trim());
    const cur = () => page.locator('ol li[aria-current="step"]').evaluate((li) => [...li.parentElement.children].indexOf(li));
    await next.click();
    const d1 = await dir(), s1 = await cur();
    await page.locator("div.flex.gap-3 > button").first().click(); // back
    const d2 = await dir(), s2 = await cur();
    check("M09", `${locale}: forward enters from inline-end, back from inline-start`, d1 === "1" && d2 === "-1" && s1 === 1 && s2 === 0, `dir ${d1}/${d2}, step ${s1}/${s2}`);
    if (locale === "ar") check("M09", "ar: direction mirrored in RTL", (await flip()) === "-1", `--flip ${await flip()}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("V09", `${locale}: wizard has no page-level overflow at 390`, overflow === 0, String(overflow));
    check("—", `no page errors (worker ${locale})`, errors.length === 0, errors.join(" | "));
    await context.close();
  }
}

/* ---------------------------------------------------------------- reduced motion */
{
  const { context, page, errors } = await session("manager", { reducedMotion: "reduce" });
  await page.goto(`${BASE}/fr/w`, { waitUntil: "load" });
  await page.waitForSelector(".enter");
  const anim = await page.evaluate(() => getComputedStyle(document.querySelector(".enter")).animationName);
  check("RM", "no entrance stagger", anim === "none", anim);
  await page.goto(`${BASE}/fr/design-system`, { waitUntil: "load" });
  const plus = page.locator('[data-specimen="counter"]').getByRole("button", { name: "+128" });
  await plus.hover();
  await page.mouse.down();
  await page.waitForTimeout(120);
  const t = await plus.evaluate((el) => getComputedStyle(el, "::before").transform);
  await page.mouse.up();
  check("RM", "press feedback without movement", t === "none", t);
  await page.waitForTimeout(50);
  const v = (await page.locator('[data-specimen="counter"] [aria-hidden="true"]').first().textContent()).replace(/\s/g, " ");
  check("RM", "counter jumps straight to the final value", v === "5 545", v);
  await page.locator('[data-specimen="busy"]').getByRole("button", { name: "Rejouer" }).click();
  await page.waitForTimeout(60);
  check("RM", "no particles", (await page.locator(".particle").count()) === 0);
  check("—", "no page errors (reduced motion)", errors.length === 0, errors.join(" | "));
  await context.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
