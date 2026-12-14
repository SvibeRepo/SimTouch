import { eventBus } from '../../../util/eventManager.js';
import { debugManager } from '../../../util/debugManager.js';

/** Chart / pack indices: 0=none 1=buoyancy 2=weights. */
export const GRAVITY_MODE = {
  none: 0,
  buoyancy: 1,
  weights: 2,
};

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

    for (let i = 0; i < numParticles; i++) {
      const r = Math.max(radii[i] ?? r0, 1e-8);
      const s = r / r0;
      const s2 = s * s;
      const factor = mode === GRAVITY_MODE.buoyancy ? s2 - 1 : s2;
      velocitiesX[i] += accX * factor * dt;
      velocitiesY[i] += accY * factor * dt;
    }
  }

  get db() {
    return debugManager.get('gravity');
  }
}
