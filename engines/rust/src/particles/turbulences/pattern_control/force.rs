use crate::config::params::{pattern, Params};
use super::phase::apply_phase;
use crate::particles::turbulences::patterns::spline;
use crate::particles::turbulences::turbulence_manager::{
    bilinear_sample, pattern_value, process_xy, sample_analytic, FIELD_N,
};

/// Min half-life in steps at T-Decay = 1. Same as JS/C++.
pub const DECAY_HALF_LIFE_TICKS_MIN: f32 = 2.0;

/// T-Decay amount 0..1 → per-step velocity multiply (no dt / TimeStep).
/// amount 0 = none; 1 = half speed in `DECAY_HALF_LIFE_TICKS_MIN` steps.
/// Formula: `mult = 0.5^(amount / N_min)`. Same as JS/C++.
pub fn decay_mult(amount: f32) -> f32 {
    let a = amount.clamp(0.0, 1.0);
    if !(a > 0.0) {
        return 1.0;
    }
    let half_life_ticks = DECAY_HALF_LIFE_TICKS_MIN / a;
    0.5f32.powf(1.0 / half_life_ticks)
}

pub fn sample_force(
    field: &[f32],
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    dt: f32,
    p: &Params,
    time: f32,
    rotation: f32,
    bias_x: f32,
    bias_y: f32,
) -> (f32, f32, f32, bool) {
    let active = p.turb_affect_position
        || p.turb_affect_populate
        || p.turb_scale_field
        || p.turb_affect_scale
        || (p.turb_affect_swurl && p.turb_swurl > 0.0);
    if !active {
        return (vx, vy, 0.0, false);
    }
    // Contrast, pull, and separation live inside the blur ring. With blur at 0,
    // JavaScript `noise2D` returns the phase sample and never those passes.
    let analytic = p.turb_blur == 0.0;
    let sample = |sx: f32, sy: f32| {
        if analytic {
            sample_analytic(p, sx, sy, time, rotation, bias_x, bias_y)
        } else {
            bilinear_sample(field, FIELD_N, sx, sy)
        }
    };
    // T-Decay amount → tick half-life (0 = none, 1 = DECAY_HALF_LIFE_TICKS_MIN).
    // T-Decay B/W hard-gates black/white; 0 applies everywhere.
    let amount = p.turb_decay.clamp(0.0, 1.0);
    let mult = decay_mult(amount);
    let mut nvx = vx;
    let mut nvy = vy;
    if amount > 0.0 && mult < 1.0 {
        let apply = if p.turb_decay_sign == 0.0 {
            true
        } else {
            let on_white = sample(x, y) > 0.0;
            if p.turb_decay_sign > 0.0 {
                on_white
            } else {
                !on_white
            }
        };
        if apply {
            nvx = vx * mult;
            nvy = vy * mult;
        }
    }
    if p.turb_strength.abs() < 0.001
        && p.turb_field_strength.abs() < 0.001
        && !p.turb_affect_scale
        && !(p.turb_affect_swurl && p.turb_swurl > 0.0)
    {
        return (nvx, nvy, 0.0, false);
    }
    if (p.turb_affect_position || p.turb_affect_populate)
        && (p.turb_dir_x != 0.0 || p.turb_dir_y != 0.0)
    {
        nvx += p.turb_dir_x * p.turb_strength * dt;
        nvy += p.turb_dir_y * p.turb_strength * dt;
    }
    let n1 = sample(x, y);
    // Fill's picture is flat, so its slope is only the outline. T-Pos B/W
    // (signed pull) follows a wide version of that same raw value after phase.
    // Size and scale field keep the crisp sample in `n1`.
    let fill_pull = p.turb_pattern == pattern::SPLINE;
    let pull_at = |sx: f32, sy: f32| {
        if fill_pull {
            let (px, py, _, _) = process_xy(sx, sy, p, time, rotation, bias_x, bias_y);
            if let Some(raw) = spline::pull_raw(px, py) {
                return apply_phase(raw, p, time);
            }
        }
        sample(sx, sy)
    };
    // Pull follows the gradient, then normalizes it, so a shallow slope shoves
    // as hard as a ring. Classic Drop's folded surface is that slope. Steer
    // only where a ripple is present. Reshape stays off, so the slider does
    // not repaint the rings.
    let pull_force = p.turb_pull;
    let on_ripple = p.turb_pattern != pattern::CLASSIC_DROP || {
        let (px, py, cx, cy) = process_xy(x, y, p, time, rotation, bias_x, bias_y);
        pattern_value(p.turb_pattern, px, py, cx, cy, p, time) > 0.08
    };
    // Position and Populate are exclusive in the UI. If both leak on, Populate wins.
    let run_populate = p.turb_affect_populate && pull_force != 0.0;
    let run_position = !p.turb_affect_populate && p.turb_affect_position && pull_force != 0.0 && on_ripple;
    let on_white = if p.turb_affect_populate {
        if fill_pull {
            let (px, py, _, _) = process_xy(x, y, p, time, rotation, bias_x, bias_y);
            match spline::fill_inside(px, py) {
                Some(inside) => inside,
                None => n1 > 0.0,
            }
        } else {
            n1 > 0.0
        }
    } else {
        false
    };
    if run_populate || run_position {
        // Match the JS epsilon so soft grids still produce usable gradients.
        let eps = 0.01;
        let here = pull_at(x, y);
        let gx = (pull_at(x + eps, y) - here) / eps;
        let gy = (pull_at(x, y + eps) - here) / eps;
        let mag = (gx * gx + gy * gy).sqrt();
        if mag > 1e-5 {
            let apply = if run_populate {
                if pull_force > 0.0 {
                    !on_white
                } else {
                    on_white
                }
            } else {
                true
            };
            if apply {
                let mut nx = gx / mag;
                let mut ny = gy / mag;
                // Positive follows the gradient (toward white). Any negative
                // value pushes away from white. Strength stays |pull|.
                if pull_force < 0.0 {
                    nx = -nx;
                    ny = -ny;
                }
                let strength = pull_force.abs() * p.turb_strength;
                nvx += nx * strength * dt;
                nvy += ny * strength * dt;
            }
        }
    }
    if p.turb_affect_swurl
        && p.turb_swurl > 0.0
        && super::swurl::swurl_applies(n1 > 0.0, p.turb_swurl_sign)
    {
        let (sx, sy) = super::swurl::swurl(
            nvx,
            nvy,
            x,
            y,
            time,
            dt,
            p.turb_swurl,
            p.turb_swurl_size,
        );
        nvx = sx;
        nvy = sy;
    }
    if p.turb_scale_field {
        // T-Field B/W 0 lifts both extremes. Any other value is the signed
        // gain: + white faster / black slower, − the reverse, magnitude kept.
        let t = ((n1 + 1.0) * 0.5).clamp(0.0, 1.0);
        let dev = t - 0.5;
        let shaped = if p.turb_field_sign == 0.0 {
            dev.abs()
        } else {
            dev * p.turb_field_sign
        };
        let factor = 1.0 + shaped * p.turb_field_strength * 0.1;
        nvx *= factor;
        nvy *= factor;
    }
    (nvx, nvy, n1, on_white)
}

