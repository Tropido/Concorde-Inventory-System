import test from "node:test";
import assert from "node:assert/strict";
import { matchProductVisual } from "./product-visual.ts";

test("matches known Concorde furniture and material products to specific visuals", () => {
  assert.equal(matchProductVisual({ categoryPrefix: "CHR", name: "Chaise Napoléon dorée" }).kind, "chair-napoleon");
  assert.equal(matchProductVisual({ categoryPrefix: "CHR", name: "Chaise Chiavari blanche" }).kind, "chair-chiavari");
  assert.equal(matchProductVisual({ categoryPrefix: "TBL", name: "Table ronde 180 cm" }).kind, "table-round");
  assert.equal(matchProductVisual({ categoryPrefix: "TBL", name: "Table cocktail haute" }).kind, "table-cocktail");
  assert.equal(matchProductVisual({ categoryPrefix: "MIR", name: "Miroir biseauté 120×80" }).kind, "mirror-rect");
  assert.equal(matchProductVisual({ categoryPrefix: "WOD", name: "Plaque bois chêne 60×40" }).kind, "wood");
  assert.equal(matchProductVisual({ categoryPrefix: "SOF", name: "Canapé Chesterfield velours vert" }).kind, "sofa");
  assert.equal(matchProductVisual({ categoryPrefix: "PAP", name: "Papier kraft (rouleau)", trackingMode: "roll" }).kind, "paper-roll");
  assert.equal(matchProductVisual({ categoryPrefix: "GLS", name: "Caisse verres à vin (24)", trackingMode: "crate" }).kind, "crate");
});

test("always marks library visuals as illustrative and falls back cleanly by prefix", () => {
  const m = matchProductVisual({ categoryPrefix: "GLS", name: "Feuille 5 mm" });
  assert.equal(m.kind, "glass");
  assert.equal(m.illustrative, true);
  assert.equal(matchProductVisual({ categoryPrefix: "ZZZ", name: "Boîte transport" }).kind, "storage");
});
