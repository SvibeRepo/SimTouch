//! Radius on Turb Size B/W axis → theme level. Recovers turb size tone.

pub fn compute(radii: &[f32], n: usize, fallback_radius: f32, min_scale: f32, max_scale: f32, out: &mut [f32]) {
    let span = max_scale - min_scale;
    if !(span.abs() > 1e-8) {
        for i in 0..n {
            out[i] = 0.5;
        }
        return;
    }
    let fallback = if fallback_radius > 0.0 {
        fallback_radius
    } else {
        0.01
    };
    for i in 0..n {
        let r = if radii[i] > 0.0 { radii[i] } else { fallback };
        let tone = (r - min_scale) / span;
        out[i] = tone.clamp(0.0, 1.0);
    }
}
