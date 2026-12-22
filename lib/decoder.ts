/**
 * Universal barcode/QR decoder for the phone scanner, loaded only by scan screens.
 * Supports QR codes plus Code 128 and Code 39 linear barcodes (dual-format labels).
 * Android Chrome uses native BarcodeDetector when supported; iPhone Safari and fallback WebViews
 * use self-hosted zxing-wasm from public/zxing/ (copied by scripts/copy-wasm.mjs), never a CDN.
 */

export type Decoder = { kind: "native" | "wasm"; formats: string[]; detect(source: HTMLCanvasElement): Promise<Hit[]> };
/** `format` is qr_code, code_128 or code_39: the same `LOC-…` text can come from either symbol. */
export type Hit = { rawValue: string; format: string };

type NativeDetector = { detect(source: CanvasImageSource): Promise<Hit[]> };
type NativeCtor = { new (options: { formats: string[] }): NativeDetector; getSupportedFormats?(): Promise<string[]> };

const DESIRED_FORMATS = ["qr_code", "code_128", "code_39"] as const;

let loading: Promise<Decoder> | null = null;

/** One decoder per page load: later scan screens reuse it. A failed load can be retried. */
export function loadDecoder(): Promise<Decoder> {
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function load(): Promise<Decoder> {
  const Native = (globalThis as { BarcodeDetector?: NativeCtor }).BarcodeDetector;
  if (Native) {
    try {
      const supported = (await Native.getSupportedFormats?.()) ?? [];
      const usable = DESIRED_FORMATS.filter((f) => supported.includes(f));
      if (usable.includes("qr_code") && usable.includes("code_128")) {
        const d = new Native({ formats: [...usable] });
        return { kind: "native", formats: [...usable], detect: (s) => d.detect(s) };
      }
    } catch {
      // A broken native detector (some Android WebViews) falls through to wasm.
    }
  }
  const { BarcodeDetector, prepareZXingModule, ZXING_WASM_VERSION } = await import("barcode-detector/ponyfill");
  await prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/zxing/${path}?v=${ZXING_WASM_VERSION}` : prefix + path) },
    fireImmediately: true,
  });
  const d = new BarcodeDetector({ formats: [...DESIRED_FORMATS] });
  return { kind: "wasm", formats: [...DESIRED_FORMATS], detect: (s) => d.detect(s) };
}
