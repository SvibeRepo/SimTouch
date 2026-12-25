//! Gravity. Nonzero components = on (ledger §2).
//! Mode: none | buoyancy | weights (see `gravity_mode`).

use crate::config::params::gravity_mode;

/// Gravity size curve. Mass stays s².
pub const GRAVITY_SIZE_POWER: f32 = 1.5;
pub const MASS_POWER: i32 = 2;

/// Golden-ratio hash so neighbor phases stay apart.
pub const SIZE_PHASE_GOLDEN: f32 = 0.6180339887;
/// G-Cycle 1 is a 4 s grow/shrink period.
pub const SIZE_CYCLE_PERIOD: f32 = 4.0;

pub fn hashed_size_phase(i: usize) -> f32 {
    let x = i as f32 * SIZE_PHASE_GOLDEN;
    (x - x.floor()) * std::f32::consts::TAU
}

pub fn fill_hashed_size_phase(phases: &mut [f32], n: usize) {
    let count = n.min(phases.len());
    for i in 0..count {
        phases[i] = hashed_size_phase(i);
    }
}

/// Write per-particle radii for the buoyancy size cycle.
/// Returns the next cycle_time. G-Cycle 0 freezes radii and the clock.
pub fn apply_size_cycle(
    radii: &mut [f32],
    phases: &[f32],
    n: usize,
    dt: f32,
    cycle_speed: f32,
    cycle_spread: f32,
    cycle_time: f32,
    particle_radius: f32,
    min_scale: f32,
    max_scale: f32,
    mode: u8,
    size_on: bool,
) -> f32 {
    let speed = cycle_speed.clamp(0.0, 1.0);
    if mode != gravity_mode::BUOYANCY || size_on || n == 0 || radii.is_empty() {
        return cycle_time;
    }
    if speed <= 0.0 {
        return cycle_time;
    }
    let spread = cycle_spread.clamp(0.0, 1.0);
    let p_size = particle_radius.max(1e-8);
    let lo = p_size + (min_scale - p_size) * spread;
    let hi = p_size + (max_scale - p_size) * spread;
    let a = lo.min(hi);
    let b = lo.max(hi);
    let span = b - a;
    let count = n.min(radii.len());
    let time = cycle_time + speed * (std::f32::consts::TAU / SIZE_CYCLE_PERIOD) * dt;
    for i in 0..count {
        let phase = if i < phases.len() {
            phases[i]
        } else {
            hashed_size_phase(i)
        };
        let u = 0.5 + 0.5 * (phase + time).sin();
        radii[i] = a + span * u;
    }
    time
}

/// Live mean radius. Missing buffer falls back to P-Size.
pub fn mean_radius(radii: &[f32], n: usize, fallback: f32) -> f32 {
    let r0 = fallback.max(1e-8);
    if n == 0 || radii.is_empty() {
        return r0;
    }
    let count = n.min(radii.len());
    if count == 0 {
        return r0;
    }
    let mut sum = 0.0f32;
    for i in 0..count {
        sum += radii[i].max(1e-8);
    }
    (sum / count as f32).max(1e-8)
}

