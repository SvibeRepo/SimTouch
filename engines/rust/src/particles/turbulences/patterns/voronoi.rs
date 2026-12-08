use crate::config::params::Params;

use super::worley::{foam_value, worley};

/// Pattern 11. Worley foam walls. Same formula as JavaScript `patterns/voronoi.js`.
pub(crate) fn value(x: f32, y: f32, cx: f32, cy: f32, freq: f32, p: &Params, time: f32) -> f32 {
    let w = worley(x, y, cx, cy, freq, time, p.turb_speed, true);
    foam_value(w.f1, w.f2, w.cell_size)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::params::Params;
    use super::super::worley::hash2;

    fn field_params() -> Params {
        let mut p = Params::default();
        p.turb_speed = 1.0;
        p
    }

    #[test]
    fn hash_matches_javascript() {
        let want = [
            (-1, -1, 731156581u32),
            (0, -1, 2314665961),
            (1, -1, 3423556329),
            (-1, 0, 2321453859),
            (0, 0, 0),
            (1, 0, 2182411202),
            (-1, 1, 1610150474),
            (0, 1, 3299696776),
            (1, 1, 2851245946),
        ];
        for (ix, iy, h) in want {
            assert_eq!(hash2(ix, iy), h, "hash {ix},{iy}");
        }
    }

    #[test]
    fn voronoi_foam_matches_javascript_samples() {
        let p = field_params();
        let samples = [
            (0.5, 0.5, -0.27857347),
            (0.62, 0.5, -0.26857698),
            (0.7, 0.7, -0.35006728),
            (0.35, 0.65, -0.37150576),
        ];
        for (i, (x, y, want)) in samples.iter().enumerate() {
            let v = value(*x, *y, 0.5, 0.5, 2.0, &p, 0.0);
            assert!(
                (v - want).abs() < 1e-5,
                "sample {i}: got {v} want {want}"
            );
        }
    }

    #[test]
    fn foam_wall_below_interior() {
        let p = field_params();
        let wall = value(0.1, 0.87, 0.5, 0.5, 2.0, &p, 0.0);
        let interior = value(0.02, 0.0, 0.5, 0.5, 2.0, &p, 0.0);
        assert!(wall < interior - 0.2, "wall {wall} interior {interior}");
    }
}
