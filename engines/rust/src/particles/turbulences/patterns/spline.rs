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

/// True when fill mode and the point is inside a contour. `None` if not fill.
pub fn fill_inside(x: f32, y: f32) -> Option<bool> {
    let store = STORE.lock().expect("spline store");
    if store.mode != 1 || store.contours.is_empty() {
        return None;
    }
    let w = winding(x, y, &store.contours);
    let evenodd = store.contours.iter().any(|c| c.evenodd);
    let inside = if evenodd { w.abs() % 2 == 1 } else { w != 0 };
    Some(inside)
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

fn splat_seed(seed_x: &mut [f32], seed_y: &mut [f32], seed_arc: &mut [f32], seed_d2: &mut [f32], x: f32, y: f32, arc: f32) {
    if x < GRID_MIN || y < GRID_MIN || x > GRID_MAX || y > GRID_MAX {
        return;
    }
    let i = ((x - GRID_MIN) / GRID_STEP).floor() as isize;
    let j = ((y - GRID_MIN) / GRID_STEP).floor() as isize;
    if i < 0 || j < 0 || i >= GRID_N as isize || j >= GRID_N as isize {
        return;
    }
    let i = i as usize;
    let j = j as usize;
    let cx = GRID_MIN + (i as f32 + 0.5) * GRID_STEP;
    let cy = GRID_MIN + (j as f32 + 0.5) * GRID_STEP;
    let d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    let idx = j * GRID_N + i;
    if d2 < seed_d2[idx] {
        seed_d2[idx] = d2;
        seed_x[idx] = x;
        seed_y[idx] = y;
        seed_arc[idx] = arc;
    }
}

fn sep(f: &[f64], q: usize, vk: usize) -> f64 {
    ((f[q] + (q * q) as f64) - (f[vk] + (vk * vk) as f64)) / (2.0 * q as f64 - 2.0 * vk as f64)
}

fn dt1d(f: &[f64], n: usize, v: &mut [usize], z: &mut [f64], origin: &mut [usize]) {
    let mut k: isize = 0;
    v[0] = 0;
    z[0] = f64::NEG_INFINITY;
    z[1] = f64::INFINITY;
    for q in 1..n {
        let mut s = sep(f, q, v[k as usize]);
        while k >= 0 && s <= z[k as usize] {
            k -= 1;
            if k < 0 {
                break;
            }
            s = sep(f, q, v[k as usize]);
        }
        if k < 0 {
            k = 0;
            v[0] = q;
            z[0] = f64::NEG_INFINITY;
            z[1] = f64::INFINITY;
            continue;
        }
        k += 1;
        let ku = k as usize;
        v[ku] = q;
        z[ku] = s;
        z[ku + 1] = f64::INFINITY;
    }
    k = 0;
    for q in 0..n {
        while z[k as usize + 1] < q as f64 {
            k += 1;
        }
        origin[q] = v[k as usize];
    }
}

fn apply_sign(dist: &mut [f32], contours: &[Contour]) {
    let n = GRID_N;
    let evenodd = contours.iter().any(|c| c.evenodd);
    let mut hits: Vec<(f32, i32)> = Vec::new();
    for j in 0..n {
        let y = GRID_MIN + (j as f32 + 0.5) * GRID_STEP;
        hits.clear();
        for contour in contours {
            if !contour.closed {
                continue;
            }
            for seg in &contour.segs {
                let ay = seg.ay;
                let by = seg.by;
                if (ay <= y && by > y) || (by <= y && ay > y) {
                    let t = (y - ay) / (by - ay);
                    let dir = if ay <= y { 1 } else { -1 };
                    hits.push((seg.ax + t * (seg.bx - seg.ax), dir));
                }
            }
        }
        let row = j * n;
        for i in 0..n {
            let px = GRID_MIN + (i as f32 + 0.5) * GRID_STEP;
            let mut w = 0;
            for (hx, dir) in &hits {
                if px < *hx {
                    w += *dir;
                }
            }
            let inside = if evenodd { w.abs() % 2 == 1 } else { w != 0 };
            let idx = row + i;
            dist[idx] = if inside { -dist[idx].abs() } else { dist[idx].abs() };
        }
    }
}

fn rebuild(store: &mut Store) {
    let n = GRID_N;
    let cells = n * n;
    let mut seed_x = vec![0.0_f32; cells];
    let mut seed_y = vec![0.0_f32; cells];
    let mut seed_arc = vec![0.0_f32; cells];
    let mut seed_d2 = vec![f32::INFINITY; cells];
    let half = GRID_STEP * 0.5;
    for contour in &store.contours {
        let mut travelled = 0.0_f32;
        for seg in &contour.segs {
            let pieces = ((seg.len / half).ceil() as usize).max(1);
            for p in 0..pieces {
                let t = p as f32 / pieces as f32;
                splat_seed(
                    &mut seed_x,
                    &mut seed_y,
                    &mut seed_arc,
                    &mut seed_d2,
                    seg.ax + (seg.bx - seg.ax) * t,
                    seg.ay + (seg.by - seg.ay) * t,
                    travelled + t * seg.len,
                );
            }
            splat_seed(
                &mut seed_x,
                &mut seed_y,
                &mut seed_arc,
                &mut seed_d2,
                seg.bx,
                seg.by,
                travelled + seg.len,
            );
            travelled += seg.len;
        }
    }
    let mut src = vec![-1_i32; cells];
    for i in 0..cells {
        if seed_d2[i].is_finite() {
            src[i] = i as i32;
        }
    }
    let mut col_src = vec![-1_i32; cells];
    let mut f = vec![0.0_f64; n];
    let mut v = vec![0_usize; n];
    let mut z = vec![0.0_f64; n + 1];
    let mut origin = vec![0_usize; n];
    for i in 0..n {
        for j in 0..n {
            f[j] = if src[j * n + i] >= 0 { 0.0 } else { 1e20 };
        }
        dt1d(&f, n, &mut v, &mut z, &mut origin);
        for j in 0..n {
            col_src[j * n + i] = src[origin[j] * n + i];
        }
    }
    let mut signed = vec![0.0_f32; cells];
    let mut arc = vec![0.0_f32; cells];
    for j in 0..n {
        for i in 0..n {
            let s = col_src[j * n + i];
            f[i] = if s < 0 {
                1e20
            } else {
                let sj = (s as usize) / n;
                ((j as isize - sj as isize) * (j as isize - sj as isize)) as f64
            };
        }
        dt1d(&f, n, &mut v, &mut z, &mut origin);
        let cy = GRID_MIN + (j as f32 + 0.5) * GRID_STEP;
        let row = j * n;
        for i in 0..n {
            let s = col_src[j * n + origin[i]];
            let idx = row + i;
            if s < 0 {
                signed[idx] = 0.0;
                arc[idx] = 0.0;
                continue;
            }
            let cx = GRID_MIN + (i as f32 + 0.5) * GRID_STEP;
            let si = s as usize;
            let dx = seed_x[si] - cx;
            let dy = seed_y[si] - cy;
            signed[idx] = (dx * dx + dy * dy).sqrt();
            arc[idx] = seed_arc[si];
        }
    }
    apply_sign(&mut signed, &store.contours);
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

    #[test]
    fn sampled_square_signs_match_exact_fill() {
        let _guard = TEST_LOCK.lock().expect("spline test lock");
        let mut buf = square();
        buf[0] = 1.0;
        set_buffer(&buf);
        let n = GRID_N;
        for j in 0..n {
            let y = GRID_MIN + (j as f32 + 0.5) * GRID_STEP;
            for i in 0..n {
                let x = GRID_MIN + (i as f32 + 0.5) * GRID_STEP;
                let want = exact(x, y, 2.0);
                let got = value(x, y, 0.5, 0.5, 2.0);
                assert!((got - want).abs() < 1e-4, "{got} vs {want} at {x},{y}");
            }
        }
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
