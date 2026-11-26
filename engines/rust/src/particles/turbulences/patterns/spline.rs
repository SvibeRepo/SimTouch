use std::sync::Mutex;

const STROKE: f32 = 0.015;
const SOLID: f32 = 0.5;
const GRID_MIN: f32 = -4.0;
const GRID_MAX: f32 = 5.0;
const CELLS_PER_UNIT: usize = 64;
const GRID_N: usize = ((GRID_MAX - GRID_MIN) as usize) * CELLS_PER_UNIT;
const GRID_STEP: f32 = (GRID_MAX - GRID_MIN) / (GRID_N as f32);
struct Seg {
    ax: f32,
    ay: f32,
    bx: f32,
    by: f32,
    cum: f32,
    len: f32,
}

struct Contour {
    closed: bool,
    evenodd: bool,
    segs: Vec<Seg>,
}

struct Store {
    mode: u8,
    contours: Vec<Contour>,
    signed: Vec<f32>,
    arc: Vec<f32>,
    ready: bool,
}

static STORE: Mutex<Store> = Mutex::new(Store {
    mode: 0,
    contours: Vec::new(),
    signed: Vec::new(),
    arc: Vec::new(),
    ready: false,
});

pub fn set_buffer(data: &[f32]) {
    let mut store = STORE.lock().expect("spline store");
    store.mode = 0;
    store.contours.clear();
    store.ready = false;
    if data.len() < 2 {
        return;
    }
    store.mode = data[0] as u8;
    let count = data[1] as usize;
    let mut i = 2;
    for _ in 0..count {
        if i + 2 > data.len() {
            break;
        }
        let n = data[i] as usize;
        let flag = data[i + 1];
        let closed = flag != 0.0;
        let evenodd = flag >= 1.5;
        i += 2;
        if i + n * 2 > data.len() {
            break;
        }
        let mut pts = Vec::with_capacity(n);
        for _ in 0..n {
            pts.push((data[i], data[i + 1]));
            i += 2;
        }
        let limit = if closed { n } else { n.saturating_sub(1) };
        let mut segs = Vec::with_capacity(limit);
        let mut cum = 0.0;
        for s in 0..limit {
            let (ax, ay) = pts[s];
            let (bx, by) = pts[(s + 1) % n];
            let len = ((bx - ax).powi(2) + (by - ay).powi(2)).sqrt();
            segs.push(Seg {
                ax,
                ay,
                bx,
                by,
                cum,
                len,
            });
            cum += len;
        }
        store.contours.push(Contour { closed, evenodd, segs });
    }
}

fn hit(px: f32, py: f32, seg: &Seg) -> (f32, f32) {
    let abx = seg.bx - seg.ax;
    let aby = seg.by - seg.ay;
    let ab2 = abx * abx + aby * aby;
    let mut t = if ab2 > 0.0 {
        ((px - seg.ax) * abx + (py - seg.ay) * aby) / ab2
    } else {
        0.0
    };
    t = t.clamp(0.0, 1.0);
    let dx = seg.ax + abx * t - px;
    let dy = seg.ay + aby * t - py;
    ((dx * dx + dy * dy).sqrt(), seg.cum + t * seg.len)
}

fn nearest(x: f32, y: f32, contours: &[Contour], closed_only: bool) -> Option<(f32, f32)> {
    let mut best: Option<(f32, f32)> = None;
    for contour in contours {
        if closed_only && !contour.closed {
            continue;
        }
        for seg in &contour.segs {
            let (dist, arc) = hit(x, y, seg);
            if best.map(|(d, _)| dist < d).unwrap_or(true) {
                best = Some((dist, arc));
            }
        }
    }
    best
}

fn winding(x: f32, y: f32, contours: &[Contour]) -> i32 {
    let mut w = 0;
    for contour in contours {
        if !contour.closed {
            continue;
        }
        for seg in &contour.segs {
            let (ax, ay, bx, by) = (seg.ax, seg.ay, seg.bx, seg.by);
            if (ay <= y && by > y) || (by <= y && ay > y) {
                let t = (y - ay) / (by - ay);
                if x < ax + t * (bx - ax) {
                    w += if ay <= y { 1 } else { -1 };
                }
            }
        }
    }
    w
}

