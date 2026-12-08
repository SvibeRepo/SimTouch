use crate::config::params::Params;

/// Pattern 26. Product of sines — Chladni-like nodal lines.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    let f = freq.max(0.25);
    let u = (x - cx) * f * std::f32::consts::PI * 2.0;
    let v = (y - cy) * f * std::f32::consts::PI * 2.0;
    let a = (u * 2.0).sin() * (v * 3.0).sin();
    let b = (u * 3.0).sin() * (v * 2.0).sin();
    let c = (u * 4.0 + v).sin() * (v * 4.0 - u).sin() * 0.5;
    (a + b + c).clamp(-1.0, 1.0)
}
