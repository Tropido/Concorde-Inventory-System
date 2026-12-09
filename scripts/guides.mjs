// Builds one PDF guide per role and the overview video from the walkthrough's screenshots and
// recordings (run scripts/walkthrough.mjs first). Usage: node scripts/guides.mjs
// Browser: Microsoft Edge by default (PLAYWRIGHT_CHANNEL=chromium for Playwright's own). The video
// needs ffmpeg on PATH; without it only the PDFs are built.
import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "playwright";

const emails = Object.fromEntries([...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| ([^|]+) \| (\S+) \|/gm)].map((m) => [m[1], { name: m[2].trim(), email: m[3] }]));

/** A step: title, what to do, and screenshots (phone shots sit side by side). */
const s = (title, text, ...shots) => ({ title, text, shots });

const WORKER_STEPS = [
  s("Se connecter et lire l’accueil", "Ouvrez l’application sur le téléphone et connectez-vous. L’accueil montre les tâches du jour : préparer, retours, inspecter, ranger, découpe. Le grand bouton <b>Scanner</b> est toujours en bas. La langue se change en haut (Français / العربية).", "w-home"),
  s("Préparer un événement", "Touchez <b>Préparer</b>, puis l’événement. Les lignes sont dans l’ordre du parcours, avec l’emplacement où prendre chaque article. Touchez <b>Scanner pour préparer</b> et scannez chaque unité : caméra, pistolet Bluetooth, ou <b>Saisir le code</b>. L’écran clignote en vert avec un bip aigu (et une vibration courte sur Android) à chaque scan. Sur iPhone, le premier toucher de l’écran active le son ; le flash vert marche toujours.", "w-pick", "w-scan-ok"),
  s("Quand un scan est refusé", "Flash rouge, deux bips graves et un message rouge : l’unité ne part pas. Les raisons : note provisoire ou trop basse (D, E, F), article qui n’est pas sur l’événement, ligne déjà complète, unité déjà sortie. Reposez-la et prenez-en une autre au même emplacement.", "w-scan-refused"),
  s("Charger le camion", "Quand la liste est complète, touchez <b>Charger le camion</b> et scannez chaque unité au moment où elle monte. L’application retient la note de chaque unité à la sortie : c’est la référence pour les dommages au retour.", "w-pick-done"),
  s("Enregistrer les retours", "Au retour, touchez <b>Retours</b> et scannez tout ce qui revient. Vous n’avez pas à choisir l’événement : l’unité le sait. Ce qui n’est pas scanné apparaît comme manquant dans le rapport du manager.", "w-return"),
  s("Inspecter chaque unité", "Touchez <b>Inspecter</b> : l’application présente les unités une par une. Rien n’a changé ? Un seul geste : <b>Comme avant</b>. Sinon choisissez la note (A à F), les dommages, et prenez une photo : elle est obligatoire dès que la note baisse ou qu’un dommage est coché. Une note baissée reste <b>provisoire</b> jusqu’à la revue du chef d’équipe.", "w-inspect", "w-inspect-damage", "w-inspect-saved"),
  s("Ranger", "Touchez <b>Scanner</b>, scannez l’unité : l’écran vert propose un emplacement. Allez-y, touchez <b>Scanner l’emplacement</b> et scannez l’étiquette du rayon. Si l’emplacement est plein, l’application le dit : choisissez-en un autre.", "w-putaway", "w-putaway-done"),
];
const CUT_STEP = s("Découper une pièce abîmée", "Verre, miroir ou bois cassé : après validation de la note, ouvrez <b>Découpe</b> et scannez la pièce. <b>Pièce</b> : photo facultative, redressée en plaçant ses 4 coins. <b>Dommage</b> : tracez la fissure ou touchez le coin cassé, le bord ébréché, le trou ; une marge de sécurité l’entoure. <b>Découpes</b> : touchez la pièce là où passe la lame (une ligne verticale et une horizontale partent du point), ou <b>Plan automatique</b>. <b>Pièces</b> : chaque rectangle devient une pièce du catalogue, une chute ou un déchet ; ce qui touche le dommage part au déchet. Chaque nouvelle pièce reçoit son code et garde le lien vers la pièce d’origine. Imprimez les étiquettes, puis rangez.", "l-cut-damage", "l-cut", "l-cut-done");

