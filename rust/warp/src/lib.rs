//! RHE ADR-2 experiment: `warp()` from lib/homography.ts, line for line, for wasm32-unknown-unknown.
//! No dependencies, no wasm-bindgen: JavaScript copies the photo into this module's memory (above
//! `__heap_base`), calls `warp`, and copies the result out. Same arithmetic in the same order as the
//! TypeScript, and the same conversion as a Uint8ClampedArray store (clamp, then round half to even),
//! so the bytes match (checked by scripts/bench-straighten.mjs).

/// A Uint8ClampedArray store: NaN → 0, clamp to 0..255, round half to even.
#[inline(always)]
fn clamp_u8(v: f64) -> u8 {
    if v.is_nan() {
        0
    } else {
        v.clamp(0.0, 255.0).round_ties_even() as u8
    }
}

/// # Safety
/// `src` must hold `sw * sh * 4` bytes and `out` `w * h * 4` bytes of this module's memory, not
/// overlapping; `sw` and `sh` at least 2. The caller (JavaScript) owns the layout.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn warp(
    src: *const u8, sw: u32, sh: u32, out: *mut u8, w: u32, h: u32,
    h0: f64, h1: f64, h2: f64, h3: f64, h4: f64, h5: f64, h6: f64, h7: f64, h8: f64,
) {
    let (sw_f, sh_f) = (sw as f64, sh as f64);
    let src = unsafe { core::slice::from_raw_parts(src, (sw * sh * 4) as usize) };
    let out = unsafe { core::slice::from_raw_parts_mut(out, (w * h * 4) as usize) };
    let row = (sw * 4) as usize;
    for y in 0..h {
        let py = y as f64 + 0.5;
        for x in 0..w {
            let px = x as f64 + 0.5;
            let d = h6 * px + h7 * py + h8;
            let sx = (h0 * px + h1 * py + h2) / d;
            let sy = (h3 * px + h4 * py + h5) / d;
            // Math.min(sw - 2, Math.max(0, Math.floor(sx - 0.5))) — finite inputs (convex quad checked in JS)
            let x0 = (sw_f - 2.0).min(0f64.max((sx - 0.5).floor()));
            let y0 = (sh_f - 2.0).min(0f64.max((sy - 0.5).floor()));
            let fx = 1f64.min(0f64.max(sx - 0.5 - x0));
            let fy = 1f64.min(0f64.max(sy - 0.5 - y0));
            let gx = 1.0 - fx;
            let gy = 1.0 - fy;
            let i00 = ((y0 * sw_f + x0) * 4.0) as usize;
            let i10 = i00 + 4;
            let i01 = i00 + row;
            let i11 = i01 + 4;
            let o = ((y * w + x) * 4) as usize;
            for c in 0..3 {
                let v = (src[i00 + c] as f64 * gx + src[i10 + c] as f64 * fx) * gy
                    + (src[i01 + c] as f64 * gx + src[i11 + c] as f64 * fx) * fy;
                out[o + c] = clamp_u8(v);
            }
            out[o + 3] = 255;
        }
    }
}