fn smooth(t: f32) -> f32 {
    let c = t.clamp(0.0, 1.0);
    c * c * (3.0 - 2.0 * c)
}

fn exact_at(x: f32, y: f32, freq: f32, mode: u8, contours: &[Contour]) -> f32 {
    if contours.is_empty() {
        return 0.0;
    }
    if mode == 0 || mode == 1 {
        let w = winding(x, y, contours);
        let evenodd = contours.iter().any(|c| c.evenodd);
        let inside = if evenodd { w.abs() % 2 == 1 } else { w != 0 };
        if inside {
            return SOLID;
        }
        if mode == 1 {
            return 0.0;
        }
        let Some((dist, _)) = nearest(x, y, contours, false) else {
            return 0.0;
        };
        return (dist * freq * std::f32::consts::PI * 0.3).sin();
    }
    let Some((dist, arc)) = nearest(x, y, contours, false) else {
        return 0.0;
    };
    if mode == 2 {
        if dist > STROKE {
            return 0.0;
        }
        return (arc * freq * std::f32::consts::PI * 0.3).sin();
    }
    0.0
}

/// Wide fill raw: 0.5 inside, 0 outside, one slope between. `None` if not fill.
pub fn pull_raw(x: f32, y: f32) -> Option<f32> {
    let store = STORE.lock().expect("spline store");
    if store.mode != 1 || store.contours.is_empty() {
        return None;
    }
    let Some((dist, _)) = nearest(x, y, &store.contours, true) else {
        return Some(0.0);
    };
    let w = winding(x, y, &store.contours);
    let evenodd = store.contours.iter().any(|c| c.evenodd);
    let inside = if evenodd { w.abs() % 2 == 1 } else { w != 0 };
    let signed = if inside { -dist } else { dist };
    let reach = 0.75_f32;
    let t = (0.5 - signed / reach).clamp(0.0, 1.0);
    Some(0.5 * smooth(t))
}

fn measure(x: f32, y: f32, contours: &[Contour]) -> (f32, f32) {
    let (dist, arc) = nearest(x, y, contours, false).unwrap_or((0.0, 0.0));
    let w = winding(x, y, contours);
    let evenodd = contours.iter().any(|c| c.evenodd);
    let inside = if evenodd { w.abs() % 2 == 1 } else { w != 0 };
    let signed = if inside { -dist } else { dist };
    (signed, arc)
}

fn rebuild(store: &mut Store) {
    let n = GRID_N;
    let mut signed = vec![0.0; n * n];
    let mut arc = vec![0.0; n * n];
    for j in 0..n {
        let y = GRID_MIN + (j as f32 + 0.5) * GRID_STEP;
        for i in 0..n {
            let x = GRID_MIN + (i as f32 + 0.5) * GRID_STEP;
            let (s, a) = measure(x, y, &store.contours);
            signed[j * n + i] = s;
            arc[j * n + i] = a;
        }
    }
    store.signed = signed;
    store.arc = arc;
    store.ready = true;
}

fn sample_pair(signed: &[f32], arc: &[f32], x: f32, y: f32) -> Option<(f32, f32)> {
    if x < GRID_MIN || y < GRID_MIN || x > GRID_MAX || y > GRID_MAX {
        return None;
    }
    let u = (x - GRID_MIN) / GRID_STEP - 0.5;
    let v = (y - GRID_MIN) / GRID_STEP - 0.5;
    if u < 0.0 || v < 0.0 || u > (GRID_N - 1) as f32 || v > (GRID_N - 1) as f32 {
        return None;
    }
    let x0 = u.floor() as usize;
    let y0 = v.floor() as usize;
    let x1 = (x0 + 1).min(GRID_N - 1);
    let y1 = (y0 + 1).min(GRID_N - 1);
    let tx = u - x0 as f32;
    let ty = v - y0 as f32;
    let blend = |grid: &[f32]| {
        let i00 = grid[y0 * GRID_N + x0];
        let i10 = grid[y0 * GRID_N + x1];
        let i01 = grid[y1 * GRID_N + x0];
        let i11 = grid[y1 * GRID_N + x1];
        (i00 * (1.0 - tx) + i10 * tx) * (1.0 - ty) + (i01 * (1.0 - tx) + i11 * tx) * ty
    };
    Some((blend(signed), blend(arc)))
}