const GUIDES = {
  worker: {
    role: "Ouvrier",
    device: "Téléphone (iPhone ou Android), pistolet Bluetooth en option",
    brief: ["Préparer les événements en scannant chaque unité", "Charger le camion et enregistrer les retours", "Inspecter : note, dommages, photo", "Ranger chaque unité à son emplacement", "Découper les pièces de matière abîmées"],
    steps: [...WORKER_STEPS, CUT_STEP],
    refused: ["Modifier une note déjà validée ou valider une inspection (chef d’équipe)", "Réformer une unité (chef d’équipe ou manager)", "Créer ou modifier un événement (manager)", "Corriger un mouvement : rien ne s’efface, on enregistre le mouvement suivant"],
    keep: ["Scanner d’abord : presque tout commence par un scan.", "Le son suffit : aigu = accepté, deux graves = refusé.", "Pas de réseau ? Un bandeau l’indique. Attendez le retour du réseau avant de scanner : la mise en attente hors ligne n’est pas encore en service."],
  },
  team_lead: {
    role: "Chef d’équipe",
    device: "Téléphone pour le terrain, ordinateur pour la revue du soir",
    brief: ["Tout ce que fait un ouvrier (voir le guide Ouvrier)", "Chaque soir : valider, ajuster ou rejeter les notes provisoires", "Lancer la découpe des pièces de matière abîmées", "Vos propres inspections sont validées d’office, mais restent tracées"],
    steps: [
      s("Ouvrir la file de revue", "Sur ordinateur : <b>Inspections</b> dans le menu. La file liste les notes baissées, la plus forte baisse en premier, avec les dommages, les photos, le coût estimé et l’inspecteur. Cliquez une ligne pour voir les photos et la note de l’inspecteur.", "l-review"),
      s("Décider", "<b>Valider</b> : la note de l’ouvrier devient définitive. <b>Ajuster</b> : vous choisissez une autre note. <b>Rejeter</b> : l’unité retrouve sa note d’avant. Tant qu’une note est provisoire, l’unité ne peut ni être rangée en rayon ni partir sur un événement.", "l-review-done"),
      CUT_STEP,
      ...WORKER_STEPS.slice(1, 7).map((x) => ({ ...x, shots: [] })),
    ],
    refused: ["Créer un événement, modifier ses lignes, décider de la caution (manager)", "Gérer les comptes (admin)"],
    keep: ["La revue du soir débloque le stock : une file vide veut dire que tout est louable ou orienté vers l’atelier.", "Une pièce de matière en D, E ou F propose la découpe directement depuis la file."],
  },
  manager: {
    role: "Manager",
    device: "Ordinateur",
    brief: ["Créer les événements et leurs lignes de réservation", "Vérifier la disponibilité aux dates", "Suivre la préparation, les sorties et les retours", "Clôturer : dommages, manquants, caution", "Réceptionner du stock et imprimer les étiquettes"],
    steps: [
      s("Tableau de bord", "Stock total, unités sur événements, unités en inspection, dommages facturés ce mois, occupation. En dessous : les événements en cours avec leur avancement, les inspections à valider, les rouleaux sous leur seuil, l’occupation par zone.", "m-dashboard"),
      s("Créer un événement", "<b>Événements</b> → remplissez le nom, le client et son type, le lieu, les trois dates (sortie ≤ événement ≤ retour) et la caution. Le type de client fixe les notes louables : Professionnel A–B, Particulier et Particulier+ A–C.", "m-event-new"),
      s("Ajouter les lignes", "Sur la page de l’événement, ajoutez chaque article et sa quantité. <b>Disponible</b> = stock louable moins ce que les autres événements réservent aux mêmes dates, jours tampon compris. Une ligne en manque s’affiche en rouge. Les lignes se modifient tant que rien n’est sorti.", "m-event"),
      s("Plan et racks", "Le plan montre chaque rack, coloré selon son occupation ; cliquez-en un pour l’ouvrir. Dans la vue rack, cliquez un emplacement pour voir ses unités, ou glissez une carte « En attente de rangement » dessus pour ranger sans téléphone.", "m-map", "m-racks"),
      s("Catalogue et étiquettes", "Le catalogue donne le stock, le louable et le sorti par article. <b>Réceptionner</b> crée les unités avec leurs codes en Réception ; <b>Imprimer les étiquettes</b> ouvre une planche 50 × 25 mm avec QR code.", "m-catalog", "m-labels"),
      s("Matières et fiche unité", "Matières : cherchez une pièce en stock par matière, épaisseur et taille minimale, la plus petite d’abord, avant de couper du neuf. La fiche d’une unité (recherche par code en haut) montre tout son historique, son arbre de famille et son étiquette.", "m-materials", "m-unit"),
      s("Rapport d’événement", "Dès que les retours commencent, ouvrez <b>Rapport d’événement</b>. Chaque dommage compare la note au retour à la note à la sortie, avec un coût estimé. Les unités non revenues sont listées en manquantes.", "m-report"),
      s("Clôturer", "Pour chaque ligne, gardez le montant, modifiez-le, ou <b>Renoncer</b>. La caution à rembourser se recalcule. <b>Valider et clôturer</b> fige la décision. Attendez la revue du chef d’équipe si des notes sont encore provisoires : elles peuvent changer les montants.", "m-report-closed"),
    ],
    refused: ["Créer des comptes ou changer des rôles (admin)", "Valider seul les inspections depuis le téléphone d’un ouvrier : la revue se fait dans Inspections"],
    keep: ["Rien ne se supprime : un événement, une unité, un mouvement gardent toujours leur trace.", "Kits, réparations et exceptions sont marqués « Bientôt » dans le menu."],
  },
  admin: {
    role: "Admin",
    device: "Ordinateur",
    brief: ["Tout ce que fait un manager (voir le guide Manager)", "Créer les comptes de l’équipe", "Attribuer et changer les rôles", "Désactiver un compte"],
    steps: [
      s("Créer un compte", "<b>Paramètres</b> → en bas de la liste : nom, e-mail, mot de passe (10 caractères au moins), rôle et langue. Le compte est utilisable tout de suite ; transmettez le mot de passe à la personne.", "a-users"),
      s("Changer un rôle, désactiver", "Le menu de la colonne Rôle change le rôle sur-le-champ. <b>Désactiver</b> coupe l’accès dès la requête suivante, sans rien effacer : l’historique de la personne reste lisible. Vous ne pouvez pas vous retirer vous-même le rôle admin.", "a-users-done"),
    ],
    table: [
      ["", "Admin", "Manager", "Chef d’équipe", "Ouvrier", "Lecture"],
      ["Consulter stock, plan, événements", "✓", "✓", "✓", "✓", "✓"],
      ["Scanner, ranger, préparer, inspecter, découper", "✓", "✓", "✓", "✓", "—"],
      ["Valider les inspections", "✓", "✓", "✓", "—", "—"],
      ["Événements, lignes, caution, catalogue", "✓", "✓", "—", "—", "—"],
      ["Comptes et rôles", "✓", "—", "—", "—", "—"],
    ],
    refused: ["Supprimer un mouvement ou une inspection : la base l’interdit à tout le monde"],
    keep: ["Les droits sont appliqués dans la base de données, pas seulement à l’écran.", "Donnez à chacun le rôle le plus bas qui lui suffit."],
  },
  viewer: {
    role: "Lecture seule",
    device: "Ordinateur",
    brief: ["Consulter le tableau de bord, le plan, les racks, le catalogue", "Lire les événements, leurs lignes et leurs rapports", "Voir les inspections en attente", "Aucune modification possible"],
    steps: [
      s("Tableau de bord", "Les mêmes chiffres que le manager : stock, sorties, inspections, occupation.", "v-dashboard"),
      s("Événements et rapports", "Ouvrez un événement pour voir ses lignes, son avancement et sa caution ; le rapport donne les dommages, les manquants et le montant déduit, utiles pour la facturation.", "v-event"),
      s("Inspections", "La file se lit, mais les boutons de décision n’apparaissent pas.", "v-review"),
    ],
    refused: ["Toute écriture : scanner, ranger, créer, valider. L’écran ne propose pas ces actions et la base les refuse."],
    keep: ["Pour un besoin d’écriture, demandez à un admin de changer votre rôle."],
  },
};

