// Drives the running app through one whole event with each role, taking the screenshots and
// screen recordings used by the guides. Also the end-to-end check: any failed step exits 1.
// Usage: node --env-file=.env.local scripts/walkthrough.mjs [baseUrl]   (needs guides/accounts.local.md)
// Browser: the installed Microsoft Edge by default (no Playwright download). PLAYWRIGHT_CHANNEL=chromium
// uses Playwright's own Chromium instead, after `npx playwright install chromium`.
// VIDEO=1 also records the screen videos for the overview film (needs Playwright's ffmpeg:
// `npx playwright install ffmpeg`); without it only the screenshots are taken.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const BASE = process.argv[2] ?? "http://localhost:3123";
const OUT = "guides/shots";
const VID = "guides/video-raw";
const VIDEO = process.env.VIDEO === "1";
rmSync(OUT, { recursive: true, force: true });
if (VIDEO) rmSync(VID, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
);
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const failures = [];
const today = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// Demo accounts from earlier runs go first, so the admin step always creates a fresh one.
for (const u of (await db.from("app_user").select("id").eq("full_name", "Walid Ben Amor")).data ?? []) await db.auth.admin.deleteUser(u.id);

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** One signed-in browser per role; `steps` gets helpers that caption, pause and screenshot. */
async function as(role, viewport, name, steps) {
  const context = await browser.newContext({ viewport, locale: "fr-FR", recordVideo: VIDEO ? { dir: VID, size: viewport } : undefined, isMobile: viewport === PHONE, hasTouch: viewport === PHONE });
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(`${name}: page error ${e.message}`));
  let text = "";
  const paint = () =>
    page.evaluate((t) => {
      let el = document.getElementById("wt-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "wt-caption";
        el.style.cssText = "position:fixed;z-index:99999;left:50%;transform:translateX(-50%);bottom:14px;max-width:92%;padding:10px 18px;border-radius:12px;background:#15201b;color:#fff;font:600 15px/1.35 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);text-align:center;pointer-events:none";
        document.body.appendChild(el);
      }
      el.textContent = t;
      el.style.display = t ? "block" : "none";
    }, text).catch(() => {});
  const h = {
    page,
    go: async (path) => { await page.goto(BASE + path, { waitUntil: "networkidle" }); await paint(); },
    say: async (t, ms = 1800) => { text = t; await paint(); await page.waitForTimeout(ms); },
    shot: async (id) => { text = ""; await paint(); await page.screenshot({ path: `${OUT}/${id}.png` }); },
    step: async (label, fn) => { try { await fn(); } catch (e) { failures.push(`${name}: ${label} — ${String(e.message).split("\n")[0]}`); console.log("  FAIL", label); } },
    /** Types a code into the scanner's "type the code" field. */
    scan: async (code) => {
      if (!(await page.locator('input[aria-label="Saisir le code"]').count())) await page.getByRole("button", { name: "Saisir le code" }).click();
      await page.locator('input[aria-label="Saisir le code"]').fill(code);
      await page.keyboard.press("Enter");
    },
  };
  try {
    await h.go("/fr/login");
    if (name === "manager") await h.shot("login");
    await page.fill('input[name="email"]', accounts[role].email);
    await page.fill('input[name="password"]', accounts[role].password);
    await Promise.all([page.waitForURL((u) => !u.pathname.endsWith("/login")), page.click('button[type="submit"]')]);
    await page.waitForLoadState("networkidle");
    await steps(h);
  } catch (e) {
    failures.push(`${name}: ${String(e.message).split("\n")[0]}`);
  }
  const video = page.video();
  await context.close();
  if (video) renameSync(await video.path(), `${VID}/${name}.webm`);
  console.log("done", name);
}

// Units for the story: four good chairs and one mirror that will come back cracked.
const { data: chairType } = await db.from("item_type").select("id").eq("name_fr", "Chaise Napoléon dorée").single();
const { data: mirrorType } = await db.from("item_type").select("id").eq("name_fr", "Miroir biseauté 120×80").single();
const pickable = (type, n) => db.from("unit").select("code").eq("item_type_id", type).eq("status", "available").eq("grade_provisional", false).lte("grade", "B").order("code").limit(n);
const chairs = (await pickable(chairType.id, 4)).data.map((u) => u.code);
// A full-size mirror: offcuts of earlier cuts keep the same item type with a smaller size.
const mirror = (await pickable(mirrorType.id, 1).or("length_mm.is.null,length_mm.eq.1200")).data[0].code;
const units = [...chairs, mirror];
const badChair = chairs[3];
console.log("units", units.join(" "));
let eventCode = "";

