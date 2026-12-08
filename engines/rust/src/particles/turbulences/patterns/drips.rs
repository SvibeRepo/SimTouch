use crate::config::params::Params;

/// Pattern 22. Angular gates stretched outward along radius.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    let dx = x - cx;
    let dy = y - cy;
    let r = (dx * dx + dy * dy).sqrt();
    let angle = dy.atan2(dx);
    let n = (freq * 4.0).round().max(3.0);
    let gate = (n * angle).cos().max(0.0);
    let hang = (r * freq * std::f32::consts::PI * 2.2).sin();
    (gate * 2.0 - 1.0) * (0.35 + 0.65 * hang.abs())
}
