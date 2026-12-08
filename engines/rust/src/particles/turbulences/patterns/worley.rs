//! Shared Worley (cellular) distances. Not a menu pattern.

#[derive(Clone, Copy, Debug)]
pub(crate) struct WorleySample {
    pub f1: f32,
    pub f2: f32,
    pub cell_size: f32,
    pub hash: u32,
}

/// Same bit pattern as JavaScript `hash2` (`>>>` is unsigned).
pub(crate) fn hash2(ix: i32, iy: i32) -> u32 {
    let sum = ix
        .wrapping_mul(374761393)
        .wrapping_add(iy.wrapping_mul(668265263)) as u32;
    let mixed = sum ^ (sum >> 13);
    (mixed as i32).wrapping_mul(1274126177) as u32
}

fn jitter01(h: u32) -> f32 {
    (h & 1023) as f32 / 1023.0
}

fn remap_jitter(t: f32) -> f32 {
    0.2 + t * 0.6
}

/// Nearest and second-nearest feature distances in pattern space.
pub(crate) fn worley(
    x: f32,
    y: f32,
    cx: f32,
    cy: f32,
    freq: f32,
    time: f32,
    speed: f32,
    radial_map: bool,
) -> WorleySample {
    let cell_size = 1.6 / freq.max(0.25);
    let (sx, sy) = if radial_map {
        let dx = x - cx;
        let dy = y - cy;
        let r = (dx * dx + dy * dy).sqrt();
        (cx + dx * r, cy + dy * r)
    } else {
        (x, y)
    };

    let gx = (sx / cell_size).floor() as i32;
    let gy = (sy / cell_size).floor() as i32;
    let drift = 0.2 * (time * speed).sin();

    let mut f1_sq = f32::INFINITY;
    let mut f2_sq = f32::INFINITY;
    let mut nearest_hash = 0u32;

    for oy in -1i32..=1 {
        for ox in -1i32..=1 {
            let ix = gx + ox;
            let iy = gy + oy;
            let h = hash2(ix, iy);
            let jx = remap_jitter(jitter01(h));
            let jy = remap_jitter(jitter01(h >> 10));
            let px = (ix as f32 + jx + drift) * cell_size;
            let py = (iy as f32 + jy + drift) * cell_size;
            let ddx = sx - px;
            let ddy = sy - py;
            let d_sq = ddx * ddx + ddy * ddy;
            if d_sq < f1_sq {
                f2_sq = f1_sq;
                f1_sq = d_sq;
                nearest_hash = h;
            } else if d_sq < f2_sq {
                f2_sq = d_sq;
            }
        }
    }

    WorleySample {
        f1: f1_sq.sqrt(),
        f2: f2_sq.sqrt(),
        cell_size,
        hash: nearest_hash,
    }
}

pub(crate) fn foam_value(f1: f32, f2: f32, cell_size: f32) -> f32 {
    let t = ((f2 - f1) / cell_size).clamp(0.0, 1.0);
    t * 2.0 - 1.0
}

pub(crate) fn pores_value(f1: f32, cell_size: f32) -> f32 {
    let t = (1.0 - f1 / cell_size).clamp(0.0, 1.0);
    t * 2.0 - 1.0
}

pub(crate) fn stipple_value(f1: f32, cell_size: f32, hash: u32) -> f32 {
    let radius = (0.12 + ((hash >> 20) & 1023) as f32 / 1023.0 * 0.18) * cell_size;
    let t = (1.0 - f1 / radius.max(1e-6)).clamp(0.0, 1.0);
    let peak = t * t * (3.0 - 2.0 * t);
    peak * 2.0 - 1.0
}
