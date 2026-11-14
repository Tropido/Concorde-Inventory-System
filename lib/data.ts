// Sample content from the design (invented, consistent across screens).
// ponytail: static fixtures until the Supabase schema lands in Phase 1; pages read from here only.

export type Grade = "A" | "B" | "C" | "D" | "E" | "F";
export type Tone = "green" | "amber" | "red" | "blue" | "neutral";
export type Tag =
  | "burnt" | "scratched" | "chipped" | "cracked" | "shattered" | "stained"
  | "torn" | "wobbly" | "dented" | "missingPart" | "waterDamage" | "needsCleaning";

export const GRADES: Grade[] = ["A", "B", "C", "D", "E", "F"];
export const TAGS: Tag[] = [
  "burnt", "scratched", "chipped", "cracked", "shattered", "stained",
  "torn", "wobbly", "dented", "missingPart", "waterDamage", "needsCleaning",
];

/** Item type names are stored per language; French is the fallback. */
export type Name = { fr: string; ar?: string };
export const nameIn = (n: Name, locale: string) => (locale === "ar" && n.ar) || n.fr;

export const ITEMS = {
  napoleon: { fr: "Chaise Napoléon dorée", ar: "كرسي نابليون ذهبي" },
  chiavari: { fr: "Chaise Chiavari blanche", ar: "كرسي شيافاري أبيض" },
  chiavariClear: { fr: "Chaise Chiavari transparente", ar: "كرسي شيافاري شفاف" },
  folding: { fr: "Chaise pliante bois", ar: "كرسي خشبي قابل للطي" },
  bench: { fr: "Banc bois", ar: "مقعد خشبي" },
  stool: { fr: "Tabouret haut noir", ar: "كرسي عالٍ أسود" },
  cover: { fr: "Housse de chaise lin", ar: "غطاء كرسي كتان" },
  roundTable: { fr: "Table ronde 180 cm", ar: "طاولة دائرية 180 سم" },
  cocktail: { fr: "Table cocktail haute", ar: "طاولة كوكتيل عالية" },
  mirror: { fr: "Miroir biseauté 120×80", ar: "مرآة مشطوفة 120×80" },
  mirrorSmall: { fr: "Miroir 60×40", ar: "مرآة 60×40" },
  rawMirror: { fr: "Miroir brut 240×160", ar: "مرآة خام 240×160" },
  glassCrate: { fr: "Caisse verres à vin (24)", ar: "صندوق كؤوس نبيذ (24)" },
  chandelier: { fr: "Chandelier cristal 5 branches", ar: "شمعدان كريستال 5 فروع" },
  tablecloth: { fr: "Nappe satin ivoire", ar: "مفرش ساتان عاجي" },
  oakPlaque: { fr: "Plaque bois chêne 60×40", ar: "لوح خشب بلوط 60×40" },
  centerpiece: { fr: "Centre de table miroir", ar: "مرآة وسط الطاولة" },
  sofa: { fr: "Canapé Chesterfield velours vert", ar: "أريكة تشسترفيلد مخمل أخضر" },
  arch: { fr: "Arche florale bois", ar: "قوس زهور خشبي" },
  organza: { fr: "Organza blanc (rouleau)", ar: "أورغانزا بيضاء (لفّة)" },
  kraft: { fr: "Papier kraft (rouleau)", ar: "ورق كرافت (لفّة)" },
  tulle: { fr: "Tulle ivoire (rouleau)", ar: "تول عاجي (لفّة)" },
} satisfies Record<string, Name>;

export const PEOPLE = {
  worker: "Karim Ayari",
  worker2: "Walid Ben Amor",
  lead: "Hela Mansouri",
  leadPhone: "+216 98 412 377",
  manager: "Nadia Chaabane",
};

export const TODAY = "11/11/2026";

export const EVENTS = {
  benSalah: { id: "EVT-2026-118", name: "Mariage Ben Salah", city: "Hammamet", date: "14/12/2026" },
  trabelsi: { id: "EVT-2026-104", name: "Mariage Trabelsi", city: "Sousse", date: "08/11/2026" },
  carthage: { id: "EVT-2026-109", name: "Gala Fondation Carthage", city: "Tunis", date: "13/11/2026" },
  atlas: { id: "EVT-2026-111", name: "Séminaire Atlas Assurances", city: "Gammarth", date: "12/11/2026" },
  medina: { id: "EVT-2026-102", name: "Conférence Médina Tech", city: "Tunis", date: "10/11/2026" },
  hamdi: { id: "EVT-2026-121", name: "Mariage Hamdi", city: "Nabeul", date: "13/12/2026" },
};

/** The cracked mirror that runs from the review queue to the report and the cut wizard. */
export const MIRROR = {
  code: "CE-MIR-000198",
  name: ITEMS.mirror,
  gradeBefore: "B" as Grade,
  gradeAfter: "E" as Grade,
  tags: ["cracked", "chipped"] as Tag[],
  value: 480,
  home: "C-R02-L1-S2",
};

/** What a scan resolves to on the phone. Refused units say where to take a good one instead. */
export const SCANS: Record<string, { item: Name; grade: Grade; slot?: string; refused?: "provisional"; instead?: { slot: string; count: number } }> = {
  "CE-CHR-000415": { item: ITEMS.napoleon, grade: "B", slot: "A-R03-L2-S4" },
  "CE-CHR-000902": { item: ITEMS.chiavari, grade: "A", slot: "A-R03-L3-S3" },
  "CE-CHR-000377": { item: ITEMS.napoleon, grade: "D", refused: "provisional", instead: { slot: "A-R03-L2-S4", count: 18 } },
  "CE-MIR-000198": { item: ITEMS.mirror, grade: "E", refused: "provisional", instead: { slot: "C-R02-L1-S2", count: 3 } },
};

/** Formats numbers with Western digits and a thin space for thousands, in every locale. */
export const num = (n: number, digits = 0) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const tnd = (n: number) => `${num(n)} TND`;
