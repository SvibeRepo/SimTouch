//! Shared warped sine ridges. Not a menu pattern.

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Fat organic tubes: two warp octaves, then a wide dark ridge.
pub(crate) fn ridges(x: f32, y: f32, freq: f32, spiral_mix: f32) -> f32 {
    let f = freq.max(0.25);
    let mut u = x * f;
    let mut v = y * f;
    u += 0.55 * v.mul_add(1.7, 0.0).sin();
    v += 0.55 * u.mul_add(1.3, 0.0).sin();
    u += 0.28 * (v * 3.1 + 1.2).sin();
    if spiral_mix != 0.0 {
        let angle = (y - 0.5).atan2(x - 0.5);
        u += spiral_mix * angle * 0.15 * f;
    }
    let wave = (u * std::f32::consts::PI).sin();
    let band = 1.0 - smoothstep(0.0, 0.45, wave.abs());
    1.0 - 2.0 * band
}
