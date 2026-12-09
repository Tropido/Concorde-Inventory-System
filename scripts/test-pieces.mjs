// Test pieces for the cut wizard: real-size glass, mirror and wood item types and damaged pieces,
// plus generated pictures of each piece (flat, and as a phone photo at an angle) and an index page
// with their QR labels. Show a picture on a screen (or print it), scan the QR from the cut wizard,
// photograph the picture, align its corners and mark the damage where you see it.
//
// Usage: node --env-file=.env.local scripts/test-pieces.mjs   (signs in as the admin demo account)
// Creates the pieces once (codes kept in guides/test-pieces/pieces.json); later runs only redraw.
// Units are never deleted: run it on a test database only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import QRCode from "qrcode";

const OUT = "guides/test-pieces";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
mkdirSync(OUT, { recursive: true });

/* ---------------------------------------------------------------- catalogue and pieces */

const TYPES = [
  { cat: "WOD", name_fr: "Panneau contreplaqué 244×122", name_ar: "لوح خشب رقائقي 244×122", l: 2440, w: 1220, t: 18, value: 180 },
  { cat: "WOD", name_fr: "Plaque bois chêne 120×60", name_ar: "لوح خشب بلوط 120×60", l: 1200, w: 600, t: 18, value: 140 },
  { cat: "WOD", name_fr: "Plaque bois chêne 40×30", name_ar: "لوح خشب بلوط 40×30", l: 400, w: 300, t: 18, value: 30 },
  { cat: "GLS", name_fr: "Verre clair 5 mm 160×100", name_ar: "زجاج شفاف 5 مم 160×100", l: 1600, w: 1000, t: 5, value: 220 },
  { cat: "GLS", name_fr: "Verre clair 5 mm 80×50", name_ar: "زجاج شفاف 5 مم 80×50", l: 800, w: 500, t: 5, value: 60 },
  { cat: "GLS", name_fr: "Verre clair 5 mm 50×40", name_ar: "زجاج شفاف 5 مم 50×40", l: 500, w: 400, t: 5, value: 35 },
];

// Damage in mm, as drawn on the pictures (x along the length, y along the width, from the top-left).
const PIECES = [
  {
    key: "miroir-fissure", type: "Miroir brut 240×160", material: "mirror", grade: "E", l: 2400, w: 1600, t: 5,
    story: "Miroir brut fissuré en diagonale, du bord gauche au bord bas.",
    damage: [{ kind: "crack", points: [[0, 430], [260, 560], [520, 640], [760, 820], [1010, 950], [1180, 1180], [1390, 1600]], branches: [[[520, 640], [610, 520], [700, 470]], [[1010, 950], [1150, 900]]] }],
  },
  {
    key: "miroir-coin", type: "Miroir biseauté 120×80", material: "mirror", bevel: true, grade: "E", l: 1200, w: 800, t: 5,
    story: "Miroir biseauté, coin haut droit cassé (environ 18 cm).",
    damage: [{ kind: "corner", corner: "tr", size: 180 }],
  },
  {
    key: "contreplaque-neuf", type: "Panneau contreplaqué 244×122", material: "plywood", grade: "A", l: 2440, w: 1220, t: 18,
    story: "Panneau neuf, sans dommage : à découper pour un événement (plaques 60×40 ou 120×60).",
    damage: [],
  },
  {
    key: "contreplaque-abime", type: "Panneau contreplaqué 244×122", material: "plywood", grade: "D", l: 2440, w: 1220, t: 18,
    story: "Panneau ébréché sur le bord bas (vers 1,70 m) et percé d’un trou près du coin haut gauche.",
    damage: [{ kind: "edge", edge: "bottom", at: 1700, len: 160, depth: 55 }, { kind: "hole", c: [520, 330], r: 35 }],
  },
  {
    key: "verre-fissure", type: "Verre clair 5 mm 160×100", material: "glass", grade: "E", l: 1600, w: 1000, t: 5,
    story: "Verre fissuré depuis le bord haut (vers 1,10 m), la fissure s’arrête au milieu.",
    damage: [{ kind: "crack", points: [[1100, 0], [1140, 150], [1120, 310], [1190, 460], [1240, 640]], branches: [[[1120, 310], [1020, 380]]] }],
  },
  {
    key: "chene-coin", type: "Plaque bois chêne 120×60", material: "oak", grade: "E", l: 1200, w: 600, t: 18,
    story: "Plaque de chêne, coin bas gauche éclaté (environ 12 cm).",
    damage: [{ kind: "corner", corner: "bl", size: 120 }],
  },
  {
    key: "essai-automatique", type: "Miroir biseauté 120×80", material: "mirror", bevel: true, grade: "E", l: 1200, w: 800, t: 5, auto: true,
    story: "Réservé au test automatique (déjà découpé pendant la vérification).",
    damage: [{ kind: "corner", corner: "tl", size: 150 }],
  },
];

