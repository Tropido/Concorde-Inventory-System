/**
 * ISO/IEC 15417 Code 128B linear barcode encoder (Roadmap V2 §2.1).
 * Pure, dependency-free SVG generator producing laser-scannable bars (compatible with 1D laser
 * guns such as the Yuhengda YHD-1100LB / EHD 1100LB, plus camera BarcodeDetector / zxing-wasm).
 */

// Official ISO/IEC 15417 module width patterns for Code 128 symbols 0..106.
// Each string encodes alternating bar/space widths (6 digits = 11 modules; Stop symbol 106 = 13 modules).
const PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const START_B = 104;
const STOP = 106;

export type Code128Encoded = {
  /** Symbol indices [START_B, ...data, checksum, STOP]. */
  symbols: number[];
  /** Mod-103 checksum symbol value. */
  checksum: number;
  /** Bar rectangles as [xInModules, widthInModules], excluding quiet zones. */
  bars: [number, number][];
  /** Total symbol width in modules, excluding quiet zones. */
  symbolModules: number;
};

/**
 * Encodes printable ASCII text (codes 32..126) into ISO/IEC 15417 Code 128B.
 * Throws if text is empty or contains non-Code128B characters.
 */
export function encodeCode128B(text: string): Code128Encoded {
  if (!text.length) throw new Error("Code 128 input must not be empty");
  const symbols: number[] = [START_B];
  let sum = START_B;
  for (let i = 0; i < text.length; i++) {
    const cp = text.charCodeAt(i);
    if (cp < 32 || cp > 126) throw new Error(`Unsupported Code 128B character code: ${cp}`);
    const val = cp - 32;
    symbols.push(val);
    sum += val * (i + 1);
  }
  const checksum = sum % 103;
  symbols.push(checksum, STOP);

  const bars: [number, number][] = [];
  let cursor = 0;
  for (const sym of symbols) {
    const pat = PATTERNS[sym];
    for (let j = 0; j < pat.length; j++) {
      const w = pat.charCodeAt(j) - 48;
      if (j % 2 === 0) bars.push([cursor, w]);
      cursor += w;
    }
  }
  return { symbols, checksum, bars, symbolModules: cursor };
}

/**
 * Renders a crisp, monochrome ISO/IEC 15417 Code 128B SVG with mandatory quiet zones (>=10 modules).
 */
export function code128Svg(text: string, opts: { height?: number; quietModules?: number; ariaLabel?: string } = {}): string {
  const height = opts.height ?? 36;
  const quiet = Math.max(10, opts.quietModules ?? 10);
  const { bars, symbolModules } = encodeCode128B(text);
  const totalWidth = symbolModules + quiet * 2;
  const path = bars.map(([x, w]) => `M${x + quiet} 0h${w}v${height}h-${w}z`).join("");
  const label = (opts.ariaLabel ?? text).replace(/[<>&"]/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${totalWidth}" height="${height}" fill="#ffffff"/><path d="${path}" fill="#15201b"/></svg>`;
}
