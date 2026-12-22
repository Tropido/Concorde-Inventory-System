/**
 * Standardized product visual library matcher (Roadmap V2 §1.4).
 * Maps an item's category prefix, French/English/Arabic name and tracking mode to a consistent
 * studio-neutral vector illustration until a verified real photograph is uploaded.
 * Always marked illustrative so it is never confused with inspection evidence.
 */

export type VisualKind =
  | "chair-napoleon"
  | "chair-chiavari"
  | "chair-folding"
  | "bench"
  | "stool"
  | "table-round"
  | "table-cocktail"
  | "table-rect"
  | "sofa"
  | "mirror-round"
  | "mirror-rect"
  | "glass"
  | "wood"
  | "textile-roll"
  | "textile-drape"
  | "paper-roll"
  | "chandelier"
  | "arch"
  | "centerpiece"
  | "bar"
  | "crate"
  | "storage";

export type VisualMeta = {
  kind: VisualKind;
  /** Primary material tint used by the SVG illustration. */
  accent: string;
  /** Secondary highlight tint. */
  tint: string;
  /** Always true for library illustrations (never real inspection evidence). */
  illustrative: true;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export function matchProductVisual(input: {
  categoryPrefix?: string | null;
  name?: string | null;
  trackingMode?: string | null;
}): VisualMeta {
  const prefix = (input.categoryPrefix ?? "").trim().toUpperCase();
  const n = norm(input.name ?? "");
  const mode = (input.trackingMode ?? "").toLowerCase();

  // Specific product keyword matching first for rich visual accuracy.
  if (n.includes("napoleon") || n.includes("tiffany")) {
    return { kind: "chair-napoleon", accent: "#b68b40", tint: "#f4ebd7", illustrative: true };
  }
  if (n.includes("chiavari")) {
    return { kind: "chair-chiavari", accent: "#8c9691", tint: "#edf0ee", illustrative: true };
  }
  if (n.includes("pliante") || n.includes("folding")) {
    return { kind: "chair-folding", accent: "#9a7248", tint: "#f0e6db", illustrative: true };
  }
  if (n.includes("banc") || n.includes("bench")) {
    return { kind: "bench", accent: "#9a7248", tint: "#efe5d9", illustrative: true };
  }
  if (n.includes("tabouret") || n.includes("stool")) {
    return { kind: "stool", accent: "#39423e", tint: "#e5e9e7", illustrative: true };
  }
  if (n.includes("cocktail") || n.includes("mange-debout") || n.includes("haute")) {
    if (prefix === "TBL" || n.includes("table")) {
      return { kind: "table-cocktail", accent: "#485952", tint: "#e7ece9", illustrative: true };
    }
  }
  if (n.includes("ronde") || n.includes("round")) {
    if (prefix === "MIR" || n.includes("miroir") || n.includes("mirror")) {
      return { kind: "mirror-round", accent: "#6d98a6", tint: "#e3f0f4", illustrative: true };
    }
    if (prefix === "TBL" || n.includes("table")) {
      return { kind: "table-round", accent: "#8e6b46", tint: "#f0e8df", illustrative: true };
    }
  }
  if (n.includes("canape") || n.includes("sofa") || n.includes("chesterfield") || n.includes("lounge")) {
    return { kind: "sofa", accent: "#1f5c45", tint: "#e4efe9", illustrative: true };
  }
  if (n.includes("bar") || n.includes("comptoir") || n.includes("podium") || n.includes("scene")) {
    return { kind: "bar", accent: "#4a5d54", tint: "#e6ede9", illustrative: true };
  }
  if (n.includes("chandelier") || n.includes("lustre") || n.includes("candela")) {
    return { kind: "chandelier", accent: "#b68b40", tint: "#f5edda", illustrative: true };
  }
  if (n.includes("arche") || n.includes("arch")) {
    return { kind: "arch", accent: "#8e6b46", tint: "#f0e7dc", illustrative: true };
  }
  if (n.includes("centre") || n.includes("centerpiece")) {
    return { kind: "centerpiece", accent: "#6d98a6", tint: "#e4f0f4", illustrative: true };
  }
  if (n.includes("caisse") || n.includes("crate") || n.includes("verre") || n.includes("couvert") || mode === "crate") {
    return { kind: "crate", accent: "#52786a", tint: "#e4eee9", illustrative: true };
  }
  if (n.includes("papier") || n.includes("kraft") || n.includes("paper")) {
    return { kind: "paper-roll", accent: "#a88358", tint: "#f2e9dc", illustrative: true };
  }
  if (n.includes("nappe") || n.includes("housse") || n.includes("rideau") || n.includes("tablecloth") || n.includes("curtain")) {
    return { kind: "textile-drape", accent: "#6b7d75", tint: "#eaefec", illustrative: true };
  }
  if (n.includes("organza") || n.includes("tulle") || n.includes("tissu") || n.includes("fabric") || mode === "roll") {
    return { kind: "textile-roll", accent: "#5b7985", tint: "#e6eef1", illustrative: true };
  }
  if (n.includes("miroir") || n.includes("mirror")) {
    return { kind: "mirror-rect", accent: "#6d98a6", tint: "#e3f0f4", illustrative: true };
  }
  if (n.includes("bois") || n.includes("chene") || n.includes("plaque") || n.includes("wood") || n.includes("contreplaque")) {
    return { kind: "wood", accent: "#9a7248", tint: "#f0e6d9", illustrative: true };
  }

  // Category prefix fallbacks.
  switch (prefix) {
    case "CHR":
      return { kind: "chair-napoleon", accent: "#b68b40", tint: "#f4ebd7", illustrative: true };
    case "TBL":
      return { kind: "table-rect", accent: "#8e6b46", tint: "#f0e8df", illustrative: true };
    case "SOF":
      return { kind: "sofa", accent: "#1f5c45", tint: "#e4efe9", illustrative: true };
    case "MIR":
      return { kind: "mirror-rect", accent: "#6d98a6", tint: "#e3f0f4", illustrative: true };
    case "GLS":
      return { kind: "glass", accent: "#5e90a0", tint: "#e3f0f4", illustrative: true };
    case "WOD":
      return { kind: "wood", accent: "#9a7248", tint: "#f0e6d9", illustrative: true };
    case "TXT":
      return { kind: "textile-drape", accent: "#6b7d75", tint: "#eaefec", illustrative: true };
    case "PAP":
      return { kind: "paper-roll", accent: "#a88358", tint: "#f2e9dc", illustrative: true };
    case "DEC":
      return { kind: "chandelier", accent: "#b68b40", tint: "#f5edda", illustrative: true };
    case "BAR":
    case "EVT":
      return { kind: "bar", accent: "#4a5d54", tint: "#e6ede9", illustrative: true };
    case "CRT":
    case "TBW":
      return { kind: "crate", accent: "#52786a", tint: "#e4eee9", illustrative: true };
    default:
      if (mode === "material") return { kind: "glass", accent: "#5e90a0", tint: "#e3f0f4", illustrative: true };
      return { kind: "storage", accent: "#5b6862", tint: "#ebeeec", illustrative: true };
  }
}