const css = `
@page { size: A4; margin: 14mm 13mm; }
* { box-sizing: border-box; }
body { font: 10.5pt/1.5 Inter, "Segoe UI", system-ui, sans-serif; color: #15201b; margin: 0; }
header { background: #1f5c45; color: #fff; border-radius: 14px; padding: 18px 22px; }
header small { opacity: .8; letter-spacing: .08em; text-transform: uppercase; font-weight: 600; font-size: 8.5pt; }
h1 { font-size: 24pt; margin: 2px 0 6px; line-height: 1.15; }
header p { margin: 0; opacity: .92; }
h2 { font-size: 13pt; margin: 20px 0 8px; }
.brief { background: #e6f0ea; border-radius: 12px; padding: 12px 18px; margin-top: 14px; }
.brief ul, .box ul { margin: 4px 0 0; padding-left: 18px; }
.step { break-inside: avoid; margin-top: 16px; }
.step h3 { font-size: 11.5pt; margin: 0 0 3px; display: flex; gap: 8px; align-items: center; }
.n { background: #1f5c45; color: #fff; border-radius: 99px; min-width: 22px; height: 22px; display: inline-grid; place-items: center; font-size: 9.5pt; }
.step p { margin: 0 0 8px; color: #33413a; }
.shots { display: flex; gap: 10px; }
.shots img { border: 1px solid #e3e6e1; border-radius: 8px; max-width: 100%; }
.shots img.wide { width: 100%; }
.shots img.phone { height: 82mm; }
.shots.two img.wide { width: calc(50% - 5px); }
.box { break-inside: avoid; border: 1px solid #e3e6e1; border-radius: 12px; padding: 12px 18px; margin-top: 16px; }
.box.no { background: #fbe1de55; border-color: #d63b2f44; }
.box b.t { display: block; font-size: 10.5pt; }
table { border-collapse: collapse; width: 100%; margin-top: 8px; font-size: 9.5pt; break-inside: avoid; }
td, th { border: 1px solid #e3e6e1; padding: 5px 8px; text-align: center; }
td:first-child, th:first-child { text-align: left; }
th { background: #f4f5f2; }
footer { margin-top: 18px; color: #6b7770; font-size: 8.5pt; }
`;

