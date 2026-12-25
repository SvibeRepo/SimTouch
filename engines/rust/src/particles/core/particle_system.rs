//! One allocation-free tick: field, forces, integrate, collide, boundary.

use crate::particles::core::collision::CollisionBins;
use crate::particles::turbulences::turbulence_manager::{self as turbulence, FIELD_AREA};
use crate::particles::forces::gravity;
use crate::particles::forces::touch::Touch;
use crate::particles::core::velocity_grid::VelocityGrid;
use crate::grid::{Grid, MODE_NOISE};
use crate::particles::behaviors::organic;
use crate::config::params::{id, Params, PARAM_COUNT};
use crate::particles::forces::voronoi;

pub const MAX_PARTICLES: usize = 4096;

pub struct ParticleSystem {
    pub capacity: usize,
    pub count: usize,
    pub x: Vec<f32>,
    pub y: Vec<f32>,
    pub vx: Vec<f32>,
    pub vy: Vec<f32>,
    pub radius: Vec<f32>,
    pub size_phase: Vec<f32>,
    pub cycle_time: f32,
    pub params: Params,
    pub time: f32,
    pub rotation: f32,
    pub bias_x: f32,
    pub bias_y: f32,
    pub bias_vx: f32,
    pub bias_vy: f32,
    field: Vec<f32>,
    field_aux: Vec<f32>,
    bins: CollisionBins,
    vor_x: Vec<f32>,
    vor_y: Vec<f32>,
    vor_vx: Vec<f32>,
    vor_vy: Vec<f32>,
    vor_count: usize,
    vor_dist: Vec<f32>,
    vor_gx: Vec<f32>,
    vor_gy: Vec<f32>,
    vor_edge: Vec<f32>,
    flip: VelocityGrid,
    touch: Touch,
    org_state: Vec<f32>,
    org_state_next: Vec<f32>,
    org_read_vx: Vec<f32>,
    org_read_vy: Vec<f32>,
    org_state_init: Vec<u8>,
    org_link_count: Vec<u16>,
    org_links: Vec<u16>,
    grid: Grid,
    /// Active lab cell mode. The 128² fill runs only when blur is on and this
    /// mode is NOISE, or turbulence is driving particles. Set from the host
    /// before step.
    grid_mode: u32,
    /// Per-particle theme levels for the particle output class (visual only).
    particle_values: Vec<f32>,
    /// Previous step's Size flag. The off edge clears leftover T-White radii.
    turb_size_was_on: bool,
}

impl ParticleSystem {
    pub fn new(capacity: usize) -> Self {
        let capacity = capacity.clamp(1, MAX_PARTICLES);
        Self {
            capacity,
            count: 0,
            x: vec![0.0; capacity],
            y: vec![0.0; capacity],
            vx: vec![0.0; capacity],
            vy: vec![0.0; capacity],
            radius: vec![0.01; capacity],
            size_phase: {
                let mut phases = vec![0.0; capacity];
                gravity::fill_hashed_size_phase(&mut phases, capacity);
                phases
            },
            cycle_time: 0.0,
            params: Params::default(),
            time: 0.0,
            rotation: 0.0,
            bias_x: 0.0,
            bias_y: 0.0,
            bias_vx: 0.0,
            bias_vy: 0.0,
            field: vec![0.0; FIELD_AREA],
            field_aux: vec![0.0; FIELD_AREA],
            bins: CollisionBins::new(capacity),
            vor_x: vec![0.0; voronoi::MAX_CELLS],
            vor_y: vec![0.0; voronoi::MAX_CELLS],
            vor_vx: vec![0.0; voronoi::MAX_CELLS],
            vor_vy: vec![0.0; voronoi::MAX_CELLS],
            vor_count: 0,
            vor_dist: vec![0.0; FIELD_AREA],
            vor_gx: vec![0.0; FIELD_AREA],
            vor_gy: vec![0.0; FIELD_AREA],
            vor_edge: vec![0.0; FIELD_AREA],
            flip: VelocityGrid::new(),
            touch: Touch::default(),
            org_state: vec![0.5; capacity],
            org_state_next: vec![0.5; capacity],
            org_read_vx: vec![0.0; capacity],
            org_read_vy: vec![0.0; capacity],
            org_state_init: vec![0; capacity],
            org_link_count: vec![0; capacity],
            org_links: vec![0; capacity * organic::MAX_LINKS],
            grid: Grid::new(capacity),
            grid_mode: MODE_NOISE,
            particle_values: vec![0.0; capacity],
            turb_size_was_on: false,
        }
    }

    pub fn set_grid_mode(&mut self, mode: u32) {
        self.grid_mode = mode;
    }

    /// Alias for [`Self::set_grid_mode`] — lab name is cellMode.
    pub fn set_cell_mode(&mut self, mode: u32) {
        self.set_grid_mode(mode);
    }

    pub fn set_count(&mut self, count: usize) {
        let prev = self.count;
        self.count = count.min(self.capacity);
        for i in prev..self.count {
            self.size_phase[i] = gravity::hashed_size_phase(i);
        }
    }

    pub fn set_cycle_time(&mut self, time: f32) {
        self.cycle_time = if time.is_finite() { time } else { 0.0 };
    }

    pub fn apply_params(&mut self, data: &[f32]) {
        if data.len() < PARAM_COUNT {
            return;
        }
        self.params.apply_slice(data);
        self.time = data[id::TIME];
        self.rotation = data[id::ROTATION];
        self.bias_x = data[id::BIAS_X];
        self.bias_y = data[id::BIAS_Y];
        self.bias_vx = data[id::BIAS_VX];
        self.bias_vy = data[id::BIAS_VY];
    }

    pub fn set_touch(&mut self, x: f32, y: f32, active: bool) {
        self.touch.set_touch(x, y, active);
    }

    pub fn set_touch_repulse(&mut self, repulse: bool) {
        self.touch.repulse = repulse;
    }

    pub fn set_time_scale(&mut self, scale: f32) {
        self.params.time_scale = if scale.is_finite() && scale > 0.0 {
            scale
        } else {
            1.0
        };
    }

    /// `time_step` is the raw frame dt. Playback: `physics_dt = time_step * time_scale`.
    pub fn step(&mut self, time_step: f32) {
        if !time_step.is_finite() {
            return;
        }
        let dt = time_step * self.params.time_scale;
        if !dt.is_finite() {
            return;
        }
        // Flat spine (ledger §1). Call list only — workers own the math.
        self.advance_fields(dt);
        if self.count == 0 {
            return;
        }
        self.apply_size_cycle(dt);
        self.apply_gravity(dt);
        self.apply_turbulence(dt);
        self.apply_voronoi(dt);
        self.apply_organic(dt);
        self.apply_touch();
        self.apply_pic_flip(dt);
        self.damp();
        self.rest_and_advect(dt);
        self.clamp_velocity();
        self.resolve_collision();
        self.enforce_boundary();
    }