fn from_distance(signed: f32, arc: f32, mode: u8, freq: f32) -> f32 {
    if mode == 0 || mode == 1 {
        if signed < 0.0 {
            return SOLID;
        }
        if mode == 1 {
            return 0.0;
        }
        return (signed * freq * std::f32::consts::PI * 0.3).sin();
    }
    if mode == 2 {
        if signed.abs() > STROKE {
            return 0.0;
        }
        return (arc * freq * std::f32::consts::PI * 0.3).sin();
    }
    0.0
}

pub(crate) fn value(x: f32, y: f32, _cx: f32, _cy: f32, freq: f32) -> f32 {
    let mut store = STORE.lock().expect("spline store");
    if store.contours.is_empty() {
        return 0.0;
    }
    if !store.ready {
        rebuild(&mut store);
    }
    let mode = store.mode;
    if let Some((signed, arc)) = sample_pair(&store.signed, &store.arc, x, y) {
        return from_distance(signed, arc, mode, freq);
    }
    exact_at(x, y, freq, mode, &store.contours)
}

#[cfg(test)]
fn exact(x: f32, y: f32, freq: f32) -> f32 {
    let store = STORE.lock().expect("spline store");
    exact_at(x, y, freq, store.mode, &store.contours)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    static TEST_LOCK: Mutex<()> = Mutex::new(());

    fn square() -> Vec<f32> {
        vec![1.0, 1.0, 4.0, 1.0, 0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8]
    }

    #[test]
    fn fill_is_solid_inside_and_empty_just_outside() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        let mut buf = square();
        buf[0] = 1.0;
        set_buffer(&buf);
        let got = exact(0.5, 0.5, 2.0);
        assert!((got - 0.5).abs() < 1e-5, "center {got}");
        assert!(exact(0.1, 0.1, 2.0).abs() < 1e-5, "outside should be empty");
        let bands = (-0.3_f32 * 2.0 * std::f32::consts::PI * 0.3).sin();
        assert!((got - bands).abs() > 0.05, "fill matched bands {got}");
    }

    #[test]
    fn bands_are_solid_inside_and_ring_only_outside() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        let mut buf = square();
        buf[0] = 0.0;
        set_buffer(&buf);
        assert!((exact(0.5, 0.5, 2.0) - 0.5).abs() < 1e-5, "inside should be solid");
        let outside = (0.15_f32 * 2.0 * std::f32::consts::PI * 0.3).sin();
        let got = exact(0.5, 0.05, 2.0);
        assert!((got - outside).abs() < 1e-5, "{got} vs {outside}");
    }

    #[test]
    fn along_bottom_midpoint_uses_arc_0_3() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        let mut buf = square();
        buf[0] = 2.0;
        set_buffer(&buf);
        let expected = (0.3_f32 * 2.0 * std::f32::consts::PI * 0.3).sin();
        let got = exact(0.5, 0.2, 2.0);
        assert!((got - expected).abs() < 1e-5, "{got} vs {expected}");
        assert!(exact(0.5, 0.5, 2.0).abs() < 1e-5);
    }

    #[test]
    fn empty_buffer_returns_0_and_checker_math_is_untouched() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        set_buffer(&[]);
        assert_eq!(value(0.5, 0.5, 0.5, 0.5, 2.0), 0.0);
    }

    /// T-Scale 3 sends this screen point to x=1.7. Bands must keep the sine
    /// there, the same way circles does. The unit-square cache returned 0.
    #[test]
    fn bands_continue_outside_the_unit_square() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        let mut buf = square();
        buf[0] = 0.0;
        set_buffer(&buf);
        let want = exact(1.7, 0.5, 2.0);
        assert!(want.abs() > 0.1, "expected a live ring at the scaled point, got {want}");
        let got = value(1.7, 0.5, 0.5, 0.5, 2.0);
        assert!((got - want).abs() < 0.02, "{got} vs {want}");
    }
}