async function createPieces(made, save) {
  const accounts = Object.fromEntries(
    [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
  );
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error: authError } = await db.auth.signInWithPassword(accounts.admin);
  if (authError) throw authError;
  const must = ({ data, error }) => {
    if (error) throw error;
    return data;
  };

  const cats = Object.fromEntries(must(await db.from("item_category").select("id, code_prefix")).map((c) => [c.code_prefix, c.id]));
  const existing = Object.fromEntries(must(await db.from("item_type").select("id, name_fr")).map((x) => [x.name_fr, x.id]));
  for (const x of TYPES) {
    if (existing[x.name_fr]) continue;
    const row = must(
      await db
        .from("item_type")
        .insert({ category_id: cats[x.cat], name_fr: x.name_fr, name_ar: x.name_ar, tracking_mode: "material", length_mm: x.l, width_mm: x.w, thickness_mm: x.t, uom: "pc", replacement_value_tnd: x.value })
        .select("id")
        .single(),
    );
    existing[x.name_fr] = row.id;
    console.log("type", x.name_fr);
  }
  const places = Object.fromEntries(must(await db.from("location").select("id, code").in("code", ["LOC-WORKSHOP", "LOC-RECEPTION"])).map((l) => [l.code, l.id]));
  for (const p of PIECES) {
    if (made[p.key]) continue;
    const row = must(
      await db
        .from("unit")
        .insert({ item_type_id: existing[p.type], length_mm: p.l, width_mm: p.w, thickness_mm: p.t, grade: p.grade, location_id: places[p.grade === "A" ? "LOC-RECEPTION" : "LOC-WORKSHOP"] })
        .select("code")
        .single(),
    );
    made[p.key] = row.code;
    save(made); // at once: units cannot be deleted, so a rerun after a failure must not create them twice
    console.log("piece", row.code, p.type);
  }
  return made;
}

/* ---------------------------------------------------------------- pictures */

const S = 1400; // long side of the flat picture, px

