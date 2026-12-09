//! ENGINE-NEXT-1 research kernel: particle integration with an analytic flow field and dice repulsion.
//! Built twice from this file: scalar (baseline wasm32) and `+simd128` (explicit f32x4). The JS reference
//! implementation in bench/particles.mjs uses the very same formulas so results are comparable.
#![no_std]
#![allow(static_mut_refs)]

const CAP: usize = 100_000; // capacity, enough for the 100k extreme test
// structure of arrays, 16-byte aligned for v128 loads
#[repr(align(16))]
struct Arr([f32; CAP]);
static mut X: Arr = Arr([0.0; CAP]);
static mut Y: Arr = Arr([0.0; CAP]);
static mut Z: Arr = Arr([0.0; CAP]);
static mut VX: Arr = Arr([0.0; CAP]);
static mut VY: Arr = Arr([0.0; CAP]);
static mut VZ: Arr = Arr([0.0; CAP]);
static mut ROT: Arr = Arr([0.0; CAP]);
static mut SPIN: Arr = Arr([0.0; CAP]);
/// up to 8 obstacles (dice): x, y, radius, impulse strength
static mut OBST: [f32; 32] = [0.0; 32];

#[no_mangle] pub extern "C" fn x_ptr() -> *mut f32 { unsafe { X.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn y_ptr() -> *mut f32 { unsafe { Y.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn z_ptr() -> *mut f32 { unsafe { Z.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn vx_ptr() -> *mut f32 { unsafe { VX.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn vy_ptr() -> *mut f32 { unsafe { VY.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn vz_ptr() -> *mut f32 { unsafe { VZ.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn rot_ptr() -> *mut f32 { unsafe { ROT.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn spin_ptr() -> *mut f32 { unsafe { SPIN.0.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn obst_ptr() -> *mut f32 { unsafe { OBST.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn capacity() -> u32 { CAP as u32 }

const TAU: f32 = 6.2831855;
const INV_TAU: f32 = 0.15915494;

/// Parabolic sine approximation, period 2π (same formula in JS and SIMD).
#[inline(always)]
fn psin(a: f32) -> f32 {
    let w = a - floorf(a * INV_TAU + 0.5) * TAU; // wrap to [-π, π]
    let y = w * (1.2732395 - 0.4052847 * if w < 0.0 { -w } else { w });
    y
}
#[inline(always)]
fn floorf(v: f32) -> f32 { let i = v as i32 as f32; if v < i { i - 1.0 } else { i } }

/// Scalar reference step (used by the scalar build and for the SIMD tail).
#[inline(always)]
unsafe fn step_one(i: usize, dt: f32, t: f32, w: f32, h: f32, nob: usize) {
    let (x, y, z) = (X.0[i], Y.0[i], Z.0[i]);
    // flow field: slowly rotating cells, depth-dependent
    let fx = 14.0 * psin(y * 0.021 + t * 0.7 + 1.3 * psin(x * 0.013 + z * 0.4));
    let fy = 6.0 + 9.0 * psin(x * 0.017 - t * 0.5 + 0.9 * psin(y * 0.011 + z * 0.3));
    let mut vx = VX.0[i] + (fx - VX.0[i]) * (1.8 * dt);
    let mut vy = VY.0[i] + (fy - VY.0[i]) * (1.8 * dt);
    let vz = VZ.0[i];
    let mut k = 0;
    while k < nob {
        let ox = OBST[k * 4]; let oy = OBST[k * 4 + 1]; let r = OBST[k * 4 + 2]; let s = OBST[k * 4 + 3];
        let dx = x - ox; let dy = y - oy;
        let d2 = dx * dx + dy * dy + 1.0;
        let m = if d2 < r * r * 4.0 { (r * r * 4.0 - d2) / (r * r * 4.0) } else { 0.0 };
        let inv = m * s / d2;
        vx += dx * inv * dt * 60.0; vy += dy * inv * dt * 60.0;
        k += 1;
    }
    let mut nx = x + vx * dt; let mut ny = y + vy * dt; let nz = z + vz * dt;
    if nx > w { nx -= w; } if nx < 0.0 { nx += w; }
    if ny > h { ny -= h; } if ny < 0.0 { ny += h; }
    X.0[i] = nx; Y.0[i] = ny; Z.0[i] = nz; VX.0[i] = vx; VY.0[i] = vy;
    ROT.0[i] += SPIN.0[i] * dt;
}

#[cfg(not(target_feature = "simd128"))]
#[no_mangle]
pub extern "C" fn step(n: u32, dt: f32, t: f32, w: f32, h: f32, nob: u32) {
    for i in 0..n as usize { unsafe { step_one(i, dt, t, w, h, nob as usize); } }
}

