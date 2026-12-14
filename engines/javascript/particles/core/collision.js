import { eventBus } from '../../../util/eventManager.js';

export class Collision {
  constructor({
    enabled = true,
    gridSizeCollision = 10,
    repulsion = 0.5,
    damping = 0.3,
    particleRestitution = 0.8,
    particleRadius = 0.01,
    contactDampEnabled = true,
    corrCapEnabled = true,
    gravitySinkEnabled = false,
  } = {}) {
    this.enabled = enabled;
    this.gridSizeCollision = gridSizeCollision;
    this.cellSize = 1 / this.gridSizeCollision;
    this.repulsion = repulsion;
    this.damping = damping;
    this.particleRestitution = particleRestitution;
    this.particleRadius = particleRadius;
    this.contactDampEnabled = contactDampEnabled;
    this.corrCapEnabled = corrCapEnabled;
    this.gravitySinkEnabled = gravitySinkEnabled;

    // INITIALIZE THIS - it was missing
    this.grid = [];
    for (let i = 0; i < this.gridSizeCollision * this.gridSizeCollision; i++) {
      this.grid.push([]);
    }

    this.particleSystem = null;

    // Assuming initializeGrid exists and needs to be called
    this.initializeGrid(); // Call initial grid setup

    // Subscribe to parameter updates
    eventBus.on('simParamsUpdated', this.handleParamsUpdate.bind(this));
  }

  // Add handler for simParams updates
  handleParamsUpdate({ simParams }) {
    if (simParams?.collision) {
      const previousGridSize = this.gridSizeCollision;

      this.enabled = simParams.collision.enabled ?? this.enabled;
      this.gridSizeCollision = simParams.collision.gridSizeCollision ?? this.gridSizeCollision;
      this.repulsion = simParams.collision.repulsion ?? this.repulsion;
      this.particleRestitution = simParams.collision.particleRestitution ?? this.particleRestitution;
      this.particleRadius = simParams.collision.particleRadius ?? this.particleRadius;
      // Legacy presets stored retain (~0.98). Amount semantics: 0=none, 1=full.
      let damp = simParams.collision.damping ?? this.damping;
      if (damp > 0.9) damp = 0.3;
      this.damping = damp;
      this.contactDampEnabled = simParams.collision.contactDampEnabled ?? this.contactDampEnabled;
      this.corrCapEnabled = simParams.collision.corrCapEnabled ?? this.corrCapEnabled;
      this.gravitySinkEnabled = simParams.collision.gravitySinkEnabled ?? this.gravitySinkEnabled;

      // Re-initialize grid if gridSize has changed
      if (this.gridSizeCollision !== previousGridSize && typeof this.initializeGrid === 'function') {
        console.log(`Collision: Grid size changed from ${previousGridSize} to ${this.gridSizeCollision}. Reinitializing grid.`);
        this.initializeGrid(); // Assuming this method exists to handle grid resizing
      }
    }
    // console.log(`Collision updated: enabled=${this.enabled}, gridSize=${this.gridSizeCollision}, repulsion=${this.repulsion}, restitution=${this.particleRestitution}`);
  }

  // Add initializeGrid method if it doesn't exist (or update existing one)
  initializeGrid() {
    this.cellSize = 1 / this.gridSizeCollision;
    // Reset grid array based on new size
    this.grid = [];
    const gridCellCount = this.gridSizeCollision * this.gridSizeCollision;
    for (let i = 0; i < gridCellCount; i++) {
      this.grid.push([]);
    }
    // console.log(`Collision grid initialized with size ${this.gridSizeCollision}x${this.gridSizeCollision}`); // REMOVED
  }

  update(particles, velocitiesX, velocitiesY, sx = 1, sy = 1) {
    if (!this.enabled) return;

    this.metricScaleX = sx > 1e-8 ? sx : 1;
    this.metricScaleY = sy > 1e-8 ? sy : 1;
    this.updateGrid(particles);
    this.resolveCollisions(particles, velocitiesX, velocitiesY);
  }

  updateGrid(particles) {
    // Reset grid at the start of each update
    this.grid = [];
    for (let i = 0; i < this.gridSizeCollision * this.gridSizeCollision; i++) {
      this.grid.push([]);
    }

    const sx = this.metricScaleX ?? 1;
    const sy = this.metricScaleY ?? 1;

    // Then add particles to grid cells in the framebuffer metric
    const numParticles = particles.length / 2;
    for (let i = 0; i < numParticles; i++) {
      const x = particles[i * 2] * sx;
      const y = particles[i * 2 + 1] * sy;

      // Ensure coordinates are within bounds
      if (x < 0 || x > 1 || y < 0 || y > 1) continue;

      const cellX = Math.floor(x * this.gridSizeCollision);
      const cellY = Math.floor(y * this.gridSizeCollision);
      const cellIndex = cellY * this.gridSizeCollision + cellX;

      // Ensure the cell exists before pushing
      if (this.grid[cellIndex]) {
        this.grid[cellIndex].push(i);
      }
    }
  }

