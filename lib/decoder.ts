/**
 * QR decoder for the phone scanner, loaded only by scan screens. Android Chrome has a native
 * BarcodeDetector; Safari on iPhone does not, so there the zxing-wasm decoder is the main path.
 * Its .wasm is self-hosted from public/zxing/ (copied by scripts/copy-wasm.mjs), never a CDN.
 */

export type Decoder = { kind: "native" | "wasm"; detect(source: HTMLCanvasElement): Promise<string[]> };

type NativeDetector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type NativeCtor = { new (options: { formats: string[] }): NativeDetector; getSupportedFormats?(): Promise<string[]> };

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
      if ((await Native.getSupportedFormats?.())?.includes("qr_code")) {
        const d = new Native({ formats: ["qr_code"] });
        return { kind: "native", detect: async (s) => (await d.detect(s)).map((r) => r.rawValue) };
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
  const d = new BarcodeDetector({ formats: ["qr_code"] });
  return { kind: "wasm", detect: async (s) => (await d.detect(s)).map((r) => r.rawValue) };
}
