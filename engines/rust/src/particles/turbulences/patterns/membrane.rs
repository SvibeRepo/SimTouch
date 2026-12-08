use crate::config::params::Params;

use super::worley::{foam_value, stipple_value, worley};

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Pattern 18. Foam walls plus interior stipple.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, p: &Params, time: f32) -> f32 {
    let w = worley(x, y, cx, cy, freq, time, p.turb_speed, true);
    let foam = foam_value(w.f1, w.f2, w.cell_size);
    let dots = stipple_value(w.f1, w.cell_size, w.hash);
    let interior = smoothstep(-0.6, 0.2, foam);
    let dots01 = (dots + 1.0) * 0.5;
    let foam01 = (foam + 1.0) * 0.5;
    let mixed = foam01 * (1.0 - 0.55 * interior) + dots01 * 0.55 * interior;
    mixed * 2.0 - 1.0
}