    fn advance_fields(&mut self, dt: f32) {
        let speed = self.params.turb_speed;
        let strength = self.params.turb_strength;
        let field_strength = self.params.turb_field_strength;
        let rot_speed = self.params.turb_rot_speed;
        let bias_strength = self.params.turb_bias_strength;
        let bias_friction = self.params.turb_bias_friction;
        let bias_accel_x = self.params.turb_bias_accel_x;
        let bias_accel_y = self.params.turb_bias_accel_y;
        let bias_sensitivity = self.params.turb_bias_sensitivity;
        self.time += dt * speed;
        if strength > 0.0 || field_strength > 0.0 {
            self.rotation = wrap_tau(self.rotation + dt * rot_speed);
            if bias_strength > 0.0 {
                let friction = (1.0 - bias_friction).powf(dt * 60.0);
                self.bias_vx += bias_accel_x * 4.0 * dt * dt * 60.0;
                self.bias_vy += bias_accel_y * 4.0 * dt * dt * 60.0;
                self.bias_vx *= friction * bias_sensitivity;
                self.bias_vy *= friction * bias_sensitivity;
                self.bias_x += self.bias_vx * dt * 60.0;
                self.bias_y += self.bias_vy * dt * 60.0;
            }
        }
        let turb_on = self.params.turb_affect_position
            || self.params.turb_affect_populate
            || self.params.turb_affect_scale
            || self.params.turb_scale_field
            || self.params.turb_affect_swurl;
        // The 128² raster is the blur ring. Blur 0 is a direct sample, and
        // painting Classic Drop across the grid costs the whole frame
        // (~6 ms) while the lab only needs the live particles or cells.
        if self.params.turb_blur > 0.0 && (turb_on || self.grid_mode == MODE_NOISE) {
            turbulence::fill_field(
                &mut self.field,
                &mut self.field_aux,
                &self.params,
                self.time,
                self.rotation,
                self.bias_x,
                self.bias_y,
            );
        }
        if self.params.voronoi_strength > 0.0 {
            let cells = self.params.voronoi_cells.clamp(2, voronoi::MAX_CELLS);
            if cells != self.vor_count {
                voronoi::place_cells(
                    &mut self.vor_x,
                    &mut self.vor_y,
                    &mut self.vor_vx,
                    &mut self.vor_vy,
                    cells,
                    &self.params,
                );
                self.vor_count = cells;
            }
            voronoi::move_cells(
                &mut self.vor_x,
                &mut self.vor_y,
                &mut self.vor_vx,
                &mut self.vor_vy,
                self.vor_count,
                &self.params,
                dt,
                self.time,
            );
            let mut centers = [(0.0f32, 0.0f32); voronoi::MAX_CELLS];
            for i in 0..self.vor_count {
                centers[i] = (self.vor_x[i], self.vor_y[i]);
            }
            voronoi::rasterize(
                &mut self.vor_dist,
                &mut self.vor_gx,
                &mut self.vor_gy,
                &mut self.vor_edge,
                &centers[..self.vor_count],
            );
        }
    }

    fn radii_differ_from_p_size(&self) -> bool {
        let base = self.params.particle_radius;
        for i in 0..self.count {
            if (self.radius[i] - base).abs() > 1e-8 {
                return true;
            }
        }
        false
    }

    fn use_variable_radii(&self) -> bool {
        self.params.turb_affect_scale
            || self.params.gravity_mode != crate::config::params::gravity_mode::NONE
            || self.radii_differ_from_p_size()
    }

    fn cycle_running(&self) -> bool {
        self.params.gravity_mode == crate::config::params::gravity_mode::BUOYANCY
            && !self.params.turb_affect_scale
            && self.params.gravity_cycle_speed > 0.0
    }

    fn apply_size_cycle(&mut self, dt: f32) {
        let speed = self.params.gravity_cycle_speed;
        let spread = self.params.gravity_cycle_spread;
        let particle_radius = self.params.particle_radius;
        let min_scale = self.params.turb_min_scale;
        let max_scale = self.params.turb_max_scale;
        let mode = self.params.gravity_mode;
        let size_on = self.params.turb_affect_scale;
        self.cycle_time = gravity::apply_size_cycle(
            &mut self.radius,
            &self.size_phase,
            self.count,
            dt,
            speed,
            spread,
            self.cycle_time,
            particle_radius,
            min_scale,
            max_scale,
            mode,
            size_on,
        );
    }

    fn apply_gravity(&mut self, dt: f32) {
        let p = &self.params;
        gravity::apply(
            &mut self.vx,
            &mut self.vy,
            self.count,
            p.gravity_x,
            p.gravity_y,
            dt,
            p.gravity_mode,
            &self.radius,
            p.particle_radius,
        );
    }

    /// One-shot: random radii in [min, max]. No-op while Size turb is on.
    /// Varied radii stay live with G-Mode none.
    pub fn randomize_radii(&mut self, min_scale: f32, max_scale: f32) -> bool {
        if self.params.turb_affect_scale {
            return false;
        }
        if self.cycle_running() {
            for i in 0..self.count {
                let t = ((i as u32).wrapping_mul(1103515245).wrapping_add(12345) >> 16) as f32
                    / 65535.0;
                self.size_phase[i] = t * std::f32::consts::TAU;
            }
            return true;
        }
        let lo = min_scale.min(max_scale);
        let hi = min_scale.max(max_scale);
        let span = hi - lo;
        for i in 0..self.count {
            // Deterministic-enough for host tests; lab JS uses Math.random.
            let t = ((i as u32).wrapping_mul(1103515245).wrapping_add(12345) >> 16) as f32
                / 65535.0;
            self.radius[i] = lo + span * t;
        }
        true
    }

    fn apply_turbulence(&mut self, dt: f32) {
        let p = self.params.clone();
        // Size off: drop leftover T-White samples once. Contact, the wall, and
        // the theme read this buffer. Leaving it was the same spread as
        // C-RestDens at the top of its slider, until a P-Size edit refilled it.
        // Only the off edge: while Size stays off the buffer is the wall's.
        if !p.turb_affect_scale
            && self.turb_size_was_on
            && p.gravity_mode != crate::config::params::gravity_mode::BUOYANCY
        {
            let base = p.particle_radius;
            for i in 0..self.count {
                self.radius[i] = base;
            }
        }
        self.turb_size_was_on = p.turb_affect_scale;
        let turb_on = p.turb_affect_position
            || p.turb_affect_populate
            || p.turb_affect_scale
            || p.turb_scale_field
            || (p.turb_affect_swurl && p.turb_swurl > 0.0);
        if !turb_on {
            return;
        }
        let mut on_white = vec![false; self.count];
        for i in 0..self.count {
            let (nvx, nvy, noise, white) = turbulence::sample_force(
                &self.field,
                self.x[i],
                self.y[i],
                self.vx[i],
                self.vy[i],
                dt,
                &p,
                self.time,
                self.rotation,
                self.bias_x,
                self.bias_y,
            );
            self.vx[i] = nvx;
            self.vy[i] = nvy;
            on_white[i] = white;
            if p.turb_affect_scale {
                let target =
                    turbulence::radius_from_noise(noise, p.turb_min_scale, p.turb_max_scale);
                self.radius[i] =
                    turbulence::smooth_radius(self.radius[i], target, p.turb_size_smooth);
            }
        }
        if p.turb_affect_populate {
            turbulence::populate_spread(
                &self.x,
                &self.y,
                &mut self.vx,
                &mut self.vy,
                &on_white,
                self.count,
                dt,
                p.turb_strength,
                p.particle_radius,
            );
        }
    }

    fn apply_voronoi(&mut self, dt: f32) {
        let p = self.params.clone();
        if !(p.voronoi_strength > 0.0 && self.vor_count >= 2) {
            return;
        }
        for i in 0..self.count {
            let edge = voronoi::sample_edge(
                &self.vor_dist,
                &self.vor_gx,
                &self.vor_gy,
                &self.vor_edge,
                self.x[i],
                self.y[i],
            );
            let (nvx, nvy) = voronoi::accelerate(self.vx[i], self.vy[i], edge, dt, &p);
            self.vx[i] = nvx;
            self.vy[i] = nvy;
        }
    }

    fn apply_organic(&mut self, dt: f32) {
        let count = self.count;
        let p = self.params.clone();
        // Swarm/fluid read neighbor velocity from a pre-update snapshot.
        self.org_read_vx[..count].copy_from_slice(&self.vx[..count]);
        self.org_read_vy[..count].copy_from_slice(&self.vy[..count]);
        organic::apply(
            &mut self.bins,
            &self.x,
            &self.y,
            &self.org_read_vx,
            &self.org_read_vy,
            &mut self.vx,
            &mut self.vy,
            &mut self.org_state,
            &mut self.org_state_next,
            &mut self.org_state_init,
            &mut self.org_link_count,
            &mut self.org_links,
            count,
            &p,
            dt,
        );
    }

    fn apply_touch(&mut self) {
        let count = self.count;
        // Lab MouseForces defaults (impulseRadius / impulseMag). Params bag has no touch row yet.
        self.touch.radius = 1.0;
        self.touch.strength = 0.111;
        // Params store retain; Touch expects the lab UI amount for compensation.
        self.touch.velocity_damping = (1.0 - self.params.velocity_damping).clamp(0.0, 1.0);
        self.touch
            .apply(&self.x, &self.y, &mut self.vx, &mut self.vy, count);
    }

    fn apply_pic_flip(&mut self, dt: f32) {
        let count = self.count;
        let p = self.params.clone();
        crate::particles::core::pic_flip::apply(
            &mut self.flip,
            &self.x,
            &self.y,
            &mut self.vx,
            &mut self.vy,
            count,
            &p,
            dt,
        );
    }

    fn damp(&mut self) {
        let d = self.params.velocity_damping;
        let mode = self.params.gravity_mode;
        if mode == crate::config::params::gravity_mode::NONE {
            for i in 0..self.count {
                self.vx[i] *= d;
                self.vy[i] *= d;
            }
            return;
        }
        let r_n = gravity::mean_radius(&self.radius, self.count, self.params.particle_radius);
        for i in 0..self.count {
            let s = (self.radius[i].max(1e-8) / r_n).max(0.25);
            let retain = d.powf(1.0 / s);
            self.vx[i] *= retain;
            self.vy[i] *= retain;
        }
    }

    fn rest_and_advect(&mut self, dt: f32) {
        let p = &self.params;
        for i in 0..self.count {
            let speed = (self.vx[i] * self.vx[i] + self.vy[i] * self.vy[i]).sqrt();
            let motion = speed * dt;
            if speed < p.velocity_threshold && motion < p.position_threshold {
                self.vx[i] = 0.0;
                self.vy[i] = 0.0;
                continue;
            }
            self.x[i] += self.vx[i] * dt;
            self.y[i] += self.vy[i] * dt;
        }
    }

    fn clamp_velocity(&mut self) {
        let max_v = self.params.max_velocity;
        for i in 0..self.count {
            self.vx[i] = self.vx[i].clamp(-max_v, max_v);
            self.vy[i] = self.vy[i].clamp(-max_v, max_v);
        }
    }

    fn resolve_collision(&mut self) {
        let count = self.count;
        let p = self.params.clone();
        // C-Repulse 0 turns the solver off.
        if p.collision_repulsion <= 0.0 {
            return;
        }
        let (sx, sy) =
            crate::particles::core::collision_scales::collision_scales(p.boundary_shape, p.render_width, p.render_height);
        self.bins
            .rebuild(&self.x, &self.y, count, p.collision_grid, sx, sy);
        let use_radii = self.use_variable_radii();
        crate::particles::core::collision::resolve(
            &self.bins,
            &mut self.x,
            &mut self.y,
            &mut self.vx,
            &mut self.vy,
            &self.radius,
            count,
            p.collision_grid,
            &p,
            use_radii,
        );
    }

    fn enforce_boundary(&mut self) {
        let count = self.count;
        let p = self.params.clone();
        let use_radii = self.use_variable_radii();
        for i in 0..count {
            let radius = if use_radii {
                self.radius[i]
            } else {
                p.particle_radius
            };
            crate::particles::boundary::enforce(
                &p,
                &mut self.x[i],
                &mut self.y[i],
                &mut self.vx[i],
                &mut self.vy[i],
                radius,
            );
        }
    }

    /// Overlay one shared-slice value onto the live pack. Slot numbers stay
    /// `params::id`. Returns false when the slot is not part of that slice.
    pub fn set_pack_slot(&mut self, slot: usize, value: f32) -> bool {
        let flag = value >= 0.5;
        let p = &mut self.params;
        match slot {
            id::GRAVITY_X => p.gravity_x = value,
            id::GRAVITY_Y => p.gravity_y = value,
            id::GRAVITY_MODE => {
                p.gravity_mode = if value <= 0.0 {
                    0
                } else if value >= 2.0 {
                    2
                } else {
                    value as u8
                };
            }
            id::VELOCITY_DAMPING => p.velocity_damping = value,
            id::COLLISION_GRID => {
                p.collision_grid = (value.round() as usize).clamp(1, 32);
            }
            id::COLLISION_REPULSION => p.collision_repulsion = value,
            id::COLLISION_RESTITUTION => p.collision_restitution = value,
            id::COLLISION_DAMPING => p.collision_damping = value.clamp(0.0, 1.0),
            id::CONTACT_DAMP_ENABLED => p.contact_damp_enabled = flag,
            id::CORR_CAP_ENABLED => p.corr_cap_enabled = flag,
            id::GRAVITY_SINK_ENABLED => p.gravity_sink_enabled = flag,
            id::BOUNDARY_SHAPE => p.boundary_shape = if value <= 0.0 { 0 } else { 1 },
            id::BOUNDARY_MODE => p.boundary_mode = if value <= 0.0 { 0 } else { 1 },
            id::BOUNDARY_RESTITUTION => p.boundary_restitution = value,
            id::BOUNDARY_DAMPING => p.boundary_damping = value,
            id::BOUNDARY_REPULSION => p.boundary_repulsion = value,
            id::ROTATION => self.rotation = value,
            id::TURB_STRENGTH => p.turb_strength = value,
            id::TURB_FIELD_STRENGTH => p.turb_field_strength = value,
            id::TURB_FIELD_SIGN => p.turb_field_sign = value,
            id::TURB_SCALE => p.turb_scale = value,
            id::TURB_SPEED => p.turb_speed = value,
            id::TURB_ROT_SPEED => p.turb_rot_speed = value,
            id::TURB_PULL => p.turb_pull = value,
            id::TURB_DECAY => p.turb_decay = value,
            id::TURB_DECAY_SIGN => p.turb_decay_sign = value,
            id::TURB_FREQ => p.turb_freq = value,
            id::TURB_PATTERN => {
                let max = (crate::config::params::pattern::NAMES.len() - 1) as f32;
                p.turb_pattern = if value <= 0.0 {
                    0
                } else if value >= max {
                    max as u8
                } else {
                    value as u8
                };
            }
            id::TURB_CONTRAST => p.turb_contrast = value,
            id::TURB_SEPARATION => p.turb_separation = value,
            id::TURB_WARP => p.turb_warp = value,
            id::TURB_WARP_SPEED => p.turb_warp_speed = value,
            id::TURB_SYMMETRY => p.turb_symmetry = value,
            id::TURB_MIN_SCALE => p.turb_min_scale = value,
            id::TURB_SIZE_SMOOTH => p.turb_size_smooth = value.clamp(0.0, 1.0),
            id::TURB_BIAS_STRENGTH => p.turb_bias_strength = value,
            id::TURB_DIR_X => p.turb_dir_x = value,
            id::TURB_DIR_Y => p.turb_dir_y = value,
            id::TURB_AFFECT_POSITION => p.turb_affect_position = flag,
            id::TURB_AFFECT_POPULATE => p.turb_affect_populate = flag,
            id::TURB_AFFECT_SCALE => p.turb_affect_scale = flag,
            id::TURB_SCALE_FIELD => p.turb_scale_field = flag,
            id::TURB_SWURL => p.turb_swurl = value.max(0.0),
            id::TURB_SWURL_SIZE => p.turb_swurl_size = value.max(1e-4),
            id::TURB_AFFECT_SWURL => p.turb_affect_swurl = flag,
            id::TURB_SWURL_SIGN => p.turb_swurl_sign = value,
            _ => return false,
        }
        true
    }

