//! Locked sample floats from JavaScript `gallery.test.js`.

#[cfg(test)]
mod tests {
    use crate::config::params::{pattern, Params};
    use crate::particles::turbulences::turbulence_manager::pattern_value;

    fn params() -> Params {
        let mut p = Params::default();
        p.turb_speed = 1.0;
        p
    }

    fn check(kind: u8, freq: f32, pts: &[(f32, f32)], want: &[f32]) {
        let mut p = params();
        p.turb_freq = freq;
        for (i, ((x, y), w)) in pts.iter().zip(want.iter()).enumerate() {
            let v = pattern_value(kind, *x, *y, 0.5, 0.5, &p, 0.0);
            assert!(
                (v - w).abs() < 1e-5,
                "kind {kind} sample {i}: got {v} want {w}"
            );
        }
    }

    const PTS: [(f32, f32); 4] = [
        (0.5, 0.5),
        (0.62, 0.5),
        (0.7, 0.7),
        (0.35, 0.65),
    ];

    #[test]
    fn gallery_matches_javascript() {
        check(
            pattern::PORES,
            2.0,
            &PTS,
            &[-0.20208153, -0.43003496, -0.89135339, -0.31386833],
        );
        check(
            pattern::STIPPLE,
            4.0,
            &[
                (0.95, 0.6875),
                (1.0, 0.6875),
                (0.5, 0.5),
                (0.2, 0.2),
            ],
            &[0.98360381, 0.08759639, -1.0, -1.0],
        );
        check(
            pattern::MEMBRANE,
            2.0,
            &PTS,
            &[-0.41926124, -0.41849885, -0.43293621, -0.43999462],
        );
        check(pattern::MAZE, 2.0, &PTS, &[1.0, 1.0, 0.21836584, 1.0]);
        check(
            pattern::FINGERPRINT,
            2.0,
            &PTS,
            &[-1.0, 1.0, 1.0, -0.92492336],
        );
        check(pattern::URCHIN, 2.0, &PTS, &[0.0, 0.48, 1.0, 0.84852814]);
        check(
            pattern::DRIPS,
            2.0,
            &PTS,
            &[0.35, 0.99748685, 0.80162119, 0.48504749],
        );
        check(
            pattern::GRAIN,
            2.0,
            &PTS,
            &[1.0, -0.97624378, 0.32444046, -0.41062997],
        );
        check(
            pattern::HELIX,
            2.0,
            &PTS,
            &[-1.0, -1.0, -0.5856241, -0.06709428],
        );
        check(
            pattern::DENDRITE,
            2.0,
            &PTS,
            &[0.0, -0.31543918, -0.40866402, -0.31541905],
        );
        check(
            pattern::NODES,
            2.0,
            &PTS,
            &[0.0, 0.12409958, -1.0, -0.69098301],
        );
    }
}
