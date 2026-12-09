// Copies the zxing-wasm QR reader next to the app (public/zxing/) so the scanner never loads it
// from a CDN. Runs before `next dev` and `next build` (predev / prebuild), so it always matches the
// installed barcode-detector version.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const from = ["node_modules/barcode-detector/node_modules/zxing-wasm", "node_modules/zxing-wasm"]
  .map((dir) => `${dir}/dist/reader/zxing_reader.wasm`)
  .find(existsSync);
if (!from) throw new Error("zxing_reader.wasm not found: run npm ci");
mkdirSync("public/zxing", { recursive: true });
copyFileSync(from, "public/zxing/zxing_reader.wasm");