/* ------------------------------------------------------------ 1. Manager: plan the event */
await as("manager", DESKTOP, "manager", async ({ page, go, say, shot, step }) => {
  await say("Manager · le tableau de bord résume le stock, les événements et les inspections");
  await shot("m-dashboard");
  await step("create event", async () => {
    await go("/fr/events");
    await say("Créer un événement : client, dates de sortie et de retour, caution");
    await page.fill('input[name="name"]', "Mariage Ben Salah");
    await page.fill('input[name="client"]', "Famille Ben Salah");
    await page.selectOption('select[name="clientType"]', "particulier_plus");
    await page.fill('input[name="phone"]', "+216 22 315 908");
    await page.fill('input[name="venue"]', "Domaine Les Oliviers");
    await page.fill('input[name="city"]', "Hammamet");
    await page.fill('input[name="out"]', today());
    await page.fill('input[name="date"]', today(1));
    await page.fill('input[name="return"]', today(2));
    await page.fill('input[name="deposit"]', "2000");
    await page.check('input[name="depositReceived"]');
    await shot("m-event-new");
    await Promise.all([page.waitForURL(/\/events\/EVT-/), page.getByRole("button", { name: "Créer", exact: true }).click()]);
    eventCode = page.url().split("/").pop();
  });
  await step("add lines", async () => {
    for (const [item, qty] of [["Chaise Napoléon dorée", 4], ["Miroir biseauté 120×80", 1]]) {
      const select = page.locator("form select").last();
      const value = await select.locator("option").evaluateAll((os, name) => os.find((o) => o.textContent.startsWith(name))?.value, item);
      await select.selectOption(value);
      await page.locator('form input[type="number"]').last().fill(String(qty));
      await page.getByRole("button", { name: "Ajouter", exact: true }).click();
      await page.getByRole("cell", { name: item }).first().waitFor();
      await page.waitForLoadState("networkidle");
    }
    await say("Chaque ligne affiche la disponibilité aux dates de l’événement");
    await shot("m-event");
  });
  await step("map and racks", async () => {
    await go("/fr/map");
    await say("Le plan : zones et racks colorés selon leur occupation");
    await shot("m-map");
    await go("/fr/racks");
    await say("La vue rack : cliquez un emplacement, glissez une carte pour ranger");
    await shot("m-racks");
  });
  await step("catalog receive", async () => {
    await go("/fr/catalog");
    await page.selectOption('select[name="type"]', { label: "Tabouret haut noir" });
    await page.fill('input[name="qty"]', "2");
    await page.getByRole("button", { name: "Réceptionner" }).click();
    await page.getByRole("link", { name: "Imprimer les étiquettes" }).waitFor();
    await say("Catalogue : réceptionner des unités crée leurs codes et leurs étiquettes");
    await shot("m-catalog");
    await page.getByRole("link", { name: "Imprimer les étiquettes" }).click();
    await page.waitForURL(/labels/);
    await page.waitForLoadState("networkidle");
    await shot("m-labels");
  });
  await step("materials and unit", async () => {
    await go("/fr/materials?l=500&w=400&qty=6");
    await say("Matières : chercher une pièce en stock avant de couper du neuf");
    await shot("m-materials");
    await go("/fr/units/CE-MIR-000198");
    await say("Fiche unité : historique complet, arbre de famille, étiquette QR");
    await shot("m-unit");
  });
});
if (!eventCode) throw new Error("no event was created: " + failures.join("; "));
writeFileSync(`${OUT}/photo.jpg`, await (await browser.newPage()).screenshot({ type: "jpeg", quality: 60, clip: { x: 0, y: 0, width: 640, height: 480 } }));

