// RHE Rust-candidate benchmark, browser side: the whole "straighten photo" action of the cut wizard in
// the installed Edge (read pixels, warp, write, JPEG encode), at normal speed and with 4× CPU throttling
// as a stand-in for a phone. Runs the shipped lib/homography.ts, transpiled. Synthetic image, no data.
// With the ADR-2 Rust experiment built (rust/warp, see docs/rhe/vercel/architecture.md) it also times the
// Wasm warp, scalar and SIMD, including the copies in and out of Wasm memory, and checks byte parity.
// Usage: node scripts/bench-straighten.mjs
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";
import { chromium } from "playwright";

const src = readFileSync("lib/homography.ts", "utf8");
const lib =
  ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText.replace(/^export /gm, "") +
  "\nwindow.__w = { warp, warpReference, homography };";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const page = await (await browser.newContext()).newPage();
await page.setContent("<html><body></body></html>");
await page.addScriptTag({ content: lib });
const wasm = Object.fromEntries(
  ["scalar", "simd"].map((k) => [k, `rust/warp/target/warp-${k}.wasm`]).filter(([, p]) => existsSync(p)).map(([k, p]) => [k, readFileSync(p).toString("base64")]),
);
const cdp = await page.context().newCDPSession(page);
console.log(`browser ${browser.version()}`);
for (const rate of [1, 4]) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const r = await page.evaluate(async (wasm) => {
    const sw = 1600, sh = 1200, W = 1280, H = 853;
    const c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    const cx = c.getContext("2d");
    cx.fillStyle = "#39c";
    cx.fillRect(0, 0, sw, sh);
    for (let i = 0; i < 400; i++) {
      cx.fillStyle = `hsl(${(i * 37) % 360} 60% 50%)`;
      cx.fillRect((i * 97) % sw, (i * 61) % sh, 40, 30);
    }
    const h = window.__w.homography([[0, 0], [W, 0], [W, H], [0, H]], [[190, 140], [1420, 120], [1460, 1080], [150, 1050]]);
    const runs = { read: [], original: [], optimized: [], write: [], encode: [] };
    // Wasm modules: the photo and the output go in pages grown past the module's own memory (warp never allocates).
    const mods = {};
    for (const [k, b64] of Object.entries(wasm)) {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const { instance } = await WebAssembly.instantiate(bytes, {});
      const mem = instance.exports.memory;
      const base = mem.buffer.byteLength;
      mem.grow(Math.ceil((sw * sh * 4 + W * H * 4) / 65536));
      mods[k] = { warp: instance.exports.warp, mem, base };
      runs[`wasm_${k}`] = [];
    }
    let parity = {};
    for (let k = 0; k < 7; k++) {
      let t = performance.now();
      const data = cx.getImageData(0, 0, sw, sh).data;
      runs.read.push(performance.now() - t);
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ox = out.getContext("2d");
      const img = ox.createImageData(W, H);
      t = performance.now();
      window.__w.warpReference(data, sw, sh, img.data, W, H, h);
      runs.original.push(performance.now() - t);
      t = performance.now();
      window.__w.warp(data, sw, sh, img.data, W, H, h);
      runs.optimized.push(performance.now() - t);
      for (const [k, m] of Object.entries(mods)) {
        const wout = new Uint8ClampedArray(W * H * 4);
        t = performance.now();
        new Uint8Array(m.mem.buffer, m.base, sw * sh * 4).set(data); // copy in (counted)
        m.warp(m.base, sw, sh, m.base + sw * sh * 4, W, H, ...h);
        wout.set(new Uint8Array(m.mem.buffer, m.base + sw * sh * 4, W * H * 4)); // copy out (counted)
        runs[`wasm_${k}`].push(performance.now() - t);
        if (k0(k)) {
          let diff = 0;
          for (let i = 0; i < wout.length; i++) if (wout[i] !== img.data[i]) diff++;
          parity[k] = diff;
        }
      }
      t = performance.now();
      ox.putImageData(img, 0, 0);
      runs.write.push(performance.now() - t);
      t = performance.now();
      await new Promise((res) => out.toBlob(res, "image/jpeg", 0.8));
      runs.encode.push(performance.now() - t);
    }
    const med = (a) => Math.round(a.sort((x, y) => x - y)[3]);
    return { ...Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, med(v)])), parity };
    function k0() { return parity[arguments[0]] === undefined; }
  }, wasm);
  const before = r.read + r.original + r.write + r.encode + 20; // +20 ms: the spinner paint pause in photo-align.tsx
  const after = r.read + r.optimized + r.write + r.encode + 20;
  console.log(
    `CPU ×${rate}: read ${r.read} · warp ${r.original} → ${r.optimized} · write ${r.write} · jpeg ${r.encode} ms · ` +
      `whole action ${before} → ${after} ms (median of 7); warp is ${Math.round((r.optimized / after) * 100)}% of it now`,
  );
  for (const k of Object.keys(wasm)) {
    const total = r.read + r[`wasm_${k}`] + r.write + r.encode + 20;
    console.log(`         Rust/Wasm ${k}: warp incl. copies ${r[`wasm_${k}`]} ms (TS ${r.optimized}) · whole action ${total} ms vs TS ${after} ms (${Math.round(((total - after) / after) * 100)}%) · bytes differing from TS: ${r.parity[k]}`);
  }
}
await browser.close();
