//! Minimal, zero-dependency WebAssembly ABI for Concorde Stock batch compute kernels.
//! Uses 4-byte aligned `alloc_u32` / `free_u32` so all `i32`/`u32` slice constructions satisfy
//! Rust's alignment and length preconditions without Undefined Behavior.

use core::slice;
use cutting_engine::{OffcutCandidate, match_offcuts};
use inventory_core::available_batch;

const MAX_U32_LEN: usize = (isize::MAX as usize) / core::mem::size_of::<u32>();

/// Allocates a 4-byte aligned buffer of `len` 32-bit words (`u32`/`i32`).
#[unsafe(no_mangle)]
pub extern "C" fn alloc_u32(len: usize) -> *mut u32 {
    if len == 0 || len > MAX_U32_LEN {
        return core::ptr::null_mut();
    }
    let mut buf = Vec::<u32>::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    core::mem::forget(buf);
    ptr
}

/// Frees a buffer previously allocated by `alloc_u32(len)`.
///
/// # Safety
/// `ptr` must have been returned by `alloc_u32` with the exact same `len`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn free_u32(ptr: *mut u32, len: usize) {
    if ptr.is_null() || len == 0 || len > MAX_U32_LEN || !ptr.is_aligned() {
        return;
    }
    // SAFETY: Caller guarantees `ptr` came from `alloc_u32(len)`.
    unsafe {
        let _ = Vec::from_raw_parts(ptr, 0, len);
    }
}

/// Computes availability across `n_types` item types and `n_bookings` reservations.
///
/// # Safety
/// Caller must provide valid, 4-byte aligned, non-overlapping buffers allocated via `alloc_u32`.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn wasm_available_batch(
    n_types: usize,
    n_bookings: usize,
    rentable_ptr: *const i32,
    buf_before_ptr: *const i32,
    buf_after_ptr: *const i32,
    b_type_ptr: *const u32,
    b_from_ptr: *const i32,
    b_to_ptr: *const i32,
    b_qty_ptr: *const i32,
    window_from: i32,
    window_to: i32,
    out_ptr: *mut i32,
) {
    if n_types == 0
        || n_types > MAX_U32_LEN
        || n_bookings > MAX_U32_LEN
        || rentable_ptr.is_null()
        || buf_before_ptr.is_null()
        || buf_after_ptr.is_null()
        || out_ptr.is_null()
        || !rentable_ptr.is_aligned()
        || !buf_before_ptr.is_aligned()
        || !buf_after_ptr.is_aligned()
        || !out_ptr.is_aligned()
    {
        return;
    }
    // SAFETY: Non-null, aligned, length-bounded buffers owned by caller for the duration of the call.
    let (rentable, buf_before, buf_after, out) = unsafe {
        (
            slice::from_raw_parts(rentable_ptr, n_types),
            slice::from_raw_parts(buf_before_ptr, n_types),
            slice::from_raw_parts(buf_after_ptr, n_types),
            slice::from_raw_parts_mut(out_ptr, n_types),
        )
    };
    let (b_type, b_from, b_to, b_qty) = if n_bookings == 0
        || b_type_ptr.is_null()
        || b_from_ptr.is_null()
        || b_to_ptr.is_null()
        || b_qty_ptr.is_null()
        || !b_type_ptr.is_aligned()
        || !b_from_ptr.is_aligned()
        || !b_to_ptr.is_aligned()
        || !b_qty_ptr.is_aligned()
    {
        (&[][..], &[][..], &[][..], &[][..])
    } else {
        // SAFETY: Non-null, aligned, length-bounded booking buffers.
        unsafe {
            (
                slice::from_raw_parts(b_type_ptr, n_bookings),
                slice::from_raw_parts(b_from_ptr, n_bookings),
                slice::from_raw_parts(b_to_ptr, n_bookings),
                slice::from_raw_parts(b_qty_ptr, n_bookings),
            )
        }
    };
    available_batch(
        rentable,
        buf_before,
        buf_after,
        b_type,
        b_from,
        b_to,
        b_qty,
        window_from,
        window_to,
        out,
    );
}

/// Matches offcuts smallest-first and writes matching IDs into `out_ids_ptr`.
/// Returns the number of matching IDs written.
///
/// # Safety
/// Caller must provide valid, 4-byte aligned, non-overlapping buffers allocated via `alloc_u32`.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn wasm_match_offcuts(
    n: usize,
    ids_ptr: *const u32,
    lengths_ptr: *const u32,
    widths_ptr: *const u32,
    thicknesses_ptr: *const u32,
    min_l: u32,
    min_w: u32,
    req_thickness: i32,
    out_ids_ptr: *mut u32,
) -> usize {
    if n == 0
        || n > MAX_U32_LEN
        || ids_ptr.is_null()
        || lengths_ptr.is_null()
        || widths_ptr.is_null()
        || thicknesses_ptr.is_null()
        || out_ids_ptr.is_null()
        || !ids_ptr.is_aligned()
        || !lengths_ptr.is_aligned()
        || !widths_ptr.is_aligned()
        || !thicknesses_ptr.is_aligned()
        || !out_ids_ptr.is_aligned()
    {
        return 0;
    }
    // SAFETY: Non-null, aligned, length-bounded buffers.
    let (ids, lengths, widths, thicknesses, out) = unsafe {
        (
            slice::from_raw_parts(ids_ptr, n),
            slice::from_raw_parts(lengths_ptr, n),
            slice::from_raw_parts(widths_ptr, n),
            slice::from_raw_parts(thicknesses_ptr, n),
            slice::from_raw_parts_mut(out_ids_ptr, n),
        )
    };
    let mut candidates = Vec::with_capacity(n);
    for i in 0..n {
        candidates.push(OffcutCandidate {
            id: ids[i],
            length_mm: lengths[i],
            width_mm: widths[i],
            thickness_mm: thicknesses[i],
        });
    }
    let req = if req_thickness > 0 {
        Some(req_thickness as u32)
    } else {
        None
    };
    let hits = match_offcuts(&candidates, min_l, min_w, req);
    let count = hits.len().min(n);
    out[..count].copy_from_slice(&hits[..count]);
    count
}