/* ------------------------------------------------------------ 2. Worker: pick, load, return, inspect, put away */
await as("worker", PHONE, "worker", async ({ page, go, say, shot, step, scan }) => {
  const scanned = (code) => page.locator('[role="status"] .code', { hasText: code }).waitFor();
  await go("/fr/w");
  await say("Ouvrier · l’accueil liste les tâches du jour, le bouton Scanner est toujours là");
  await shot("w-home");
  await step("pick", async () => {
    await go(`/fr/w/pick?event=${eventCode}`);
    await say("Liste de préparation : les lignes dans l’ordre du parcours");
    await shot("w-pick");
    await go(`/fr/w/scan?mode=pick&event=${eventCode}`);
    await say("Scanner chaque unité (caméra, pistolet ou code saisi)");
    await scan("CE-CHR-000377");
    await page.locator('[role="alert"]').waitFor();
    await say("Refus : cette unité attend sa revue et ne peut pas partir. Son et vibration le signalent", 2200);
    await shot("w-scan-refused");
    for (const code of units) {
      await scan(code);
      await scanned(code);
    }
    await shot("w-scan-ok");
    await go(`/fr/w/pick?event=${eventCode}`);
    await say("Tout est préparé : il reste à charger le camion");
    await shot("w-pick-done");
  });
  await step("dispatch", async () => {
    await go(`/fr/w/scan?mode=dispatch&event=${eventCode}`);
    await say("Chargement : chaque scan enregistre la note de l’unité à la sortie");
    for (const code of units) {
      await scan(code);
      await scanned(code);
    }
  });
  await step("return", async () => {
    await go("/fr/w/scan?mode=return");
    await say("Retour : scanner ce qui revient ; ce qui manque apparaît au rapport");
    for (const code of units) {
      await scan(code);
      await scanned(code);
    }
    await shot("w-return");
  });
  await step("inspect", async () => {
    for (let i = 0; i < units.length; i++) {
      await go("/fr/w/inspect");
      const code = (await page.locator(".code").first().textContent()).trim();
      if (code !== badChair && code !== mirror) {
        if (i === 0) await say("Inspection : un seul geste quand rien n’a changé");
        if (i === 0) await shot("w-inspect");
        await page.getByRole("button", { name: /Comme avant/ }).click();
      } else {
        await say("La note baisse : choisir la note, le dommage, et prendre une photo");
        await page.getByRole("radio", { name: code === mirror ? /^E/ : /^D/ }).click();
        await page.getByRole("button", { name: code === mirror ? "Fissuré" : "Bancal", exact: true }).click();
        await page.setInputFiles('input[type="file"]', `${OUT}/photo.jpg`);
        await page.getByText("Photo ajoutée").waitFor();
        if (code === mirror) await shot("w-inspect-damage");
        await page.getByRole("button", { name: "Enregistrer l’inspection" }).click();
      }
      await page.getByText("Inspection enregistrée").waitFor();
      if (code === mirror) await shot("w-inspect-saved");
    }
  });
  await step("put away", async () => {
    await go(`/fr/w/scan/ok?code=${chairs[0]}`);
    await say("Rangement : l’application propose l’emplacement");
    await shot("w-putaway");
    const slot = (await page.locator(".code").nth(2).textContent()).trim();
    await page.getByRole("link", { name: "Scanner l’emplacement" }).click();
    await page.waitForURL(/unit=/);
    await scan(slot);
    await page.waitForURL(/done=/);
    await say("Scanner l’étiquette de l’emplacement termine le rangement");
    await shot("w-putaway-done");
  });
});

