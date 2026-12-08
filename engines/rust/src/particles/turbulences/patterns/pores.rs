use crate::config::params::Params;

use super::worley::{pores_value, worley};

/// Pattern 16. Soft blobs from inverted Worley F1.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, p: &Params, time: f32) -> f32 {
    let w = worley(x, y, cx, cy, freq, time, p.turb_speed, false);
    pores_value(w.f1, w.cell_size)
}
