//! Gravity. Nonzero components = on (ledger §2).
//! Mode: none | buoyancy | weights (see `gravity_mode`).

use crate::config::params::gravity_mode;

/// Apply gravity_x / gravity_y to velocity. Gate: return when |gx| + |gy| <= 1e-6.
///
/// - `none`: uniform `v += g * dt`
/// - `buoyancy`: `v += g * (s² - 1) * dt` with `s = radius / particle_radius`
/// - `weights`: `v += g * s² * dt`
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
    let r0 = particle_radius.max(1e-8);
    for i in 0..n {
        let r = radii[i].max(1e-8);
        let s = r / r0;
        let s2 = s * s;
        let factor = if mode == gravity_mode::BUOYANCY {
            s2 - 1.0
        } else {
            // weights (and any other non-none)
            s2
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
    fn buoyancy_zero_at_p_size() {
        let mut vx = [0.0f32];
        let mut vy = [0.0f32];
        let radii = [0.01f32];
        apply(
            &mut vx,
            &mut vy,
            1,
            0.0,
            -2.0,
            0.1,
            gravity_mode::BUOYANCY,
            &radii,
            0.01,
        );
        assert!(vy[0].abs() < 1e-6, "neutral at P-Size, got {}", vy[0]);
    }

    #[test]
    fn buoyancy_small_rises_against_down_gravity() {
        let mut vx = [0.0f32];
        let mut vy = [0.0f32];
        let radii = [0.005f32]; // half P-Size → s²=0.25 → factor=-0.75
        apply(
            &mut vx,
            &mut vy,
            1,
            0.0,
            -2.0,
            0.1,
            gravity_mode::BUOYANCY,
            &radii,
            0.01,
        );
        // g_y * factor * dt = -2 * -0.75 * 0.1 = +0.15
        assert!(vy[0] > 0.0, "small should rise, got {}", vy[0]);
        assert!((vy[0] - 0.15).abs() < 1e-5);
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
    }
}