function html(key, g) {
  const who = emails[key];
  const steps = g.steps
    .map((x, i) => {
      const phone = x.shots.some((n) => n.startsWith("w-") || n.startsWith("l-cut"));
      const imgs = x.shots.map((n) => `<img class="${phone ? "phone" : "wide"}" src="shots/${n}.png" alt="">`).join("");
      return `<div class="step"><h3><span class="n">${i + 1}</span>${x.title}</h3><p>${x.text}</p>${imgs ? `<div class="shots${x.shots.length > 1 ? " two" : ""}">${imgs}</div>` : ""}</div>`;
    })
    .join("");
  const table = g.table ? `<h2>Qui peut faire quoi</h2><table>${g.table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join("")}</tr>`).join("")}</table>` : "";
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><style>${css}</style><body>
<header><small>Concorde Stock · guide</small><h1>${g.role}</h1><p>${g.device}${who ? ` · compte de démonstration : ${who.name}, ${who.email}` : ""}</p></header>
<div class="brief"><b>Votre rôle en bref</b><ul>${g.brief.map((b) => `<li>${b}</li>`).join("")}</ul></div>
<h2>Pas à pas</h2>${steps}${table}
<div class="box no"><b class="t">Ce que votre rôle ne fait pas</b><ul>${g.refused.map((b) => `<li>${b}</li>`).join("")}</ul></div>
<div class="box"><b class="t">À retenir</b><ul>${g.keep.map((b) => `<li>${b}</li>`).join("")}</ul></div>
<footer>Les mots de passe des comptes de démonstration sont dans guides/accounts.local.md, hors du dépôt. Écrans capturés sur l’application réelle.</footer>
</body></html>`;
}

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const page = await browser.newPage({ viewport: { width: 794, height: 1123 } }); // A4 at 96 dpi
for (const [key, g] of Object.entries(GUIDES)) {
  const file = resolve(`guides/.${key}.html`);
  writeFileSync(file, html(key, g));
  await page.goto(pathToFileURL(file).href, { waitUntil: "networkidle" });
  await page.pdf({ path: `guides/guide-${key.replace("_", "-")}.pdf`, format: "A4", printBackground: true });
  if (process.env.PREVIEW) await page.screenshot({ path: `guides/video-raw/preview-${key}.png`, fullPage: true }); // to eyeball the layout
  rmSync(file);
  console.log("pdf", key);
}
await browser.close();
if (process.env.PREVIEW) process.exit(0);
if (spawnSync("ffmpeg", ["-version"]).error) {
  console.log("ffmpeg not on PATH: video skipped (PDFs built)");
  process.exit(0);
}