  resolveCollisions(particles, velocitiesX, velocitiesY) {
    for (let cellIndex = 0; cellIndex < this.grid.length; cellIndex++) {
      this.checkCellCollisions(cellIndex, particles, velocitiesX, velocitiesY);
    }
  }

  checkCellCollisions(cellIndex, particles, velocitiesX, velocitiesY) {
    const cell = this.grid[cellIndex];
    const x = cellIndex % this.gridSizeCollision;
    const y = Math.floor(cellIndex / this.gridSizeCollision);

    for (let i = 0; i < cell.length; i++) {
      const particleI = cell[i];

      // Same cell
      for (let j = i + 1; j < cell.length; j++) {
        this.resolveCollision(
          particleI,
          cell[j],
          particles,
          velocitiesX,
          velocitiesY
        );
      }

      // Check neighboring cells
      this.checkNeighborCell(
        x + 1,
        y,
        particleI,
        particles,
        velocitiesX,
        velocitiesY
      );
      this.checkNeighborCell(
        x,
        y + 1,
        particleI,
        particles,
        velocitiesX,
        velocitiesY
      );
      this.checkNeighborCell(
        x + 1,
        y + 1,
        particleI,
        particles,
        velocitiesX,
        velocitiesY
      );
    }
  }

  checkNeighborCell(x, y, particleI, particles, velocitiesX, velocitiesY) {
    if (x < 0 || x >= this.gridSizeCollision || y < 0 || y >= this.gridSizeCollision) {
      return;
    }

    const neighborIndex = y * this.gridSizeCollision + x;
    const neighborCell = this.grid[neighborIndex];

    for (const particleJ of neighborCell) {
      this.resolveCollision(
        particleI,
        particleJ,
        particles,
        velocitiesX,
        velocitiesY
      );
    }
  }

