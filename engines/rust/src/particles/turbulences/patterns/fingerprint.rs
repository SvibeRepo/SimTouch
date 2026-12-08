use crate::config::params::Params;

use super::ridges::ridges;
use super::worley::{stipple_value, worley};

/// Pattern 20. Spiral ridges with a stipple core.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, p: &Params, time: f32) -> f32 {
    let dx = x - cx;
    let dy = y - cy;
    let r = (dx * dx + dy * dy).sqrt();
    let ridge = ridges(x, y, freq, 1.0);
    if r < 0.12 {
        let w = worley(x, y, cx, cy, freq * 2.5, time, p.turb_speed, false);
        let dots = stipple_value(w.f1, w.cell_size, w.hash);
        let t = r / 0.12;
        ridge * t + dots * (1.0 - t)
    } else {
        ridge
    }
}
