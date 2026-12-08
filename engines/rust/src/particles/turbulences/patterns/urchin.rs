use crate::config::params::Params;

/// Pattern 21. Radial angular spikes.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    let dx = x - cx;
    let dy = y - cy;
    let r = (dx * dx + dy * dy).sqrt();
    let angle = dy.atan2(dx);
    let n = (freq * 4.0).round().max(3.0);
    let spokes = (n * angle).cos();
    let envelope = (r * 4.0).min(1.0);
    spokes * envelope
}
