//! Cheap hash-noise curl. Same stem as JavaScript and C++.

const EPS: f32 = 0.01;
const DEFAULT_SIZE: f32 = 0.2;
/// Slider 10 matches the old slider 5. Same as JavaScript.
const GAIN_SCALE: f32 = 0.5;

fn hash2(ix: i32, iy: i32) -> f32 {
    let mut n = ix
        .wrapping_mul(374761393)
        .wrapping_add(iy.wrapping_mul(668265263));
    n ^= ((n as u32) >> 13) as i32;
    n = n.wrapping_mul(1274126177);
    let u = (n as u32) ^ ((n as u32) >> 16);
    (u as f32) / 4294967296.0
}

fn fade(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}

fn value_noise(x: f32, y: f32) -> f32 {
    let x0 = x.floor();
    let y0 = y.floor();
    let tx = fade(x - x0);
    let ty = fade(y - y0);
    let ix = x0 as i32;
    let iy = y0 as i32;
    let a = hash2(ix, iy);
    let b = hash2(ix + 1, iy);
    let c = hash2(ix, iy + 1);
    let d = hash2(ix + 1, iy + 1);
    let u = a + (b - a) * tx;
    let v = c + (d - c) * tx;
    u + (v - u) * ty
}

fn sample(x: f32, y: f32, size: f32, time: f32) -> f32 {
    let inv = 1.0 / size.max(1e-4);
    value_noise(x * inv, y * inv + time)
}

/// Unit curl of the swurl field. Flat noise returns `(0, 0)`.
pub fn swurl_curl(x: f32, y: f32, time: f32, size: f32) -> (f32, f32) {
    let eddy = if size > 0.0 { size } else { DEFAULT_SIZE };
    let here = sample(x, y, eddy, time);
    let gx = (sample(x + EPS, y, eddy, time) - here) / EPS;
    let gy = (sample(x, y + EPS, eddy, time) - here) / EPS;
    let cx = gy;
    let cy = -gx;
    let mag = (cx * cx + cy * cy).sqrt();
    if mag < 1e-6 {
        (0.0, 0.0)
    } else {
        (cx / mag, cy / mag)
    }
}

/// T-Swurl B/W. 0 curls everywhere. Positive only on white (sample > 0).
/// Negative only on black. Same as JavaScript and T-Decay B/W.
pub fn swurl_applies(on_white: bool, sign: f32) -> bool {
    if sign == 0.0 {
        true
    } else if sign > 0.0 {
        on_white
    } else {
        !on_white
    }
}

/// Add curl * amount * dt. amount 0 leaves velocity unchanged.
pub fn swurl(
    vx: f32,
    vy: f32,
    x: f32,
    y: f32,
    time: f32,
    dt: f32,
    amount: f32,
    size: f32,
) -> (f32, f32) {
    if !(amount > 0.0) {
        return (vx, vy);
    }
    let eddy = if size > 0.0 { size } else { DEFAULT_SIZE };
    let (cx, cy) = swurl_curl(x, y, time, eddy);
    (
        vx + cx * amount * GAIN_SCALE * dt,
        vy + cy * amount * GAIN_SCALE * dt,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bw_zero_applies_everywhere() {
        assert!(swurl_applies(true, 0.0));
        assert!(swurl_applies(false, 0.0));
    }

    #[test]
    fn bw_positive_is_white_only() {
        assert!(swurl_applies(true, 1.0));
        assert!(!swurl_applies(false, 1.0));
    }

    #[test]
    fn bw_negative_is_black_only() {
        assert!(!swurl_applies(true, -1.0));
        assert!(swurl_applies(false, -1.0));
    }

    #[test]
    fn zero_amount_keeps_velocity() {
        let (vx, vy) = swurl(0.3, -0.2, 0.4, 0.6, 1.0, 0.016, 0.0, 0.2);
        assert_eq!(vx, 0.3);
        assert_eq!(vy, -0.2);
    }

    #[test]
    fn positive_amount_changes_heading() {
        let (cx, cy) = swurl_curl(0.37, 0.51, 0.8, 0.2);
        assert!(cx * cx + cy * cy > 0.5);
        let (vx, vy) = swurl(0.0, 0.0, 0.37, 0.51, 0.8, 0.016, 4.0, 0.2);
        assert!(vx.abs() + vy.abs() > 1e-4);
    }

    #[test]
    fn curl_matches_javascript_sample() {
        let (cx, cy) = swurl_curl(0.37, 0.51, 0.8, 0.2);
        assert!((cx + 0.97875464).abs() < 1e-5, "cx={cx}");
        assert!((cy + 0.20503507).abs() < 1e-5, "cy={cy}");
    }
}
