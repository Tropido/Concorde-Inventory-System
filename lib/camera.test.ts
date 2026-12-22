import { test } from "node:test";
import assert from "node:assert/strict";
import { aimCrop, cameraError, cameraReducer, gunBuffer, gunKeys, isIOS, isRepeat, videoConstraints, type CameraEvent, type CameraState } from "./camera.ts";

const run = (events: CameraEvent[], from: CameraState = "idle") => events.reduce(cameraReducer, from);
const start = { type: "start", secure: true, api: true } as const;

test("camera starts, plays, and refuses plain http or a missing API", () => {
  assert.equal(run([start]), "asking");
  assert.equal(run([start, { type: "playing" }]), "on");
  assert.equal(run([{ type: "start", secure: false, api: false }]), "insecure");
  assert.equal(run([{ type: "start", secure: true, api: false }]), "unsupported");
});

test("iOS refusing autoplay asks for a tap, and the tap starts the camera", () => {
  assert.equal(run([start, { type: "playBlocked" }]), "needsTap");
  assert.equal(run([start, { type: "playBlocked" }, { type: "playing" }]), "on");
});

test("errors map to what the worker can do about them", () => {
  assert.equal(run([start, { type: "error", name: "NotAllowedError" }]), "denied");
  assert.equal(run([start, { type: "error", name: "NotFoundError" }]), "notFound");
  assert.equal(run([start, { type: "error", name: "NotReadableError" }]), "busy");
  assert.equal(run([start, { type: "error", name: "TypeError" }]), "failed");
  assert.equal(cameraError(), "failed");
  assert.equal(cameraError("SecurityError"), "denied");
});

test("background, screen lock and track end pause; returning starts again", () => {
  const on = run([start, { type: "playing" }]);
  assert.equal(cameraReducer(on, { type: "hidden" }), "paused");
  assert.equal(cameraReducer(on, { type: "ended" }), "paused");
  assert.equal(run([{ type: "hidden" }, start], on), "asking");
  // Hiding a page that shows an error keeps the error.
  assert.equal(cameraReducer("denied", { type: "hidden" }), "denied");
  // A late error from the stopped stream does not replace the pause.
  assert.equal(cameraReducer("paused", { type: "error", name: "AbortError" }), "paused");
  // A late "playing" after the page was hidden does not turn the camera back on.
  assert.equal(cameraReducer("paused", { type: "playing" }), "paused");
});

test("constraints prefer the rear lens and never use exact", () => {
  const c = JSON.stringify([videoConstraints(), videoConstraints("abc")]);
  assert.ok(!c.includes("exact"));
  assert.deepEqual(videoConstraints().facingMode, { ideal: "environment" });
  assert.deepEqual(videoConstraints("abc").deviceId, { ideal: "abc" });
});

test("the decode crop is the centred square around the aiming corners", () => {
  // 1280×720 landscape frame: visible square is 720 wide, centred.
  const c = aimCrop(1280, 720);
  assert.equal(c.size, Math.round(720 * 0.76));
  assert.equal(c.sx, Math.round((1280 - c.size) / 2));
  assert.equal(c.sy, Math.round((720 - c.size) / 2));
  assert.equal(c.out, Math.min(c.size, 640));
  // Portrait frame (iPhone held upright): same square, centred vertically.
  const p = aimCrop(720, 1280);
  assert.deepEqual([p.size, p.sx], [c.size, c.sy]);
  // Small frames are never upscaled.
  assert.equal(aimCrop(480, 360).out, aimCrop(480, 360).size);
});

test("the same code is ignored for 3 seconds, another code is not", () => {
  const last = { code: "CE-CHR-000412", at: 10_000 };
  assert.equal(isRepeat(last, "CE-CHR-000412", 12_999), true);
  assert.equal(isRepeat(last, "CE-CHR-000412", 13_000), false);
  assert.equal(isRepeat(last, "CE-CHR-000413", 10_100), false);
});

test("the gun's fast burst ending with Enter is a scan; slow typing is not", () => {
  const feed = gunBuffer();
  let out: string | null = null;
  [..."CE-CHR-000412"].forEach((k, i) => (out = feed(k, 1000 + i * 10)));
  assert.equal(out, null);
  assert.equal(feed("Enter", 1140), "CE-CHR-000412");
  // A person typing 200 ms apart never builds a buffer.
  const slow = gunBuffer();
  [..."CE-CHR-000412"].forEach((k, i) => slow(k, i * 200));
  assert.equal(slow("Enter", 13 * 200), null);
  // Too short a burst (a stray key then Enter) is ignored; Shift and other named keys add nothing.
  const short = gunBuffer();
  short("Shift", 0);
  short("A", 5);
  assert.equal(short("Enter", 10), null);
});

test("a gun burst ends on Enter, on Tab, or on a pause when the gun sends no suffix", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const scans: string[] = [];
  let swallowed = 0;
  const keys = gunKeys(80, 6, (text, end) => scans.push(`${text}/${end}`));
  const type = (s: string, from: number, end?: string) => {
    [...s].forEach((key, i) => keys({ key, timeStamp: from + i * 10, preventDefault: () => swallowed++ }));
    if (end) keys({ key: end, timeStamp: from + s.length * 10, preventDefault: () => swallowed++ });
  };
  type("CE-CHR-000412", 0, "Enter");
  type("LOC-A-R03-L2-S4", 1000, "Tab");
  type("CE-CHR-000455", 2000);
  assert.deepEqual(scans, ["CE-CHR-000412/Enter", "LOC-A-R03-L2-S4/Tab"]);
  t.mock.timers.tick(240); // 3 × gap of silence closes the suffix-less burst
  assert.deepEqual(scans.at(-1), "CE-CHR-000455/pause");
  assert.equal(swallowed, 2);
  type("ab", 5000); // a few stray keys are not a scan
  t.mock.timers.tick(240);
  assert.equal(scans.length, 3);
});

test("a gun burst also hands over its key positions and Shift states", () => {
  let got: unknown = null;
  const keys = gunKeys(80, 6, (_text, _end, strokes) => (got = strokes));
  const press = (key: string, code: string, shiftKey: boolean, timeStamp: number) => keys({ key, code, shiftKey, timeStamp, preventDefault() {} });
  // AZERTY PC with Caps Lock on, gun set to France: "ce6chr6…" typed, but the keys are still the gun's.
  [..."ce6chr"].forEach((k, i) => press(k, k === "6" ? "Digit6" : `Key${k.toUpperCase()}`, k === "6", i * 10));
  press("Enter", "Enter", false, 60);
  assert.deepEqual(got, [
    { code: "KeyC", shift: false },
    { code: "KeyE", shift: false },
    { code: "Digit6", shift: true },
    { code: "KeyC", shift: false },
    { code: "KeyH", shift: false },
    { code: "KeyR", shift: false },
  ]);
});

test("iPhone and iPad are recognised, Android is not", () => {
  assert.equal(isIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)"), true);
  assert.equal(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5), true);
  assert.equal(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0), false);
  assert.equal(isIOS("Mozilla/5.0 (Linux; Android 15; Pixel 9)"), false);
});