/* ------------------------------------------------------------ 3. Team lead: evening review, then the rescue cut */
await as("team_lead", DESKTOP, "team-lead", async ({ page, go, say, shot, step }) => {
  await step("review", async () => {
    await go("/fr/inspections");
    await say("Chef d’équipe · revue du soir : chaque note baissée attend une décision");
    await shot("l-review");
    // The seeded mirror's inspection is only in the queue until a first run approves it.
    const seeded = (await page.locator("tr", { hasText: "CE-MIR-000198" }).count()) ? ["CE-MIR-000198"] : [];
    for (const code of [mirror, badChair, ...seeded]) {
      await page.locator("tr", { hasText: code }).getByRole("button", { name: "Valider" }).click();
      await page.locator("tr", { hasText: code }).waitFor({ state: "detached" });
    }
    await say("Valider, ajuster ou rejeter : la note devient définitive");
    await shot("l-review-done");
  });
  await step("cut", async () => {
    await page.setViewportSize(PHONE);
    await go(`/fr/w/cut?code=${mirror}`);
    await say("Le miroir cassé devient des pièces plus petites à relouer");
    await page.getByRole("button", { name: "Suivant" }).click();
    // Damage: the broken top-right corner, tapped on the plan (mm → screen).
    await page.getByRole("radio", { name: "Coin cassé" }).click();
    const plan = page.locator('svg[aria-label="Plan de découpe à l’échelle"]');
    const [x, y] = await plan.evaluate((s) => {
      const p = s.createSVGPoint();
      p.x = 1150;
      p.y = 50;
      const q = p.matrixTransform(s.getScreenCTM());
      return [q.x, q.y];
    });
    await page.mouse.click(x, y);
    await say("Marquer le coin cassé : la zone hachurée et sa marge ne serviront pas");
    await shot("l-cut-damage");
    await page.getByRole("button", { name: "Suivant" }).click();
    await page.getByRole("button", { name: "Plan automatique" }).click();
    await say("Le plan automatique contourne le dommage et reprend les tailles du catalogue");
    await shot("l-cut");
    await page.getByRole("button", { name: "Suivant" }).click();
    await page.getByRole("button", { name: /^Découper/ }).click();
    await page.getByText("Découpe enregistrée").waitFor();
    await say("Chaque nouvelle pièce garde un lien vers la pièce d’origine");
    await shot("l-cut-done");
    await page.setViewportSize(DESKTOP);
  });
});

/* ------------------------------------------------------------ 4. Manager: report and closing */
await as("manager", DESKTOP, "manager-close", async ({ page, go, say, shot, step }) => {
  await step("report", async () => {
    await go(`/fr/events/${eventCode}/report`);
    await say("Manager · le rapport compare la note au retour à la note à la sortie");
    await shot("m-report");
    await page.getByRole("button", { name: "Renoncer" }).first().click();
    await say("Facturer ou renoncer à chaque dommage : la caution se recalcule");
    await page.getByRole("button", { name: /Valider et clôturer/ }).click();
    await page.getByText("Clôturé").first().waitFor();
    await shot("m-report-closed");
  });
});

/* ------------------------------------------------------------ 5. Admin: accounts */
await as("admin", DESKTOP, "admin", async ({ page, go, say, shot, step }) => {
  await step("users", async () => {
    await go("/fr/settings");
    await say("Admin · les comptes de l’équipe : rôle, langue, activation");
    const email = `walid+${Date.now()}@concorde-stock.test`;
    await page.fill('form input[name="name"]', "Walid Ben Amor");
    await page.fill('form input[name="email"]', email);
    await page.fill('form input[name="password"]', "demo-" + Math.random().toString(36).slice(2, 12));
    await shot("a-users");
    await page.getByRole("button", { name: "Créer le compte" }).click();
    await page.getByText("Compte créé.").waitFor();
    await say("Un compte désactivé ne peut plus se connecter ; rien n’est supprimé");
    await page.locator("tr", { hasText: "Walid Ben Amor" }).first().getByRole("button", { name: "Désactiver" }).click();
    await page.getByText("Enregistré.").waitFor();
    await shot("a-users-done");
  });
});

/* ------------------------------------------------------------ 6. Viewer: read-only */
await as("viewer", DESKTOP, "viewer", async ({ page, go, say, shot, step }) => {
  await step("read only", async () => {
    await say("Lecture seule · tout se consulte, rien ne se modifie");
    await shot("v-dashboard");
    await go(`/fr/events/${eventCode}`);
    await shot("v-event");
    await go("/fr/inspections");
    await say("Les boutons de décision n’apparaissent pas ; la base refuse aussi toute écriture");
    await shot("v-review");
    if (await page.getByRole("button", { name: "Valider" }).count()) throw new Error("viewer sees review buttons");
    await go("/fr/catalog");
    if (await page.getByRole("button", { name: "Réceptionner" }).count()) throw new Error("viewer sees the receive form");
  });
});

await browser.close();
writeFileSync(`${OUT}/event.txt`, eventCode);
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join("\n- ")}` : "\nALL STEPS PASSED", "\nevent", eventCode);
process.exit(failures.length ? 1 : 0);
