use crate::config::params::Params;

use super::ridges::ridges;

/// Pattern 19. Fat organic tubes from warped sine ridges.
pub(crate) fn value(x: f32, y: f32, _cx: f32, _cy: f32, freq: f32, _p: &Params, _time: f32) -> f32 {
    ridges(x, y, freq, 0.0)
}