/* ---------------------------------------------------------------- video */

const V = "guides/video-raw";
copyFileSync("C:/Windows/Fonts/seguisb.ttf", `${V}/font.ttf`); // drawtext cannot take a path with a drive colon
const ff = (...args) => {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { cwd: V, stdio: "inherit" });
  if (r.status) throw new Error("ffmpeg failed: " + args.join(" "));
};
const PARTS = [
  ["Concorde Stock\nUn événement de bout en bout, rôle par rôle", null],
  ["1 · Manager\nCréer l’événement, suivre le stock", "manager"],
  ["2 · Ouvrier\nPréparer, charger, retours, inspection, rangement", "worker"],
  ["3 · Chef d’équipe\nRevue du soir et découpe", "team-lead"],
  ["4 · Manager\nRapport et clôture", "manager-close"],
  ["5 · Admin\nComptes et rôles", "admin"],
  ["6 · Lecture seule\nTout consulter, ne rien modifier", "viewer"],
];
const list = [];
PARTS.forEach(([title, clip], i) => {
  writeFileSync(`${V}/t${i}.txt`, title);
  ff("-f", "lavfi", "-i", "color=c=0x1F5C45:s=1280x720:d=2.6:r=25", "-vf", `drawtext=fontfile=font.ttf:textfile=t${i}.txt:fontcolor=white:fontsize=40:line_spacing=18:x=(w-text_w)/2:y=(h-text_h)/2`, "-c:v", "libx264", "-pix_fmt", "yuv420p", `card${i}.mp4`);
  list.push(`file card${i}.mp4`);
  if (clip) {
    ff("-i", `${clip}.webm`, "-vf", "fps=25,scale=w=1280:h=720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0xE4E7E2", "-an", "-c:v", "libx264", "-crf", "24", "-pix_fmt", "yuv420p", `clip${i}.mp4`);
    list.push(`file clip${i}.mp4`);
  }
});
writeFileSync(`${V}/list.txt`, list.join("\n"));
ff("-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "-movflags", "+faststart", "../concorde-stock-apercu.mp4");
console.log("video guides/concorde-stock-apercu.mp4");
