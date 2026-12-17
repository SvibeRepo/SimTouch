//! Radius on Turb Size B/W axis → theme level, then Sensitivity contrast.
//! Slider 0.5 is the straight map. 0 flattens to mid gray. 1 clips the outer
//! quarters of the B–W span. The midpoint stays 0.5 at every slider position.
//! `max_density` is the engine divisor (12 at slider 0, 0.1 at slider 1).

const DIVISOR_DIM: f32 = 12.0;
const DIVISOR_BRIGHT: f32 = 0.1;

fn sensitivity_gain(max_density: f32) -> f32 {
    let m = if max_density.is_finite() {
        max_density.clamp(DIVISOR_BRIGHT, DIVISOR_DIM)
    } else {
        DIVISOR_DIM
    };
    (DIVISOR_DIM - m) / (DIVISOR_DIM - DIVISOR_BRIGHT)
}

fn size_contrast(tone: f32, gain: f32) -> f32 {
    let g = if gain.is_finite() {
        gain.clamp(0.0, 1.0)
    } else {
        0.5
    };
    let amount = g * 2.0;
    (0.5 + (tone - 0.5) * amount).clamp(0.0, 1.0)
}

pub fn compute(
    radii: &[f32],
    n: usize,
    fallback_radius: f32,
    min_scale: f32,
    max_scale: f32,
    max_density: f32,
    out: &mut [f32],
) {
    let span = max_scale - min_scale;
    if !(span.abs() > 1e-8) {
        for i in 0..n {
            out[i] = 0.5;
        }
        return;
    }
    let gain = sensitivity_gain(max_density);
    let fallback = if fallback_radius > 0.0 {
        fallback_radius
    } else {
        0.01
    };
    for i in 0..n {
        let r = if radii[i] > 0.0 { radii[i] } else { fallback };
        let tone = ((r - min_scale) / span).clamp(0.0, 1.0);
        out[i] = size_contrast(tone, gain);
    }
}