#[cfg(target_feature = "simd128")]
mod simd {
    use super::*;
    use core::arch::wasm32::*;
    #[inline(always)]
    unsafe fn ld(p: *const f32, i: usize) -> v128 { v128_load(p.add(i) as *const v128) }
    #[inline(always)]
    unsafe fn st(p: *mut f32, i: usize, v: v128) { v128_store(p.add(i) as *mut v128, v) }
    #[inline(always)]
    fn c(v: f32) -> v128 { f32x4_splat(v) }
    #[inline(always)]
    fn vpsin(a: v128) -> v128 {
        let w = f32x4_sub(a, f32x4_mul(f32x4_floor(f32x4_add(f32x4_mul(a, c(INV_TAU)), c(0.5))), c(TAU)));
        f32x4_mul(w, f32x4_sub(c(1.2732395), f32x4_mul(c(0.4052847), f32x4_abs(w))))
    }
    pub unsafe fn step(n: usize, dt: f32, t: f32, w: f32, h: f32, nob: usize) {
        let mut i = 0;
        let k18 = c(1.8 * dt);
        while i + 4 <= n {
            let x = ld(X.0.as_ptr(), i); let y = ld(Y.0.as_ptr(), i); let z = ld(Z.0.as_ptr(), i);
            let fx = f32x4_mul(c(14.0), vpsin(f32x4_add(f32x4_add(f32x4_mul(y, c(0.021)), c(t * 0.7)), f32x4_mul(c(1.3), vpsin(f32x4_add(f32x4_mul(x, c(0.013)), f32x4_mul(z, c(0.4))))))));
            let fy = f32x4_add(c(6.0), f32x4_mul(c(9.0), vpsin(f32x4_add(f32x4_sub(f32x4_mul(x, c(0.017)), c(t * 0.5)), f32x4_mul(c(0.9), vpsin(f32x4_add(f32x4_mul(y, c(0.011)), f32x4_mul(z, c(0.3)))))))));
            let ovx = ld(VX.0.as_ptr(), i); let ovy = ld(VY.0.as_ptr(), i);
            let mut vx = f32x4_add(ovx, f32x4_mul(f32x4_sub(fx, ovx), k18));
            let mut vy = f32x4_add(ovy, f32x4_mul(f32x4_sub(fy, ovy), k18));
            let mut k = 0;
            while k < nob {
                let ox = c(OBST[k * 4]); let oy = c(OBST[k * 4 + 1]); let r = OBST[k * 4 + 2]; let s = OBST[k * 4 + 3];
                let r24 = c(r * r * 4.0);
                let dx = f32x4_sub(x, ox); let dy = f32x4_sub(y, oy);
                let d2 = f32x4_add(f32x4_add(f32x4_mul(dx, dx), f32x4_mul(dy, dy)), c(1.0));
                let m = f32x4_max(f32x4_div(f32x4_sub(r24, d2), r24), c(0.0)); // zero outside the radius
                let inv = f32x4_div(f32x4_mul(m, c(s)), d2);
                let kd = c(dt * 60.0);
                vx = f32x4_add(vx, f32x4_mul(f32x4_mul(dx, inv), kd));
                vy = f32x4_add(vy, f32x4_mul(f32x4_mul(dy, inv), kd));
                k += 1;
            }
            let dtv = c(dt);
            let mut nx = f32x4_add(x, f32x4_mul(vx, dtv)); let mut ny = f32x4_add(y, f32x4_mul(vy, dtv)); let nz = f32x4_add(z, f32x4_mul(ld(VZ.0.as_ptr(), i), dtv));
            // wrap (single period is enough for the speeds used)
            nx = f32x4_sub(nx, f32x4_mul(c(w), f32x4_convert_i32x4(v128_and(f32x4_gt(nx, c(w)), i32x4_splat(1)))));
            nx = f32x4_add(nx, f32x4_mul(c(w), f32x4_convert_i32x4(v128_and(f32x4_lt(nx, c(0.0)), i32x4_splat(1)))));
            ny = f32x4_sub(ny, f32x4_mul(c(h), f32x4_convert_i32x4(v128_and(f32x4_gt(ny, c(h)), i32x4_splat(1)))));
            ny = f32x4_add(ny, f32x4_mul(c(h), f32x4_convert_i32x4(v128_and(f32x4_lt(ny, c(0.0)), i32x4_splat(1)))));
            st(X.0.as_mut_ptr(), i, nx); st(Y.0.as_mut_ptr(), i, ny); st(Z.0.as_mut_ptr(), i, nz); st(VX.0.as_mut_ptr(), i, vx); st(VY.0.as_mut_ptr(), i, vy);
            st(ROT.0.as_mut_ptr(), i, f32x4_add(ld(ROT.0.as_ptr(), i), f32x4_mul(ld(SPIN.0.as_ptr(), i), dtv)));
            i += 4;
        }
        while i < n { super::step_one(i, dt, t, w, h, nob); i += 1; }
    }
}
#[cfg(target_feature = "simd128")]
#[no_mangle]
pub extern "C" fn step(n: u32, dt: f32, t: f32, w: f32, h: f32, nob: u32) { unsafe { simd::step(n as usize, dt, t, w, h, nob as usize) } }

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }
