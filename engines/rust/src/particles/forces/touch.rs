//! Pointer / finger force. Inactive until `set_touch(..., true)`.
//! Inner override matches lab `MouseForces.applyImpulseAt`.

#[derive(Clone, Debug, Default)]
pub struct Touch {
    pub x: f32,
    pub y: f32,
    pub active: bool,
    pub radius: f32,
    pub strength: f32,
    /// Lab velocityDamping amount (0 = none). Used for damping compensation.
    pub velocity_damping: f32,
    /// false = attract, true = repulse
    pub repulse: bool,
}

impl Touch {
    pub fn set_touch(&mut self, x: f32, y: f32, active: bool) {
        self.x = x.clamp(0.0, 1.0);
        self.y = y.clamp(0.0, 1.0);
        self.active = active;
    }

    pub fn apply(&self, x: &[f32], y: &[f32], vx: &mut [f32], vy: &mut [f32], count: usize) {
        if !self.active || self.radius <= 0.0 || self.strength == 0.0 {
            return;
        }
        const OVERRIDE_RADIUS: f32 = 0.2;
        const OVERRIDE_STRENGTH: f32 = 3.0;
        let r2 = self.radius * self.radius;
        let damping_compensation = 1.0 / (1.0 - self.velocity_damping).max(1e-6);
        for i in 0..count {
            // Lab measures particle → pointer.
            let dx = x[i] - self.x;
            let dy = y[i] - self.y;
            let d2 = dx * dx + dy * dy;
            if d2 > r2 || d2 < 1e-8 {
                continue;
            }
            let dist = d2.sqrt();
            let nx = dx / dist;
            let ny = dy / dist;
            if dist < OVERRIDE_RADIUS {
                let t = 1.0 - dist / OVERRIDE_RADIUS;
                let override_factor = t * t;
                let mag = self.strength * OVERRIDE_STRENGTH * override_factor * damping_compensation;
                if self.repulse {
                    vx[i] = nx * mag;
                    vy[i] = ny * mag;
                } else {
                    vx[i] = -nx * mag;
                    vy[i] = -ny * mag;
                }
            } else {
                let t = 1.0 - dist / self.radius;
                let mut force = t * t * self.strength * damping_compensation * 1.5;
                if !self.repulse {
                    force = -force;
                }
                vx[i] += force * nx;
                vy[i] += force * ny;
            }
        }
    }
}