/// Apply gravity_x / gravity_y to velocity. Gate: return when |gx| + |gy| <= 1e-6.
///
/// - `none`: uniform `v += g * dt`
/// - `buoyancy`: `v += g * (q - mean(q)) * dt` with `s = radius / live mean`, `q = s^1.5`
/// - `weights`: `v += g * q * dt`
pub fn apply(
    vx: &mut [f32],
    vy: &mut [f32],
    count: usize,
    gravity_x: f32,
    gravity_y: f32,
    dt: f32,
    mode: u8,
    radii: &[f32],
    particle_radius: f32,
) {
    if (gravity_x.abs() + gravity_y.abs()) <= 1e-6 {
        return;
    }
    let n = count.min(vx.len()).min(vy.len());
    if mode == gravity_mode::NONE || radii.len() < n {
        for i in 0..n {
            vx[i] += gravity_x * dt;
            vy[i] += gravity_y * dt;
        }
        return;
    }
    let r_n = mean_radius(radii, n, particle_radius);
    let mut mean_q = 1.0f32;
    if mode == gravity_mode::BUOYANCY && n > 0 {
        let mut sum_q = 0.0f32;
        for i in 0..n {
            let r = radii[i].max(1e-8);
            sum_q += (r / r_n).powf(GRAVITY_SIZE_POWER);
        }
        mean_q = sum_q / n as f32;
    }
    for i in 0..n {
        let r = radii[i].max(1e-8);
        let s = r / r_n;
        let q = s.powf(GRAVITY_SIZE_POWER);
        let factor = if mode == gravity_mode::BUOYANCY {
            q - mean_q
        } else {
            // weights (and any other non-none)
            q
        };
        vx[i] += gravity_x * factor * dt;
        vy[i] += gravity_y * factor * dt;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn none_is_uniform() {
        let mut vx = [0.0f32, 0.0];
        let mut vy = [0.0f32, 0.0];
        let radii = [0.01f32, 0.02];
        apply(
            &mut vx,
            &mut vy,
            2,
            0.0,
            -1.0,
            0.1,
            gravity_mode::NONE,
            &radii,
            0.01,
        );
        assert!((vy[0] - (-0.1)).abs() < 1e-6);
        assert!((vy[1] - (-0.1)).abs() < 1e-6);
    }

    #[test]
    fn buoyancy_zero_at_live_mean_not_p_size() {
        let mut vx = [0.0f32, 0.0];
        let mut vy = [0.0f32, 0.0];
        // Both radii 0.02, P-Size 0.01. Live mean is the neutral.
        let radii = [0.02f32, 0.02];
        apply(
            &mut vx,
            &mut vy,
            2,
            0.0,
            -2.0,
            0.1,
            gravity_mode::BUOYANCY,
            &radii,
            0.01,
        );
        assert!(vy[0].abs() < 1e-6, "neutral at live mean, got {}", vy[0]);
        assert!(vy[1].abs() < 1e-6, "neutral at live mean, got {}", vy[1]);
    }

    #[test]
    fn buoyancy_small_rises_against_down_gravity() {
        let mut vx = [0.0f32, 0.0];
        let mut vy = [0.0f32, 0.0];
        let radii = [0.005f32, 0.015]; // mean 0.01; small s=0.5, q=0.5^1.5
        apply(
            &mut vx,
            &mut vy,
            2,
            0.0,
            -2.0,
            0.1,
            gravity_mode::BUOYANCY,
            &radii,
            0.01,
        );
        let q0 = 0.5f32.powf(1.5);
        let q1 = 1.5f32.powf(1.5);
        let mean_q = (q0 + q1) / 2.0;
        let expect_small = -2.0 * (q0 - mean_q) * 0.1;
        assert!(vy[0] > 0.0, "small should rise, got {}", vy[0]);
        assert!((vy[0] - expect_small).abs() < 1e-5);
        assert!(vy[1] < 0.0, "large should sink, got {}", vy[1]);
        assert!(
            (vy[0] + vy[1]).abs() < 1e-5,
            "net buoyancy should hover, sum={}",
            vy[0] + vy[1]
        );
    }

    #[test]
    fn buoyancy_net_force_zero_on_uneven_spread() {
        let mut vx = [0.0f32, 0.0, 0.0];
        let mut vy = [0.0f32, 0.0, 0.0];
        let radii = [0.006f32, 0.011, 0.02];
        apply(
            &mut vx,
            &mut vy,
            3,
            0.0,
            -1.5,
            0.1,
            gravity_mode::BUOYANCY,
            &radii,
            0.01,
        );
        let sum = vy[0] + vy[1] + vy[2];
        assert!(sum.abs() < 1e-5, "sum vy {sum}");
    }

    #[test]
    fn weights_same_sign_as_g() {
        let mut vx = [0.0f32, 0.0];
        let mut vy = [0.0f32, 0.0];
        let radii = [0.005f32, 0.02];
        apply(
            &mut vx,
            &mut vy,
            2,
            0.0,
            -1.0,
            0.1,
            gravity_mode::WEIGHTS,
            &radii,
            0.01,
        );
        assert!(vy[0] < 0.0 && vy[1] < 0.0);
        assert!(vy[1].abs() > vy[0].abs(), "bigger should fall harder");
        let mean = (0.005f32 + 0.02) / 2.0;
        let q_small = (0.005f32 / mean).powf(1.5);
        assert!((vy[0] - (-1.0 * q_small * 0.1)).abs() < 1e-5);
    }

    #[test]
    fn size_cycle_spread_zero_writes_p_size() {
        let mut radii = [0.02f32, 0.03];
        let phases = [hashed_size_phase(0), hashed_size_phase(1)];
        apply_size_cycle(
            &mut radii,
            &phases,
            2,
            0.1,
            0.5,
            0.0,
            0.0,
            0.01,
            0.007,
            0.03,
            gravity_mode::BUOYANCY,
            false,
        );
        assert!((radii[0] - 0.01).abs() < 1e-6);
        assert!((radii[1] - 0.01).abs() < 1e-6);
    }

    #[test]
    fn size_cycle_spread_one_stays_inside_t_size() {
        let mut radii = [0.0f32, 0.0];
        let phases = [hashed_size_phase(0), hashed_size_phase(1)];
        apply_size_cycle(
            &mut radii,
            &phases,
            2,
            0.2,
            1.0,
            1.0,
            0.4,
            0.017,
            0.007,
            0.03,
            gravity_mode::BUOYANCY,
            false,
        );
        for r in radii {
            assert!(r >= 0.007 - 1e-6 && r <= 0.03 + 1e-6, "{r}");
        }
    }

    #[test]
    fn size_cycle_speed_zero_leaves_radii() {
        let mut radii = [0.012f32, 0.018];
        let phases = [0.1f32, 1.2];
        let next = apply_size_cycle(
            &mut radii,
            &phases,
            2,
            0.1,
            0.0,
            1.0,
            1.5,
            0.01,
            0.007,
            0.03,
            gravity_mode::BUOYANCY,
            false,
        );
        assert!((next - 1.5).abs() < 1e-6);
        assert!((radii[0] - 0.012).abs() < 1e-6);
        assert!((radii[1] - 0.018).abs() < 1e-6);
    }

    #[test]
    fn size_cycle_hashes_differ() {
        assert!((hashed_size_phase(0) - hashed_size_phase(1)).abs() > 1e-3);
    }
}
