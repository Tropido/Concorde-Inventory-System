import { test } from "node:test";
import assert from "node:assert/strict";
import { detectScanFormat, extractCode, remapAzertyHid, verdict } from "./scan.ts";

test("put-away verdict matches the database rule", () => {
  const u = { status: "available", grade: "C" as const, grade_provisional: false };
  assert.equal(verdict(u), "ok");
  assert.equal(verdict({ ...u, grade: "D" }), "notRentable");
  assert.equal(verdict({ ...u, grade: "A", grade_provisional: true }), "provisional");
  assert.equal(verdict({ ...u, status: "written_off" }), "gone");
});

test("bare codes, label URLs and gun noise all resolve to the code", () => {
  assert.equal(extractCode("CE-CHR-000412"), "CE-CHR-000412");
  assert.equal(extractCode("  ce-mir-000198\r"), "CE-MIR-000198");
  assert.equal(extractCode("https://stock.example/i/CE-GLS-000087"), "CE-GLS-000087");
  assert.equal(extractCode("LOC-A-R03-L2-S4"), "LOC-A-R03-L2-S4");
  assert.equal(extractCode("https://stock.example/l/LOC-RECEPTION"), "LOC-RECEPTION");
});

test("anything else is not a code", () => {
  assert.equal(extractCode(""), null);
  assert.equal(extractCode("CE-CHR-41"), null);
  assert.equal(extractCode("hello"), null);
});

test("compensates for French AZERTY keyboard layout receiving US-HID scanner keystrokes", () => {
  assert.equal(remapAzertyHid("CE)CHR)ààà'&é"), "CE-CHR-000412");
  assert.equal(extractCode("CE)CHR)ààà'&é"), "CE-CHR-000412");
  assert.equal(extractCode("LOC)Q)Rà\")L é)S'".replace(" ", "")), "LOC-A-R03-L2-S4");
  assert.equal(detectScanFormat("https://stock.example/i/CE-CHR-000412"), "qr-url");
  assert.equal(detectScanFormat("CE-CHR-000412"), "code128-unit");
  assert.equal(detectScanFormat("LOC-A-R03-L2-S4"), "code128-location");
  assert.equal(detectScanFormat("not-a-code"), "unknown");
});
