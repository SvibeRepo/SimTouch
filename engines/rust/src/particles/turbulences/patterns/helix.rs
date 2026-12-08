use crate::config::params::Params;

/// Pattern 24. Dots along an Archimedean spiral.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    let dx = x - cx;
    let dy = y - cy;
    let r = (dx * dx + dy * dy).sqrt();
    let angle = dy.atan2(dx);
    let turns = (freq * 2.0).max(2.0);
    let a = 0.45 / (turns * std::f32::consts::PI * 2.0);
    let theta = angle + std::f32::consts::PI;
    let k = (r / (a * std::f32::consts::PI * 2.0) - theta / (std::f32::consts::PI * 2.0))
        .max(0.0)
        .round();
    let target_r = a * (theta + std::f32::consts::PI * 2.0 * k);
    let arm_dist = (r - target_r).abs();
    let along = (angle * turns * 6.0).sin();
    let peak = (1.0 - arm_dist / 0.035).max(0.0);
    let beads = peak * peak * (0.5 + 0.5 * along);
    beads * 2.0 - 1.0
}