  resolveCollision(i, j, particles, velocitiesX, velocitiesY) {
    const sx = this.metricScaleX ?? 1;
    const sy = this.metricScaleY ?? 1;
    const dx = particles[j * 2] - particles[i * 2];
    const dy = particles[j * 2 + 1] - particles[i * 2 + 1];
    const sdx = dx * sx;
    const sdy = dy * sy;
    const distSq = sdx * sdx + sdy * sdy;

    let radiusI = this.particleRadius;
    let radiusJ = this.particleRadius;
    let useVariableRadii = false;
    let weightsMode = false;
    let baseRadius = this.particleRadius;

    if (this.particleSystem) {
      useVariableRadii = !!this.particleSystem.useVariableRadii?.();
      weightsMode = this.particleSystem.gravityModeIndex?.() === 2;
      baseRadius = this.particleSystem.particleRadius ?? this.particleRadius;
      radiusI = useVariableRadii
        ? this.particleSystem.particleRadii[i]
        : this.particleSystem.particleRadius;
      radiusJ = useVariableRadii
        ? this.particleSystem.particleRadii[j]
        : this.particleSystem.particleRadius;
    }

    let spacingMultiplier = 1.0;
    if (this.particleSystem && typeof this.particleSystem.restDensity === 'number' && this.particleSystem.restDensity > 0) {
      const scaleFactor = 0.05;
      spacingMultiplier = 1.0 + (this.particleSystem.restDensity * scaleFactor);
    }

    const minDist = (radiusI + radiusJ) * spacingMultiplier;
    const minDistSq = minDist * minDist;

    if (distSq < minDistSq && distSq >= 1e-12 && minDist > 0) {
      const dist = Math.sqrt(distSq);
      const nx = sdx / dist;
      const ny = sdy / dist;

      const overlap = minDist - dist;
      const repulsionForce = Math.pow(overlap / minDist, 1.5) * this.repulsion;

      // Push back into sim units: scaled impulse / scale.
      const repulsionX = (nx * repulsionForce) / sx;
      const repulsionY = (ny * repulsionForce) / sy;

      const r0 = Math.max(baseRadius, 1e-8);
      let wi = 0.5;
      let wj = 0.5;
      let mi = 1;
      let mj = 1;
      if (weightsMode) {
        mi = Math.pow(Math.max(radiusI, 1e-8) / r0, 2);
        mj = Math.pow(Math.max(radiusJ, 1e-8) / r0, 2);
        const inv = 1 / (mi + mj);
        wi = mj * inv;
        wj = mi * inv;
      }

      // Equal mass: 2*0.5 = 1 → same ±repulsion as before.
      velocitiesX[i] -= repulsionX * (2 * wi);
      velocitiesY[i] -= repulsionY * (2 * wi);
      velocitiesX[j] += repulsionX * (2 * wj);
      velocitiesY[j] += repulsionY * (2 * wj);

      const vx = (velocitiesX[j] - velocitiesX[i]) * sx;
      const vy = (velocitiesY[j] - velocitiesY[i]) * sy;
      const vn = vx * nx + vy * ny;

      if (vn < 0) {
        let restitution =
          this.particleRestitution * (1.0 - overlap / minDist);
        // C-GSink: softens bounce under |g| only (leaves damp/cap alone). Lab A/B toggle.
        if (this.gravitySinkEnabled) {
          const g = this.particleSystem?.gravity;
          const gx = g?.directionX ?? 0;
          const gy = g?.directionY ?? 0;
          const gMag = Math.hypot(gx, gy);
          if (gMag > 1e-8) {
            const gNorm = Math.min(1, gMag / 0.5); // G_SINK_REF
            restitution *= 1 - gNorm;
          }
        }
        const jScalar = -(1 + restitution) * vn * (mi * mj) / (mi + mj);

        velocitiesX[i] -= (nx * jScalar) / mi / sx;
        velocitiesY[i] -= (ny * jScalar) / mi / sy;
        velocitiesX[j] += (nx * jScalar) / mj / sx;
        velocitiesY[j] += (ny * jScalar) / mj / sy;
      }

      // C-ContactDamp: skip whole block when OFF (cheaper than amount=0) for cost A/B.
      // C-Damping amount: 0=none, 1=full kill of remaining closing normal speed.
      const contactDamp = Math.max(0, Math.min(1, this.damping));
      if (this.contactDampEnabled && contactDamp > 1e-6) {
        const rx2 = (velocitiesX[j] - velocitiesX[i]) * sx;
        const ry2 = (velocitiesY[j] - velocitiesY[i]) * sy;
        const vn2 = rx2 * nx + ry2 * ny;
        if (vn2 < 0) {
          const jDamp = -vn2 * contactDamp * (mi * mj) / (mi + mj);
          velocitiesX[i] -= (nx * jDamp) / mi / sx;
          velocitiesY[i] -= (ny * jDamp) / mi / sy;
          velocitiesX[j] += (nx * jDamp) / mj / sx;
          velocitiesY[j] += (ny * jDamp) / mj / sy;
        }
      }

      // Soft correction. C-CorrCap: clamp to 35% overlap so gravity piles don't explode.
      let total = Math.max(0, overlap - minDist * 0.1);
      if (this.corrCapEnabled) {
        total = Math.min(total, overlap * 0.35);
      }
      particles[i * 2] -= (nx * total * wi) / sx;
      particles[i * 2 + 1] -= (ny * total * wi) / sy;
      particles[j * 2] += (nx * total * wj) / sx;
      particles[j * 2 + 1] += (ny * total * wj) / sy;
    }
  }

  applyImpulse(i, j, nx, ny, vn, velocitiesX, velocitiesY) {
    const impulse = -(1 + this.particleRestitution) * vn * 0.5;

    velocitiesX[i] -= impulse * nx;
    velocitiesY[i] -= impulse * ny;
    velocitiesX[j] += impulse * nx;
    velocitiesY[j] += impulse * ny;

    // Apply damping
    velocitiesX[i] *= this.damping;
    velocitiesY[i] *= this.damping;
    velocitiesX[j] *= this.damping;
    velocitiesY[j] *= this.damping;
  }

  applyRepulsion(i, j, nx, ny, dist, velocitiesX, velocitiesY) {
    const overlap = this.particleRadius * 2 - dist;
    const repulsionForce = overlap * this.repulsion;

    velocitiesX[i] -= nx * repulsionForce;
    velocitiesY[i] -= ny * repulsionForce;
    velocitiesX[j] += nx * repulsionForce;
    velocitiesY[j] += ny * repulsionForce;
  }

  reset() {
    // Clear all grid cells
    this.grid.forEach((cell) => (cell.length = 0));
  }
}