/// Black-end size is `min_scale` (T-Size B), white-end is `max_scale`
/// (T-Size W); white may be smaller than black. Noise is about `[-1, 1]`;
/// tone is noise clamped to `0..1` so negatives stay on black. Size is
/// `black + tone * (white - black)` with no reordering of the two sliders.
pub fn radius_from_noise(noise: f32, min_scale: f32, max_scale: f32) -> f32 {
    let tone = noise.clamp(0.0, 1.0);
    min_scale + tone * (max_scale - min_scale)
}

/// Stronger Size smooth than the 0.02 floor. Same as JavaScript/C++.
pub const SIZE_SMOOTH_MUL: f32 = 3.0;

/// Half-life in ticks at T-Size Smooth = 1. Same as JavaScript/C++.
pub fn size_smooth_half_life_ticks_max() -> f32 {
    let min_rate = 0.02 / SIZE_SMOOTH_MUL;
    0.5f32.ln() / (1.0 - min_rate).ln()
}

/// Temporal Size smooth. `size_smooth` 0 snaps.
/// Half-life in ticks is linear in the slider; 1 matches minRate 0.02 / SIZE_SMOOTH_MUL.
/// Same mapping on JavaScript and C++.
pub fn smooth_radius(current: f32, target: f32, size_smooth: f32) -> f32 {
    if size_smooth <= 0.0 {
        return target;
    }
    let s = size_smooth.clamp(0.0, 1.0);
    let half_life_ticks = s * size_smooth_half_life_ticks_max();
    let keep = 0.5f32.powf(1.0 / half_life_ticks);
    current + (target - current) * (1.0 - keep)
}

