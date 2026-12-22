import { test } from "node:test";
import assert from "node:assert/strict";
import { codeFromKeys, detectScanFormat, extractCode, remapAzertyHid, verdict, type Stroke } from "./scan.ts";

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

/** The keys a gun set to `lang` presses for `text` (Shift inverted when `flip`, as some guns do with Caps Lock). */
function gunPresses(text: string, lang: "us" | "fr", flip = false): Stroke[] {
  const frPos: Record<string, string> = { A: "KeyQ", Q: "KeyA", Z: "KeyW", W: "KeyZ", M: "Semicolon" };
  return [...text].map((ch) => {
    const s: Stroke = /[A-Z]/.test(ch)
      ? { code: (lang === "fr" && frPos[ch]) || `Key${ch}`, shift: true }
      : /\d/.test(ch)
        ? { code: `Digit${ch}`, shift: lang === "fr" }
        : { code: lang === "fr" ? "Digit6" : "Minus", shift: false }; // "-"
    return { ...s, shift: s.shift !== flip };
  });
}

test("gun codes read from key positions, whatever the PC layout, Caps Lock and gun language", () => {
  for (const code of ["CE-CHR-000412", "LOC-A-R03-L2-S4", "CE-MIR-000198", "CE-QWZ-987650", "CE-AMW-123456"]) {
    for (const lang of ["us", "fr"] as const) {
      for (const flip of [false, true]) assert.equal(codeFromKeys(gunPresses(code, lang, flip)), code, `${code} ${lang} flip=${flip}`);
    }
  }
  assert.equal(codeFromKeys([]), null);
  assert.equal(codeFromKeys(gunPresses("HELLO-WORLD", "us")), null); // not one of our codes
  assert.equal(codeFromKeys([{ code: "", shift: false }]), null); // a phone that reports no key positions
});
