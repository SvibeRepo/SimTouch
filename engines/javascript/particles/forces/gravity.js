import { eventBus } from '../../../util/eventManager.js';
import { debugManager } from '../../../util/debugManager.js';

/** Chart / pack indices: 0=none 1=buoyancy 2=weights. */
export const GRAVITY_MODE = {
  none: 0,
  buoyancy: 1,
  weights: 2,
};

/** Gravity size curve. Mass stays s². */
export const GRAVITY_SIZE_POWER = 1.5;
export const MASS_POWER = 2;

/** Golden-ratio hash so neighbor phases stay apart. */
export const SIZE_PHASE_GOLDEN = 0.6180339887;
/** G-Cycle 1 is a 4 s grow/shrink period. */
export const SIZE_CYCLE_PERIOD = 4;

export function hashedSizePhase(i) {
  const x = i * SIZE_PHASE_GOLDEN;
  return (x - Math.floor(x)) * Math.PI * 2;
}

export function fillHashedSizePhase(phases, n) {
  if (!phases) return;
  const count = Math.min(n, phases.length);
  for (let i = 0; i < count; i++) {
    phases[i] = hashedSizePhase(i);
  }
}

/**
 * Write per-particle radii for the buoyancy size cycle.
 * Returns the next cycleTime. G-Cycle 0 freezes radii and the clock.
 */
export function applySizeCycle({
  radii,
  phases,
  n,
  dt,
  cycleSpeed = 0,
  cycleSpread = 1,
  cycleTime = 0,
  particleRadius = 0.01,
  minScale = 0.008,
  maxScale = 0.04,
  mode = GRAVITY_MODE.none,
  sizeOn = false,
} = {}) {
  const speed = Math.max(0, Math.min(1, cycleSpeed ?? 0));
  if (
    gravityModeIndex(mode) !== GRAVITY_MODE.buoyancy ||
    sizeOn ||
    !radii ||
    n <= 0
  ) {
    return cycleTime ?? 0;
  }
  if (speed <= 0) return cycleTime ?? 0;

  const spread = Math.max(0, Math.min(1, cycleSpread ?? 1));
  const pSize = Math.max(particleRadius ?? 0.01, 1e-8);
  const lo = pSize + ((minScale ?? 0.008) - pSize) * spread;
  const hi = pSize + ((maxScale ?? 0.04) - pSize) * spread;
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const span = b - a;
  const count = Math.min(n, radii.length);
  const time = (cycleTime ?? 0) + speed * ((Math.PI * 2) / SIZE_CYCLE_PERIOD) * dt;

  for (let i = 0; i < count; i++) {
    const phase = phases && i < phases.length ? phases[i] : hashedSizePhase(i);
    const u = 0.5 + 0.5 * Math.sin(phase + time);
    radii[i] = a + span * u;
  }
  return time;
}

/** Live mean radius. Missing buffer falls back to P-Size. */
export function meanRadius(radii, n, fallback = 0.01) {
  const r0 = Math.max(fallback ?? 0.01, 1e-8);
  if (!radii || n <= 0) return r0;
  const count = Math.min(n, radii.length);
  if (count <= 0) return r0;
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += Math.max(radii[i] ?? r0, 1e-8);
  }
  return Math.max(sum / count, 1e-8);
}

export function gravityModeIndex(mode) {
  if (mode === 'buoyancy' || mode === GRAVITY_MODE.buoyancy || mode === 1) {
    return GRAVITY_MODE.buoyancy;
  }
  if (mode === 'weights' || mode === GRAVITY_MODE.weights || mode === 2) {
    return GRAVITY_MODE.weights;
  }
  return GRAVITY_MODE.none;
}

export function gravityModeName(index) {
  if (index === GRAVITY_MODE.buoyancy || index === 1) return 'buoyancy';
  if (index === GRAVITY_MODE.weights || index === 2) return 'weights';
  return 'none';
}

export class GravityForces {
  constructor(strength = 0) {
    // Raw direction values (also represent magnitude)
    this.directionX = 0;
    // Initialize Y direction based on strength (legacy compatibility)
    this.directionY = -strength;
    this.directionZ = 0;

    // For physics calculations
    this.strength = 0;
    // Add normalized direction for potential use (if needed)
    this.normalizedDirectionX = 0;
    this.normalizedDirectionY = 0;

    // none | buoyancy | weights
    this.mode = 'none';

    // For visualization and UI control
    this.enabled = true; // Default to enabled

    // Calculate initial magnitude
    this.updateMagnitude();

    // Subscribe to parameter updates
    eventBus.on('simParamsUpdated', this.handleParamsUpdate.bind(this));
  }