/// Short-range separate for on-white particles. Gain is 0.25 of T-Pos Sens.
/// `on_white` is the mask from `sample_force` — no second field sample.
pub fn populate_spread(
    x: &[f32],
    y: &[f32],
    vx: &mut [f32],
    vy: &mut [f32],
    on_white: &[bool],
    count: usize,
    dt: f32,
    strength: f32,
    particle_radius: f32,
) {
    if count < 2 || on_white.len() < count {
        return;
    }
    let gain = strength.abs() * 0.25 * dt;
    if gain < 1e-8 {
        return;
    }
    let range = (particle_radius * 2.5).max(1e-4);
    let range2 = range * range;
    let grid_n = ((1.0 / range).ceil() as usize).clamp(8, 48);
    let mut bins: Vec<Vec<usize>> = vec![Vec::new(); grid_n * grid_n];
    for i in 0..count {
        if !on_white[i] {
            continue;
        }
        let cx = ((x[i] * grid_n as f32).floor() as isize).clamp(0, grid_n as isize - 1) as usize;
        let cy = ((y[i] * grid_n as f32).floor() as isize).clamp(0, grid_n as isize - 1) as usize;
        bins[cy * grid_n + cx].push(i);
    }
    for cy in 0..grid_n {
        for cx in 0..grid_n {
            let cell_a = cy * grid_n + cx;
            if bins[cell_a].is_empty() {
                continue;
            }
            for ny in cy..=(cy + 1).min(grid_n - 1) {
                let nx0 = if ny == cy { cx } else { cx.saturating_sub(1) };
                for nx in nx0..=(cx + 1).min(grid_n - 1) {
                    let cell_b = ny * grid_n + nx;
                    if bins[cell_b].is_empty() {
                        continue;
                    }
                    let same = cell_a == cell_b;
                    for (ai, &i) in bins[cell_a].iter().enumerate() {
                        let bj0 = if same { ai + 1 } else { 0 };
                        for &j in bins[cell_b].iter().skip(bj0) {
                            let dx = x[j] - x[i];
                            let dy = y[j] - y[i];
                            let d2 = dx * dx + dy * dy;
                            if d2 < 1e-12 || d2 > range2 {
                                continue;
                            }
                            let d = d2.sqrt();
                            let push = (1.0 - d / range) * gain;
                            let nxv = dx / d;
                            let nyv = dy / d;
                            vx[i] -= nxv * push;
                            vy[i] -= nyv * push;
                            vx[j] += nxv * push;
                            vy[j] += nyv * push;
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod smooth_radius_tests {
    use super::smooth_radius;

    #[test]
    fn size_smooth_zero_snaps() {
        assert!((smooth_radius(0.01, 0.03, 0.0) - 0.03).abs() < 1e-6);
        assert!((smooth_radius(0.01, 0.03, -1.0) - 0.03).abs() < 1e-6);
    }

    fn ticks_to_half(size_smooth: f32) -> u32 {
        let mut radius = 0.0;
        let target = 1.0;
        let mut ticks = 0;
        while target - radius > 0.5 && ticks < 10000 {
            radius = smooth_radius(radius, target, size_smooth);
            ticks += 1;
        }
        ticks
    }

    #[test]
    fn size_smooth_mid_moves_without_overshoot() {
        let target = 0.03;
        let mut r = 0.008;
        for _ in 0..8 {
            let next = smooth_radius(r, target, 0.5);
            assert!(next > r);
            assert!(next <= target + 1e-6);
            r = next;
        }
    }

    #[test]
    fn size_smooth_half_life_is_linear_in_the_slider() {
        let half_at_one = ticks_to_half(1.0);
        let half_at_mid = ticks_to_half(0.5);
        let half_at_quarter = ticks_to_half(0.25);
        assert!(half_at_one > 80, "full smooth half-life {half_at_one}");
        assert!(
            (half_at_mid * 2).abs_diff(half_at_one) <= 2,
            "mid {half_at_mid} vs half of {half_at_one}"
        );
        assert!(
            (half_at_quarter * 4).abs_diff(half_at_one) <= 2,
            "quarter {half_at_quarter} vs quarter of {half_at_one}"
        );
    }

    #[test]
    fn size_smooth_one_uses_min_rate() {
        let next = smooth_radius(0.0, 1.0, 1.0);
        assert!((next - 0.02 / super::SIZE_SMOOTH_MUL).abs() < 1e-6);
    }
}
