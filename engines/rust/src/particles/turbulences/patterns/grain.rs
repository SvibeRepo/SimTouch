use crate::config::params::Params;

/// Pattern 23. Short strokes stretched on one axis.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    let f = freq.max(0.25);
    let u = (x - cx) * f * 14.0;
    let v = (y - cy) * f * 3.5;
    let stroke = (u + 0.35 * (v * 2.1).sin()).cos();
    let cross = (v * 1.7).cos();
    stroke * (0.65 + 0.35 * cross)
}