function jag(points, amp, seed) {
  // Adds small random kinks between points so a crack looks like a crack.
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5) * 2;
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      out.push([a[0] + (b[0] - a[0]) * t + rnd() * amp, a[1] + (b[1] - a[1]) * t + rnd() * amp]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function svgFor(p) {
  const k = S / Math.max(p.l, p.w);
  const W = Math.round(p.l * k);
  const H = Math.round(p.w * k);
  const sc = (pts) => pts.map(([x, y]) => `${(x * k).toFixed(1)},${(y * k).toFixed(1)}`).join(" ");
  const fill = {
    mirror: `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9d2d6"/><stop offset=".45" stop-color="#eef3f5"/><stop offset=".55" stop-color="#dfe7ea"/><stop offset="1" stop-color="#aeb9be"/></linearGradient>`,
    glass: `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4ebe6" stop-opacity=".9"/><stop offset=".5" stop-color="#eaf6f3" stop-opacity=".85"/><stop offset="1" stop-color="#c3e0d9" stop-opacity=".9"/></linearGradient>`,
    plywood: `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.0025 0.09" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0.84  0 0 0 0 0.69  0 0 0 0 0.49  0 0 0 0.55 0"/></filter>`,
    oak: `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.003 0.07" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.36  0 0 0 0 0.18  0 0 0 0.6 0"/></filter>`,
  }[p.material];
  const base = {
    mirror: `<rect width="${W}" height="${H}" fill="url(#g)"/><polygon points="${W * 0.15},0 ${W * 0.32},0 ${W * 0.12},${H} ${-W * 0.05},${H}" fill="#fff" opacity=".35"/><polygon points="${W * 0.55},0 ${W * 0.6},0 ${W * 0.4},${H} ${W * 0.35},${H}" fill="#fff" opacity=".25"/>${p.bevel ? `<rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="14"/>` : ""}`,
    glass: `<rect width="${W}" height="${H}" fill="url(#g)"/><rect x="5" y="5" width="${W - 10}" height="${H - 10}" fill="none" stroke="#7fb7a9" stroke-width="10"/><polygon points="${W * 0.2},0 ${W * 0.27},0 ${W * 0.1},${H} ${W * 0.03},${H}" fill="#fff" opacity=".45"/>`,
    plywood: `<rect width="${W}" height="${H}" fill="#d9b98c"/><rect width="${W}" height="${H}" filter="url(#grain)"/><rect width="${W}" height="${H}" fill="none" stroke="#a67c48" stroke-width="6"/>`,
    oak: `<rect width="${W}" height="${H}" fill="#b98a56"/><rect width="${W}" height="${H}" filter="url(#grain)"/><rect width="${W}" height="${H}" fill="none" stroke="#7a5430" stroke-width="6"/>`,
  }[p.material];
  const dark = p.material === "mirror" || p.material === "glass" ? "#3c4a4f" : "#3b2410";
  const hole = "#2b2b2b";
  let cut = ""; // pieces missing from the sheet (broken corner, chip) show the floor through
  let marks = "";
  p.damage.forEach((d, i) => {
    if (d.kind === "crack") {
      marks += `<polyline points="${sc(jag(d.points, 14, 7 + i))}" fill="none" stroke="${dark}" stroke-width="3.5" stroke-linejoin="round"/><polyline points="${sc(jag(d.points, 14, 7 + i))}" fill="none" stroke="#fff" stroke-width="1.2" stroke-opacity=".8" transform="translate(2,1)"/>`;
      for (const b of d.branches ?? []) marks += `<polyline points="${sc(jag(b, 8, 3 + i))}" fill="none" stroke="${dark}" stroke-width="2.2"/>`;
    } else if (d.kind === "corner") {
      const X = d.corner.endsWith("l") ? 0 : p.l;
      const Y = d.corner.startsWith("t") ? 0 : p.w;
      const sx = X === 0 ? d.size : -d.size;
      const sy = Y === 0 ? d.size : -d.size;
      const edge = jag([[X + sx, Y], [X + sx * 0.55, Y + sy * 0.35], [X + sx * 0.3, Y + sy * 0.7], [X, Y + sy]], 10, 11);
      cut += `<polygon points="${sc([[X, Y], ...edge])}"/>`;
      marks += `<polyline points="${sc(edge)}" fill="none" stroke="${dark}" stroke-width="3"/>`;
    } else if (d.kind === "edge") {
      const y = d.edge === "bottom" ? p.w : 0;
      const dir = d.edge === "bottom" ? -1 : 1;
      const pts = jag([[d.at - d.len / 2, y], [d.at - d.len / 4, y + dir * d.depth], [d.at + d.len / 5, y + dir * d.depth * 0.8], [d.at + d.len / 2, y]], 8, 5);
      cut += `<polygon points="${sc(pts)}"/>`;
      marks += `<polyline points="${sc(pts)}" fill="none" stroke="${dark}" stroke-width="3"/>`;
    } else if (d.kind === "hole") {
      marks += `<circle cx="${d.c[0] * k}" cy="${d.c[1] * k}" r="${d.r * k * 1.9}" fill="#5b3a1a" opacity=".25"/><circle cx="${d.c[0] * k}" cy="${d.c[1] * k}" r="${d.r * k}" fill="${hole}"/>`;
    }
  });
  return {
    W,
    H,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${fill}<mask id="m"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${cut}</g></mask></defs><g mask="url(#m)">${base}${marks}</g></svg>`,
  };
}

async function render(made) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
  const page = await browser.newPage();
  for (const p of PIECES.filter((x) => !x.auto)) {
    const { W, H, svg } = svgFor(p);
    // Flat: exactly the piece, edge to edge, on white.
    await page.setViewportSize({ width: W, height: H });
    await page.setContent(`<body style="margin:0;background:#fff">${svg}</body>`);
    await page.screenshot({ path: `${OUT}/${p.key}-plat.jpg`, type: "jpeg", quality: 82 });
    // Photo: on a concrete floor, seen at an angle, as a worker would take it.
    await page.setViewportSize({ width: 1600, height: 1200 });
    await page.setContent(`<body style="margin:0;width:1600px;height:1200px;overflow:hidden;background:#8d8f8a;perspective:1500px">
      <svg width="1600" height="1200" style="position:absolute;inset:0"><filter id="c"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="2"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .51  0 0 0 0 .49  0 0 0 .5 0"/></filter><rect width="1600" height="1200" filter="url(#c)"/><line x1="0" y1="980" x2="1600" y2="1010" stroke="#6f716c" stroke-width="4"/></svg>
      <div style="position:absolute;left:50%;top:50%;width:${W}px;height:${H}px;margin:${-H / 2}px 0 0 ${-W / 2}px;transform:scale(${Math.min(1000 / W, 820 / H)}) rotateX(26deg) rotateZ(-5deg) translateY(-20px);transform-origin:center;filter:drop-shadow(0 30px 25px rgba(0,0,0,.35))">${svg}</div></body>`);
    await page.screenshot({ path: `${OUT}/${p.key}-photo.jpg`, type: "jpeg", quality: 80 });
    console.log("pictures", p.key);
  }
  await browser.close();

  const cards = [];
  for (const p of PIECES.filter((x) => !x.auto)) {
    const code = made[p.key];
    const qr = await QRCode.toString(`${APP_URL}/i/${code}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    cards.push(`<section><header><div class="qr">${qr}</div><div><div class="code">${code}</div><h2>${p.type}</h2><p>${p.l} × ${p.w} × ${p.t} mm · note ${p.grade}</p><p>${p.story}</p></div></header>
      <div class="pics"><figure><img src="${p.key}-photo.jpg" alt=""><figcaption>Photo à prendre avec l’iPhone (placer les 4 coins)</figcaption></figure><figure><img src="${p.key}-plat.jpg" alt=""><figcaption>Vue à plat, à l’échelle</figcaption></figure></div></section>`);
  }
  writeFileSync(
    `${OUT}/index.html`,
    `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Pièces de test · découpe</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:24px;background:#f4f5f2;color:#15201b}h1{margin:0 0 4px}section{background:#fff;border:1px solid #e3e6e1;border-radius:14px;padding:16px;margin:16px 0}header{display:flex;gap:16px;align-items:center}.qr svg{width:150px;height:150px}.code{font:600 20px ui-monospace,monospace}h2{margin:2px 0;font-size:18px}p{margin:2px 0}.pics{display:grid;grid-template-columns:3fr 2fr;gap:12px;margin-top:12px}img{width:100%;border-radius:8px;border:1px solid #e3e6e1}figure{margin:0}figcaption{font-size:13px;color:#5b6862}</style>
<h1>Pièces de test · assistant de découpe</h1>
<p>Sur l’iPhone : Découpe › Scanner avec la caméra › visez le QR. Étape Pièce : photographiez l’image « Photo » à l’écran, placez les 4 coins et redressez. Étape Dommage : tracez ce que vous voyez. Codes créés dans la base de test; ces pièces ne peuvent pas être supprimées.</p>
${cards.join("\n")}</html>`,
  );
}

const file = `${OUT}/pieces.json`;
const made = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
if (PIECES.some((p) => !made[p.key])) await createPieces(made, (m) => writeFileSync(file, JSON.stringify(m, null, 2) + "\n"));
await render(made);
console.log("open", `${OUT}/index.html`);