    /// Upload cell rectangles as `x, y, width, height` in render pixel space.
    /// At most [`crate::grid::MAX_CELLS`] rectangles are kept. The value buffer
    /// is not resized, so [`Self::grid_value_buf`] stays put.
    pub fn set_cells(&mut self, rects: &[f32]) {
        self.grid.set_cells(rects);
    }

    pub fn set_spline(&mut self, data: &[f32]) {
        crate::particles::turbulences::set_spline_buffer(data);
    }

    /// Write one float per uploaded cell. Does not step particles.
    pub fn grid_eval(
        &mut self,
        mode: u32,
        width: f32,
        height: f32,
        particle_radius: f32,
        render_scale: f32,
        affect_scale: bool,
        collision_grid: u32,
    ) {
        self.grid_mode = mode;
        if mode == MODE_NOISE && self.params.turb_blur <= 0.0 {
            self.grid.eval_noise_analytic(
                width,
                height,
                &self.params,
                self.time,
                self.rotation,
                self.bias_x,
                self.bias_y,
            );
            return;
        }
        let count = self.count;
        self.grid.eval(
            mode,
            width,
            height,
            particle_radius,
            render_scale,
            affect_scale,
            collision_grid,
            &self.x,
            &self.y,
            &self.vx,
            &self.vy,
            &self.radius,
            count,
            &self.field,
        );
    }

    pub fn grid_values(&self) -> &[f32] {
        self.grid.active_values()
    }

    /// Write one 0..1 theme level per live particle. Visual only; no cell data.
    /// `max_density` is the engine divisor (lab Sensitivity gain converted).
    /// `max_velocity` is the lab P-VeloMax cap used by Velocity / VelocityC.
    pub fn particle_eval(&mut self, mode: u32, max_density: f32, max_velocity: f32) {
        let count = self.count;
        if mode == MODE_NOISE && self.params.turb_blur <= 0.0 {
            crate::particles::render_modes::eval_noise_analytic(
                &self.x,
                &self.y,
                count,
                max_density,
                &self.params,
                self.time,
                self.rotation,
                self.bias_x,
                self.bias_y,
                &mut self.particle_values,
            );
            return;
        }
        crate::particles::render_modes::eval(
            mode,
            &self.x,
            &self.y,
            &self.vx,
            &self.vy,
            &self.radius,
            count,
            self.params.particle_radius,
            max_density,
            max_velocity,
            self.params.turb_min_scale,
            self.params.turb_max_scale,
            &self.field,
            &mut self.particle_values,
        );
    }

    pub fn particle_values(&self) -> &[f32] {
        &self.particle_values[..self.count]
    }

    pub fn particle_value_buf(&self) -> &[f32] {
        &self.particle_values
    }

    pub fn grid_value_buf(&self) -> &[f32] {
        self.grid.value_buf()
    }

    /// Fixed 128×128 turbulence field. The allocation does not move after [`Self::new`].
    pub fn field(&self) -> &[f32] {
        &self.field
    }
}