  // Add handler for simParams updates
  handleParamsUpdate({ simParams }) {
    if (simParams?.gravity) {
      // Directly update direction using values from simParams
      this.directionX = simParams.gravity.directionX ?? this.directionX;
      this.directionY = simParams.gravity.directionY ?? this.directionY;
      if (simParams.gravity.mode !== undefined) {
        this.mode = gravityModeName(gravityModeIndex(simParams.gravity.mode));
      }
      // Re-calculate strength and normalized direction internally
      this.updateMagnitude();
    }
    if (this.db) console.log(`GravityForces updated: dirX=${this.directionX}, dirY=${this.directionY}`);
  }

  // Add method to calculate strength and normalized direction
  updateMagnitude() {
    this.strength = Math.sqrt(this.directionX * this.directionX + this.directionY * this.directionY + this.directionZ * this.directionZ);
    // Avoid division by zero if strength is zero
    if (this.strength > 1e-6) { // Use a small epsilon
      this.normalizedDirectionX = this.directionX / this.strength;
      this.normalizedDirectionY = this.directionY / this.strength;
      // Note: normalizedDirectionZ is not currently used but could be added
    } else {
      this.normalizedDirectionX = 0;
      this.normalizedDirectionY = 0;
      this.strength = 0; // Ensure strength is exactly 0 if components are near zero
    }
  }

  // Use raw values directly (don't normalize)
  setRawDirection(x, y, z = 0) {
    // Store the raw values
    this.directionX = x;
    this.directionY = y;
    this.directionZ = z;

    // Calculate magnitude from inputs
    // this.strength = Math.sqrt(x * x + y * y + z * z); // Replaced by updateMagnitude
    this.updateMagnitude();

    return this;
  }

  // Keep this for compatibility with existing code
  setDirection(x, y, z = 0) {
    return this.setRawDirection(x, y, z);
  }

  setMode(mode) {
    this.mode = gravityModeName(gravityModeIndex(mode));
    return this;
  }

  // Keep for backward compatibility - might need review based on how strength is used
  setStrength(value) {
    // If current magnitude is zero, set Y direction (legacy behavior)
    if (this.strength < 1e-6) {
      this.directionY = -value; // Apply strength downwards
      this.directionX = 0;
      this.directionZ = 0;
      this.updateMagnitude();
      return this;
    }

    // Scale current direction to reach desired strength
    const scaleFactor = value / this.strength;
    return this.setRawDirection(
      this.directionX * scaleFactor,
      this.directionY * scaleFactor,
      this.directionZ * scaleFactor
    );
  }

  getAcceleration() {
    // Nonzero components = on (ledger §2); no separate enable gate.
    if (this.strength < 1e-6) return [0, 0, 0];

    // Use raw direction values directly
    return [this.directionX, this.directionY, this.directionZ];
  }

  /**
   * @param {Float32Array|number[]} velocitiesX
   * @param {Float32Array|number[]} velocitiesY
   * @param {number} numParticles
   * @param {number} dt
   * @param {{ radii?: Float32Array|number[], particleRadius?: number, mode?: string|number }} [opts]
   */
  apply(velocitiesX, velocitiesY, numParticles, dt, opts = {}) {
    if (this.strength < 1e-6) return;

    const accX = this.directionX;
    const accY = this.directionY;
    const mode = gravityModeIndex(opts.mode ?? this.mode);
    const radii = opts.radii;
    const r0 = Math.max(opts.particleRadius ?? 0.01, 1e-8);

    if (mode === GRAVITY_MODE.none || !radii) {
      for (let i = 0; i < numParticles; i++) {
        velocitiesX[i] += accX * dt;
        velocitiesY[i] += accY * dt;
      }
      return;
    }

    const rN = meanRadius(radii, numParticles, r0);
    let meanQ = 0;
    if (mode === GRAVITY_MODE.buoyancy) {
      let sumQ = 0;
      for (let i = 0; i < numParticles; i++) {
        const r = Math.max(radii[i] ?? r0, 1e-8);
        sumQ += (r / rN) ** GRAVITY_SIZE_POWER;
      }
      meanQ = numParticles > 0 ? sumQ / numParticles : 1;
    }
    for (let i = 0; i < numParticles; i++) {
      const r = Math.max(radii[i] ?? r0, 1e-8);
      const s = r / rN;
      const q = s ** GRAVITY_SIZE_POWER;
      const factor = mode === GRAVITY_MODE.buoyancy ? q - meanQ : q;
      velocitiesX[i] += accX * factor * dt;
      velocitiesY[i] += accY * factor * dt;
    }
  }

  get db() {
    return debugManager.get('gravity');
  }
}
