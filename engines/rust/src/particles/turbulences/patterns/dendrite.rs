use crate::config::params::Params;

use super::worley::{stipple_value, worley};

/// Pattern 25. Branching radial ridges plus outer stipple.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, p: &Params, time: f32) -> f32 {
    let dx = x - cx;
    let dy = y - cy;
    let r = (dx * dx + dy * dy).sqrt();
    let angle = dy.atan2(dx);
    let base = (freq * 3.0).round().max(3.0);
    let branches = base + (r * freq * 8.0).floor();
    let ridge = (branches * angle + r * freq * 6.0).cos();
    let tube = 1.0 - (ridge.abs() / 0.55).min(1.0);
    let core = (1.0 - 2.0 * tube) * (r * 5.0).min(1.0);
    if r > 0.22 {
        let w = worley(x, y, cx, cy, freq * 2.0, time, p.turb_speed, false);
        let dots = stipple_value(w.f1, w.cell_size, w.hash);
        let t = ((r - 0.22) / 0.18).min(1.0);
        core * (1.0 - t) + dots * t
    } else {
        core
    }
}
