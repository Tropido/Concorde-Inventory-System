import test from "node:test";
import assert from "node:assert/strict";
import { code128Svg, encodeCode128B } from "./barcode.ts";

test("encodes ISO/IEC 15417 Code 128B with exact mod-103 checksum and module count", () => {
  const code = "CE-CHR-000412";
  const enc = encodeCode128B(code);
  // 1 start + 13 data + 1 checksum = 15 * 11 = 165 modules, + 13 stop = 178 modules.
  assert.equal(enc.symbolModules, 13 * 11 + 2 * 11 + 13);
  assert.equal(enc.symbols[0], 104); // Start B
  assert.equal(enc.symbols[enc.symbols.length - 1], 106); // Stop
  // Recompute checksum independently: (104 + sum(val_i * i)) % 103
  let expected = 104;
  for (let i = 0; i < code.length; i++) expected += (code.charCodeAt(i) - 32) * (i + 1);
  assert.equal(enc.checksum, expected % 103);
});

test("encodes location codes and generates SVG with >= 10-module quiet zones", () => {
  const svg = code128Svg("LOC-A-R03-L2-S4");
  const enc = encodeCode128B("LOC-A-R03-L2-S4");
  assert.match(svg, new RegExp(`viewBox="0 0 ${enc.symbolModules + 20} 36"`));
  assert.match(svg, /shape-rendering="crispEdges"/);
});

test("rejects empty or non-ASCII Code 128B payloads", () => {
  assert.throws(() => encodeCode128B(""));
  assert.throws(() => encodeCode128B("CE-CHR-é"));
});