fn wrap_tau(a: f32) -> f32 {
    let t = std::f32::consts::TAU;
    let mut r = a % t;
    if r < 0.0 {
        r += t;
    }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::params::{behavior, Params};

    fn quiet(count: usize) -> ParticleSystem {
        let mut ps = ParticleSystem::new(32);
        ps.set_count(count);
        ps.params = Params::default();
        ps.params.velocity_damping = 1.0;
        ps.params.velocity_threshold = 0.0;
        ps.params.position_threshold = 0.0;
        ps.params.collision_repulsion = 0.0;
        ps.params.boundary_repulsion = 0.0;
        ps.params.turb_strength = 0.0;
        ps.params.turb_affect_position = false;
        ps.params.turb_affect_scale = false;
        ps.params.turb_scale_field = false;
        ps.params.voronoi_strength = 0.0;
        ps.params.flip_ratio = -1.0;
        ps.params.organic_behavior = behavior::NONE;
        ps.params.gravity_x = 0.0;
        ps.params.gravity_y = 0.0;
        ps
    }

    #[test]
    fn integration_advances_position_by_velocity() {
        let mut ps = quiet(1);
        ps.x[0] = 0.5;
        ps.y[0] = 0.5;
        ps.vx[0] = 0.2;
        ps.vy[0] = 0.0;
        ps.step(0.1);
        assert!(
            (ps.x[0] - 0.52).abs() < 1e-4,
            "expected x=0.52, got {}",
            ps.x[0]
        );
        assert!((ps.vx[0] - 0.2).abs() < 1e-4);
    }

    #[test]
    fn flip_changes_velocity_when_ratio_positive() {
        let mut ps = quiet(2);
        ps.x[0] = 0.5;
        ps.y[0] = 0.5;
        ps.x[1] = 0.5;
        ps.y[1] = 0.5;
        ps.vx[0] = 0.5;
        ps.vx[1] = -0.5;
        ps.params.flip_ratio = 0.0;
        ps.params.flip_iterations = 8;
        ps.params.flip_grid = 32;
        let before = ps.vx[0];
        ps.step(1.0 / 60.0);
        assert!(
            (ps.vx[0] - before).abs() > 1e-3,
            "PIC at ratio 0 should replace opposing velocities, vx={}",
            ps.vx[0]
        );
    }

    #[test]
    fn zero_particle_count_still_advances_rotation() {
        let mut ps = quiet(0);
        ps.set_count(0);
        ps.params.turb_strength = 7.0;
        ps.params.turb_rot_speed = 0.173;
        ps.params.turb_speed = 1.0;
        ps.rotation = 0.0;
        ps.time = 0.0;
        for _ in 0..60 {
            ps.step(1.0 / 60.0);
        }
        assert!(
            ps.rotation.abs() > 0.1,
            "T-RotSpd must advance with P-Count=0, rotation={}",
            ps.rotation
        );
        assert!(
            ps.time > 0.5,
            "T-Speed must advance time with P-Count=0, time={}",
            ps.time
        );
    }

    #[test]
    fn size_only_turbulence_decays_velocity() {
        let mut ps = quiet(1);
        ps.params.turb_affect_scale = true;
        ps.params.turb_affect_position = false;
        ps.params.turb_scale_field = false;
        ps.params.turb_strength = 4.76;
        // Tick half-life amount that yields mult 0.99 (N_min=2).
        // a = log(0.99)/log(0.5) * N_min
        ps.params.turb_decay = ((0.99f32).ln() / (0.5f32).ln()) * 2.0;
        ps.params.turb_decay_sign = 0.0;
        ps.params.turb_blur = 0.89;
        ps.params.turb_pattern = crate::config::params::pattern::CIRCLES;
        ps.params.turb_scale = 1.52;
        ps.params.turb_speed = 1.386;
        ps.params.turb_pull = 1.0;
        ps.x[0] = 0.5;
        ps.y[0] = 0.5;
        ps.vx[0] = 0.5;
        ps.vy[0] = 0.0;
        ps.step(1.0 / 60.0);
        assert!(
            (ps.vx[0] - 0.495).abs() < 1e-4,
            "Size-only must apply T-Decay, got vx={}",
            ps.vx[0]
        );
    }

    #[test]
    fn flip_pic_preserves_velocity_when_damping_is_one() {
        let mut ps = quiet(1);
        ps.params.flip_ratio = 1.0;
        ps.params.flip_iterations = 20;
        ps.params.flip_grid = 32;
        ps.params.flip_gas = 2.0;
        ps.params.velocity_damping = 1.0;
        ps.params.boundary_restitution = 1.0;
        ps.params.boundary_damping = 1.0;
        ps.x[0] = 0.5;
        ps.y[0] = 0.5;
        ps.vx[0] = 0.4;
        ps.vy[0] = 0.0;
        ps.step(1.0 / 60.0);
        assert!(
            (ps.vx[0] - 0.4).abs() < 1e-3,
            "PIC identity must not apply gas 0.8 damping; vx={}",
            ps.vx[0]
        );
    }

    #[test]
    fn bouncing_balls_fall_under_gravity_with_flip() {
        let mut ps = quiet(3);
        ps.params.gravity_y = -1.0;
        ps.params.gravity_enabled = true;
        ps.params.flip_ratio = 1.0;
        ps.params.flip_iterations = 20;
        ps.params.flip_grid = 32;
        ps.params.rest_density = 3.6;
        ps.params.particle_radius = 0.05;
        ps.params.collision_repulsion = 5.0;
        ps.params.collision_restitution = 1.0;
        ps.params.collision_grid = 16;
        ps.params.max_velocity = 1.0;
        ps.params.boundary_damping = 0.8;
        ps.params.boundary_restitution = 1.0;
        ps.params.velocity_threshold = 0.001;
        ps.params.position_threshold = 0.0001;
        ps.x[0] = 0.35;
        ps.y[0] = 0.65;
        ps.x[1] = 0.50;
        ps.y[1] = 0.70;
        ps.x[2] = 0.65;
        ps.y[2] = 0.65;
        for i in 0..3 {
            ps.radius[i] = 0.05;
            ps.vx[i] = 0.0;
            ps.vy[i] = 0.0;
        }
        let y0 = [ps.y[0], ps.y[1], ps.y[2]];
        for _ in 0..90 {
            ps.step(0.032);
        }
        let fell = (0..3).any(|i| ps.y[i] < y0[i] - 0.02);
        assert!(
            fell,
            "balls should fall under gravity with FLIP on; y0={y0:?} y={:?}",
            &ps.y[..3]
        );
    }

    #[test]
    fn attract_impulse_survives_flip_toward_target() {
        let mut ps = quiet(3);
        ps.params.flip_ratio = 1.0;
        ps.params.flip_iterations = 20;
        ps.params.flip_grid = 32;
        ps.params.rest_density = 3.6;
        ps.params.particle_radius = 0.05;
        ps.params.collision_repulsion = 5.0;
        ps.params.max_velocity = 1.0;
        ps.params.gravity_y = 0.0;
        ps.x[0] = 0.30;
        ps.y[0] = 0.50;
        ps.x[1] = 0.70;
        ps.y[1] = 0.50;
        ps.x[2] = 0.50;
        ps.y[2] = 0.70;
        for i in 0..3 {
            ps.radius[i] = 0.05;
        }
        let dist = |e: &ParticleSystem, i: usize| {
            let dx = e.x[i] - 0.5;
            let dy = e.y[i] - 0.5;
            (dx * dx + dy * dy).sqrt()
        };
        let before: Vec<f32> = (0..3).map(|i| dist(&ps, i)).collect();
        for _ in 0..45 {
            for i in 0..3 {
                let dx = ps.x[i] - 0.5;
                let dy = ps.y[i] - 0.5;
                let d = (dx * dx + dy * dy).sqrt().max(1e-6);
                ps.vx[i] = -dx / d * 0.25;
                ps.vy[i] = -dy / d * 0.25;
            }
            ps.step(0.032);
        }
        let after: Vec<f32> = (0..3).map(|i| dist(&ps, i)).collect();
        let improved = (0..3).filter(|&i| after[i] < before[i] - 0.02).count();
        assert!(
            improved >= 2,
            "attract should pull balls inward through FLIP; before={before:?} after={after:?}"
        );
    }

    fn ring_spawn(ps: &mut ParticleSystem, boundary_radius: f32) {
        let n = ps.count;
        let rings = (n as f32).sqrt().ceil() as usize;
        let particles_per_ring = (n + rings - 1) / rings;
        let spawn_radius = boundary_radius * 0.95;
        let mut index = 0usize;
        for ring in 0..rings {
            if index >= n {
                break;
            }
            let ring_radius = spawn_radius * (ring + 1) as f32 / rings as f32;
            let mut ring_particles = particles_per_ring * (ring + 1) / 2;
            ring_particles = ring_particles.min(n - index);
            for i in 0..ring_particles {
                if index >= n {
                    break;
                }
                let angle = i as f32 / ring_particles as f32 * std::f32::consts::TAU;
                ps.x[index] = 0.5 + angle.cos() * ring_radius;
                ps.y[index] = 0.5 + angle.sin() * ring_radius;
                ps.vx[index] = 0.0;
                ps.vy[index] = 0.0;
                index += 1;
            }
        }
    }

    /// Screen-space clockwise is positive: y grows downward, so L = rx*vy - ry*vx.
    fn mean_clockwise(ps: &ParticleSystem) -> f32 {
        let n = ps.count.max(1) as f32;
        let mut cx = 0.0;
        let mut cy = 0.0;
        for i in 0..ps.count {
            cx += ps.x[i];
            cy += ps.y[i];
        }
        cx /= n;
        cy /= n;
        let mut spin = 0.0;
        for i in 0..ps.count {
            let rx = ps.x[i] - cx;
            let ry = ps.y[i] - cy;
            spin += rx * ps.vy[i] - ry * ps.vx[i];
        }
        spin / n
    }

    #[test]
    fn swarm_ring_does_not_pick_up_clockwise_spin() {
        // Swarm_01: rings spawn clockwise on screen, alignment is strong, and
        // collision is on. Updating vx inside the neighbor loop used to lock
        // that order into a clockwise current (spin about +0.02 after 8s).
        // The JS pass writes forces only after every particle has been scored.
        let mut ps = ParticleSystem::new(360);
        ps.set_count(360);
        ps.params = Params::default();
        ps.params.velocity_damping = 1.0;
        ps.params.velocity_threshold = 0.0;
        ps.params.position_threshold = 0.0;
        ps.params.max_velocity = 1.0;
        ps.params.particle_radius = 0.008;
        ps.params.collision_grid = 10;
        ps.params.collision_repulsion = 0.5;
        ps.params.collision_restitution = 0.8;
        ps.params.rest_density = 2.0;
        ps.params.boundary_repulsion = 0.0;
        ps.params.boundary_radius = 0.5;
        ps.params.boundary_damping = 0.8;
        ps.params.boundary_restitution = 1.0;
        ps.params.turb_strength = 0.0;
        ps.params.turb_affect_position = false;
        ps.params.turb_affect_scale = false;
        ps.params.turb_scale_field = false;
        ps.params.voronoi_strength = 0.0;
        ps.params.flip_ratio = -1.0;
        ps.params.gravity_x = 0.0;
        ps.params.gravity_y = 0.0;
        ps.params.organic_behavior = behavior::SWARM;
        ps.params.organic_radius = 66.405;
        ps.params.organic_swarm_cohesion = 2.0;
        ps.params.organic_swarm_alignment = 2.0;
        ps.params.organic_swarm_separation = 1.48;
        ps.params.organic_swarm_max_speed = 0.763;
        ring_spawn(&mut ps, 0.5);
        for _ in 0..480 {
            ps.step(1.0 / 60.0);
        }
        let spin = mean_clockwise(&ps);
        assert!(
            spin < 0.005,
            "swarm should not develop a clockwise current, spin={spin}"
        );
    }

    fn swarm01_base(count: usize) -> ParticleSystem {
        let mut ps = ParticleSystem::new(count);
        ps.set_count(count);
        ps.params = Params::default();
        ps.params.velocity_damping = 1.0;
        ps.params.velocity_threshold = 0.0;
        ps.params.position_threshold = 0.0;
        ps.params.max_velocity = 1.0;
        ps.params.particle_radius = 0.008;
        ps.params.collision_grid = 10;
        ps.params.collision_repulsion = 0.5;
        ps.params.collision_restitution = 0.8;
        ps.params.rest_density = 2.0;
        ps.params.boundary_radius = 0.5;
        ps.params.boundary_damping = 0.8;
        ps.params.boundary_restitution = 1.0;
        ps.params.boundary_repulsion = 0.0;
        ps.params.gravity_x = 0.0;
        ps.params.gravity_y = 0.0;
        ps.params.flip_ratio = -1.0;
        ps.params.voronoi_strength = 0.0;
        ps.params.organic_behavior = behavior::SWARM;
        ps.params.organic_radius = 66.405;
        ps.params.organic_swarm_cohesion = 2.0;
        ps.params.organic_swarm_alignment = 2.0;
        ps.params.organic_swarm_separation = 1.48;
        ps.params.organic_swarm_max_speed = 0.763;
        ps.params.turb_strength = 0.19;
        ps.params.turb_scale = 3.0;
        ps.params.turb_speed = 1.0;
        ps.params.turb_rot_speed = 0.0;
        ps.params.turb_pull = 1.0;
        ps.params.turb_decay = ((0.99f32).ln() / (0.5f32).ln()) * 2.0;
        ps.params.turb_decay_sign = 0.0;
        ps.params.turb_freq = 2.0;
        ps.params.turb_pattern = crate::config::params::pattern::WAVES;
        ps.params.turb_contrast = 0.5;
        ps.params.turb_phase_speed = -1.0;
        ps.params.turb_blur = 0.8;
        ps.params.turb_min_scale = 0.008;
        ps.params.turb_max_scale = 0.04;
        ps.params.turb_affect_position = false;
        ps.params.turb_affect_scale = true;
        ps.params.turb_scale_field = false;
        ps.params.turb_offset_x = 0.0;
        ps.params.turb_offset_y = 0.0;
        ps.params.turb_bias_strength = 0.3;
        ring_spawn(&mut ps, 0.5);
        for i in 0..count {
            ps.radius[i] = 0.008;
        }
        ps
    }

    #[test]
    fn swarm01_size_wave_keeps_negative_field_at_min_size() {
        // Size is `black + tone * (white - black)` with tone = noise clamped 0..1.
        // Noise is [-1, 1], so the negative lobe is T-Size B and only positive crests grow.
        // `(noise + 1) / 2` made the average particle mid-size (Gate_02 looked
        // bulky; Swarm_01 could not pack small and then get pushed).
        let mut ps = swarm01_base(220);
        ps.step(1.0 / 60.0);
        let mut at_min = 0usize;
        let mut peak = 0.0_f32;
        for i in 0..ps.count {
            if ps.radius[i] <= ps.params.turb_min_scale + 1e-4 {
                at_min += 1;
            }
            peak = peak.max(ps.radius[i]);
        }
        let min_frac = at_min as f32 / ps.count as f32;
        assert!(
            min_frac > 0.35,
            "negative field samples should sit on T-Size B, fraction={min_frac} peak={peak}"
        );
        assert!(
            peak > 0.02,
            "positive crests should grow toward T-Size W, peak={peak}"
        );
    }

    #[test]
    fn size_off_drops_white_scale_back_to_particle_radius() {
        // Size writes per-particle radii. Turning it off used to leave those
        // samples in place (often T-White). Contact, the wall, and the theme
        // then kept the wide spacing until P-Size was moved, which refilled
        // the buffer. Off means every radius is P-Size.
        let mut ps = swarm01_base(8);
        ps.step(1.0 / 60.0);
        ps.params.turb_affect_scale = false;
        ps.params.turb_affect_position = false;
        ps.params.turb_scale_field = false;
        ps.params.particle_radius = 0.01;
        for i in 0..ps.count {
            ps.radius[i] = ps.params.turb_max_scale;
        }
        ps.step(1.0 / 60.0);
        for i in 0..ps.count {
            let r = ps.radius[i];
            assert!(
                (r - 0.01).abs() < 1e-5,
                "size off should restore P-Size, radius[{i}]={r}"
            );
        }
    }

    #[test]
    fn r_size_uses_variable_radii_when_g_mode_none() {
        // R Size writes the radius buffer. G-Mode None still honors that
        // one-shot spread for collision, the wall, and the theme.
        let mut ps = swarm01_base(4);
        ps.params.turb_affect_scale = false;
        ps.params.gravity_mode = crate::config::params::gravity_mode::NONE;
        ps.params.particle_radius = 0.008;
        for i in 0..ps.count {
            ps.radius[i] = 0.008;
        }
        assert!(
            !ps.use_variable_radii(),
            "uniform P-Size with G-Mode none should keep equal radii"
        );
        assert!(ps.randomize_radii(0.02, 0.03));
        assert!(
            ps.use_variable_radii(),
            "R Size should keep per-particle radii with G-Mode none"
        );
        for i in 0..ps.count {
            ps.radius[i] = ps.params.particle_radius;
        }
        assert!(
            !ps.use_variable_radii(),
            "restoring P-Size should drop the R Size gate"
        );
    }

    #[test]
    fn r_size_collision_separates_when_g_mode_none() {
        let mut uniform = swarm01_base(2);
        uniform.params.turb_affect_scale = false;
        uniform.params.turb_affect_position = false;
        uniform.params.turb_strength = 0.0;
        uniform.params.gravity_mode = crate::config::params::gravity_mode::NONE;
        uniform.params.organic_behavior = behavior::NONE;
        uniform.params.particle_radius = 0.008;
        uniform.params.rest_density = 0.0;
        uniform.params.collision_repulsion = 2.0;
        uniform.x[0] = 0.5;
        uniform.y[0] = 0.5;
        uniform.x[1] = 0.53;
        uniform.y[1] = 0.5;
        uniform.vx[0] = 0.0;
        uniform.vy[0] = 0.0;
        uniform.vx[1] = 0.0;
        uniform.vy[1] = 0.0;
        uniform.radius[0] = 0.008;
        uniform.radius[1] = 0.008;
        uniform.step(1.0 / 60.0);
        let gap_uniform = (uniform.x[1] - uniform.x[0]).abs();

        let mut spread = swarm01_base(2);
        spread.params.turb_affect_scale = false;
        spread.params.turb_affect_position = false;
        spread.params.turb_strength = 0.0;
        spread.params.gravity_mode = crate::config::params::gravity_mode::NONE;
        spread.params.organic_behavior = behavior::NONE;
        spread.params.particle_radius = 0.008;
        spread.params.rest_density = 0.0;
        spread.params.collision_repulsion = 2.0;
        spread.x[0] = 0.5;
        spread.y[0] = 0.5;
        spread.x[1] = 0.53;
        spread.y[1] = 0.5;
        spread.vx[0] = 0.0;
        spread.vy[0] = 0.0;
        spread.vx[1] = 0.0;
        spread.vy[1] = 0.0;
        assert!(spread.randomize_radii(0.02, 0.03));
        spread.step(1.0 / 60.0);
        let gap_spread = (spread.x[1] - spread.x[0]).abs();

        assert!(
            (gap_uniform - 0.03).abs() < 1e-4,
            "P-Size pair should stay 0.03 apart, gap={gap_uniform}"
        );
        assert!(
            gap_spread > gap_uniform + 0.001,
            "R Size pair should collide at the larger radii, uniform={gap_uniform} spread={gap_spread}"
        );
    }

    fn park_on_rim(ps: &mut ParticleSystem, angle: f32) {
        let radius = ps.params.particle_radius;
        let safe = ps.params.boundary_radius - radius - 0.001;
        ps.x[0] = ps.params.boundary_cx + angle.cos() * safe;
        ps.y[0] = ps.params.boundary_cy + angle.sin() * safe;
        ps.vx[0] = 0.0;
        ps.vy[0] = 0.0;
        ps.radius[0] = radius;
    }

    fn rim_dist(ps: &ParticleSystem) -> f32 {
        let dx = ps.x[0] - ps.params.boundary_cx;
        let dy = ps.y[0] - ps.params.boundary_cy;
        (dx * dx + dy * dy).sqrt()
    }

    /// A particle parked on the diagonal sits in a PIC cell whose center is
    /// outside the circle. That cell was marked solid and its velocity forced
    /// to 0, so gravity, repulsion, and turbulence never integrated. Flip 0
    /// skips that pass and does move.
    #[test]
    fn flip_one_releases_rim_particle_under_inward_force() {
        let steps = 30;
        let dt = 1.0 / 60.0;
        let run = |flip: f32, repulsion: f32, gravity: bool, turb: bool| {
            let mut ps = quiet(1);
            ps.params.flip_ratio = flip;
            ps.params.flip_grid = 32;
            ps.params.flip_iterations = 20;
            ps.params.boundary_radius = 0.5;
            ps.params.boundary_repulsion = repulsion;
            ps.params.particle_radius = 0.01;
            ps.params.max_velocity = 1.0;
            park_on_rim(&mut ps, std::f32::consts::FRAC_PI_4);
            if gravity {
                let dx = ps.params.boundary_cx - ps.x[0];
                let dy = ps.params.boundary_cy - ps.y[0];
                let d = (dx * dx + dy * dy).sqrt().max(1e-6);
                ps.params.gravity_x = dx / d * 4.0;
                ps.params.gravity_y = dy / d * 4.0;
                ps.params.gravity_enabled = true;
            }
            if turb {
                ps.params.turb_affect_position = true;
                ps.params.turb_strength = 8.0;
                ps.params.turb_pull = 1.0;
                ps.params.turb_scale = 3.0;
                ps.params.turb_decay = 0.0;
                ps.params.turb_decay_sign = 0.0;
                ps.params.turb_blur = 0.0;
            }
            let start = rim_dist(&ps);
            for _ in 0..steps {
                ps.step(dt);
            }
            let dist = rim_dist(&ps);
            (start - dist, dist)
        };

        let drop = |label: &str, flip: f32, repulsion: f32, gravity: bool, turb: bool| {
            let (inward, dist) = run(flip, repulsion, gravity, turb);
            assert!(
                inward > 0.02,
                "{label} should leave the wall, inward={inward} dist={dist}"
            );
        };
        drop("flip 0 gravity", 0.0, 0.0, true, false);
        drop("flip 1 gravity", 1.0, 0.0, true, false);
        drop("flip 0 repulsion", 0.0, 1.0, false, false);
        drop("flip 1 repulsion", 1.0, 1.0, false, false);
        drop("flip 0 turbulence", 0.0, 0.0, false, true);
        drop("flip 1 turbulence", 1.0, 0.0, false, true);
    }

    #[test]
    fn flip_one_pile_leaves_wall_when_gravity_reverses() {
        let mut ps = ParticleSystem::new(200);
        let count = 160;
        ps.set_count(count);
        ps.params.flip_ratio = 1.0;
        ps.params.flip_grid = 32;
        ps.params.flip_iterations = 20;
        ps.params.gravity_enabled = true;
        ps.params.gravity_y = -1.5;
        ps.params.velocity_damping = 0.98;
        ps.params.velocity_threshold = 0.001;
        ps.params.position_threshold = 0.0001;
        ps.params.collision_repulsion = 0.5;
        ps.params.collision_restitution = 0.8;
        ps.params.collision_grid = 10;
        ps.params.particle_radius = 0.012;
        ps.params.boundary_radius = 0.5;
        ps.params.boundary_damping = 0.95;
        ps.params.boundary_restitution = 0.8;
        ps.params.boundary_repulsion = 0.1;
        ps.params.max_velocity = 1.0;
        ps.params.turb_strength = 0.0;
        ps.params.turb_affect_position = false;
        ps.params.organic_behavior = behavior::NONE;
        let mut seed = 1u32;
        for i in 0..count {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let ang = ((seed >> 8) as f32 / 16_777_216.0) * std::f32::consts::TAU;
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let rad = 0.05 + ((seed >> 8) as f32 / 16_777_216.0) * 0.40;
            ps.x[i] = 0.5 + ang.cos() * rad;
            ps.y[i] = 0.5 + ang.sin() * rad;
            ps.vx[i] = 0.0;
            ps.vy[i] = 0.0;
            ps.radius[i] = 0.012;
        }
        let dt = 1.0 / 60.0;
        for _ in 0..180 {
            ps.step(dt);
        }
        let on_bottom = |e: &ParticleSystem| {
            (0..count)
                .filter(|&i| {
                    let dx = e.x[i] - 0.5;
                    let dy = e.y[i] - 0.5;
                    let dist = (dx * dx + dy * dy).sqrt();
                    e.y[i] < 0.28 && dist > 0.42
                })
                .count()
        };
        let piled = on_bottom(&ps);
        ps.params.gravity_y = 1.5;
        for _ in 0..120 {
            ps.step(dt);
        }
        let still = on_bottom(&ps);
        assert!(
            piled > 20,
            "particles should settle on the bottom under gravity, count={piled}"
        );
        assert!(
            still * 2 < piled,
            "a reversed gravity should pull the pile off the wall, before={piled} after={still}"
        );

        ps.params.gravity_y = -1.5;
        for _ in 0..120 {
            ps.step(dt);
        }
        let stuck_again = on_bottom(&ps);
        assert!(stuck_again > 20, "pile should reform, count={stuck_again}");
        ps.params.gravity_x = 0.0;
        ps.params.gravity_y = 0.0;
        ps.params.velocity_damping = 1.0;
        let mut pushed = [0usize; 200];
        let mut touched = 0usize;
        let mut mean_before = 0.0f32;
        for i in 0..count {
            let dx = ps.x[i] - 0.5;
            let dy = ps.y[i] - 0.5;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist > 0.40 {
                let d = dist.max(1e-6);
                ps.vx[i] = -dx / d * 0.5;
                ps.vy[i] = -dy / d * 0.5;
                pushed[touched] = i;
                touched += 1;
                mean_before += dist;
            }
        }
        assert!(touched > 10, "expected rim particles to push, count={touched}");
        mean_before /= touched as f32;
        for _ in 0..20 {
            ps.step(dt);
        }
        let mut mean_after = 0.0f32;
        for i in 0..touched {
            let idx = pushed[i];
            let dx = ps.x[idx] - 0.5;
            let dy = ps.y[idx] - 0.5;
            mean_after += (dx * dx + dy * dy).sqrt();
        }
        mean_after /= touched as f32;
        assert!(
            mean_before - mean_after > 0.05,
            "an inward push should release the rim, before={mean_before} after={mean_after}"
        );
    }

    #[test]
    fn organic_swarm_pushes_neighbors_apart() {
        let mut ps = quiet(2);
        ps.x[0] = 0.50;
        ps.y[0] = 0.50;
        ps.x[1] = 0.52;
        ps.y[1] = 0.50;
        ps.params.organic_behavior = behavior::SWARM;
        ps.params.organic_radius = 30.0;
        ps.params.organic_swarm_cohesion = 0.0;
        ps.params.organic_swarm_alignment = 0.0;
        ps.params.organic_swarm_separation = 2.0;
        ps.params.organic_swarm_max_speed = 1.0;
        ps.step(1.0 / 60.0);
        assert!(ps.vx[0] < 0.0, "left particle should move away, vx={}", ps.vx[0]);
        assert!(ps.vx[1] > 0.0, "right particle should move away, vx={}", ps.vx[1]);
    }

    /// Lab default: Classic Drop, blur 0, Size on, Proximity. The 128² paint
    /// is what dropped the frame; forces already sample at the particle.
    #[test]
    fn classic_drop_blur_zero_skips_the_grid() {
        use crate::config::params::pattern;
        use crate::grid::MODE_PROXIMITY;
        use crate::particles::turbulences::turbulence_manager::sample_analytic;

        let mut ps = ParticleSystem::new(500);
        ps.set_count(500);
        ps.set_grid_mode(MODE_PROXIMITY);
        ps.params.turb_strength = 4.0;
        ps.params.turb_scale = 3.0;
        ps.params.turb_speed = 1.0;
        ps.params.turb_pull = 1.0;
        ps.params.turb_freq = 2.0;
        ps.params.turb_pattern = pattern::CLASSIC_DROP;
        ps.params.turb_contrast = 0.5;
        ps.params.turb_blur = 0.0;
        ps.params.turb_phase_speed = -1.0;
        ps.params.turb_affect_position = false;
        ps.params.turb_affect_scale = true;
        ps.params.turb_min_scale = 0.008;
        ps.params.turb_max_scale = 0.03;
        ps.params.collision_repulsion = 0.0;
        for i in 0..500 {
            ps.x[i] = (i % 25) as f32 / 25.0;
            ps.y[i] = (i / 25) as f32 / 20.0;
            ps.radius[i] = 0.01;
        }
        ps.step(1.0 / 60.0);
        assert!(
            ps.field().iter().all(|v| *v == 0.0),
            "blur 0 must not rasterize classic drop"
        );
        let mut lo = f32::MAX;
        let mut hi = f32::MIN;
        for r in ps.radius.iter().take(500) {
            lo = lo.min(*r);
            hi = hi.max(*r);
        }
        assert!(
            hi - lo > 1e-4,
            "size should still follow the direct sample, span {lo}..{hi}"
        );

        ps.x[0] = 0.2;
        ps.y[0] = 0.8;
        ps.set_cells(&[10.0, 10.0, 20.0, 20.0]);
        ps.grid_eval(MODE_NOISE, 100.0, 100.0, 0.01, 1.0, true, 10);
        let sample = sample_analytic(
            &ps.params,
            0.2,
            0.8,
            ps.time,
            ps.rotation,
            ps.bias_x,
            ps.bias_y,
        );
        let cell = ps.grid_values()[0];
        assert!(
            (cell - sample * 2.2).abs() < 1e-4,
            "noise cell {cell} should be the direct sample {sample}"
        );
        ps.particle_eval(MODE_NOISE, 1.0, 1.0);
        let level = ps.particle_values()[0];
        let expect = (sample * 2.2).clamp(0.0, 1.0);
        assert!(
            (level - expect).abs() < 1e-4,
            "particle theme {level} should be the direct sample {expect}"
        );

        ps.params.turb_blur = 0.8;
        ps.set_grid_mode(MODE_PROXIMITY);
        ps.step(1.0 / 60.0);
        assert!(
            ps.field().iter().any(|v| v.abs() > 1e-4),
            "blur above 0 still paints the ring grid"
        );
    }

    #[test]
    fn size_drag_small_loses_more_speed_than_large() {
        let mut ps = swarm01_base(2);
        ps.params.gravity_mode = crate::config::params::gravity_mode::BUOYANCY;
        ps.params.velocity_damping = 0.9;
        ps.params.particle_radius = 0.01;
        // mean 0.0125, s = 0.4 and 1.6
        ps.radius[0] = 0.005;
        ps.radius[1] = 0.02;
        ps.vx[0] = 1.0;
        ps.vy[0] = 0.0;
        ps.vx[1] = 1.0;
        ps.vy[1] = 0.0;
        ps.damp();
        assert!(
            ps.vx[0] < ps.vx[1],
            "small should lose more speed; small={} large={}",
            ps.vx[0],
            ps.vx[1]
        );
        // mean = 0.0125, s = 0.4 and 1.6
        let expect_small = 0.9f32.powf(1.0 / 0.4);
        let expect_large = 0.9f32.powf(1.0 / 1.6);
        assert!((ps.vx[0] - expect_small).abs() < 1e-5, "small {}", ps.vx[0]);
        assert!((ps.vx[1] - expect_large).abs() < 1e-5, "large {}", ps.vx[1]);
    }

    #[test]
    fn size_drag_retain_one_keeps_speed() {
        let mut ps = swarm01_base(2);
        ps.params.gravity_mode = crate::config::params::gravity_mode::WEIGHTS;
        ps.params.velocity_damping = 1.0;
        ps.radius[0] = 0.005;
        ps.radius[1] = 0.02;
        ps.vx[0] = 0.4;
        ps.vy[0] = -0.3;
        ps.vx[1] = 0.4;
        ps.vy[1] = -0.3;
        ps.damp();
        assert!((ps.vx[0] - 0.4).abs() < 1e-6);
        assert!((ps.vy[0] + 0.3).abs() < 1e-6);
        assert!((ps.vx[1] - 0.4).abs() < 1e-6);
        assert!((ps.vy[1] + 0.3).abs() < 1e-6);
    }

    #[test]
    fn size_drag_none_mode_stays_uniform() {
        let mut ps = swarm01_base(2);
        ps.params.gravity_mode = crate::config::params::gravity_mode::NONE;
        ps.params.velocity_damping = 0.9;
        ps.radius[0] = 0.005;
        ps.radius[1] = 0.02;
        ps.vx[0] = 1.0;
        ps.vx[1] = 1.0;
        ps.damp();
        assert!((ps.vx[0] - 0.9).abs() < 1e-6);
        assert!((ps.vx[1] - 0.9).abs() < 1e-6);
    }
}
