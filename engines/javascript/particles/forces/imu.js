import { ImuData } from "../../../input/imuData.js";
import { debugManager } from '../../../util/debugManager.js';
export class ImuForces {
  constructor(simulation) {
    // Store reference to gravity
    this.gravity = simulation.gravity;

    // Store reference to simulation for accessing turbulenceField
    this.simulation = simulation;

    // Initialize joystickRenderer to null
    this.joystickRenderer = null;

    this.imuData = new ImuData();
    this.enabled = false;
    this.boardDrive = false; // Board IMU owns gravity; ignore phone/UDP samples.
    this.accelGravityMultiplier = 1.0;
  }

  get db() {
    return debugManager.get('imu');
  }

  // Method to set the joystick renderer after instantiation
  setJoystickRenderer(renderer) {
    this.joystickRenderer = renderer;
    if (!this.joystickRenderer) {
      console.warn("setJoystickRenderer called with null or undefined renderer.");
    }
  }

  enable() {
    this.enabled = true;
    return this;
  }

  disable({ clearGravity = true } = {}) {
    this.enabled = false;
    if (clearGravity) this.clearGravity();
    return this;
  }

  clearGravity() {
    const gravity = this.gravity;
    if (gravity) {
      if (typeof gravity.setRawDirection === "function") {
        gravity.setRawDirection(0, 0, gravity.directionZ || 0);
      } else {
        gravity.directionX = 0;
        gravity.directionY = 0;
      }
    }
    this.joystickRenderer?.resetJoystick?.();
    return this;
  }

  handleImuData(accelX, accelY, accelZ) {
    if (this.db) console.log("handleImuData called with:", accelX, accelY, accelZ);
    this.imuData.update(accelX, accelY, accelZ);
    this._updateJoystickFromImu(); // Update joystick after data update
  }

  handleBinaryData(buffer) {
    if (this.db) console.log("handleBinaryData called.");
    this.imuData.updateFromBinary(buffer);
    this._updateJoystickFromImu(); // Update joystick after data update
  }

  handleStringData(dataString) {
    if (this.db) console.log("handleStringData called with:", dataString);
    this.imuData.updateFromString(dataString);
    this._updateJoystickFromImu(); // Update joystick after data update
  }

  // Internal helper to update joystick state from IMU data
  _updateJoystickFromImu() {
    // Add logging
    if (this.db) console.log("_updateJoystickFromImu called.");

    if (!this.enabled || this.boardDrive) {
      if (this.db) console.log("  -> IMU not enabled, exiting.");
      return;
    }

    if (!this.imuData) {
      console.warn("_updateJoystickFromImu: imuData is null/undefined!");
      return;
    }

    if (!this.joystickRenderer) {
      if (this.db || !this._warnedJoystickNull) {
        console.warn("Attempted _updateJoystickFromImu but this.joystickRenderer is null! Did you call setJoystickRenderer after instantiation?");
        this._warnedJoystickNull = true;
      }
      return;
    }
    this._warnedJoystickNull = false;

    // Apply axis swapping and inversion as before:
    const imuX = this.imuData.accelX;
    const imuY = this.imuData.accelY;
    const newJoystickX = imuY;
    const newJoystickY = imuX;

    // Log the values being processed
    if (this.db) {
      console.log(`  -> Enabled: ${this.enabled}, JoystickRenderer valid: ${!!this.joystickRenderer}`);
      console.log(`  -> ImuData: accelX=${imuX?.toFixed(2)}, accelY=${imuY?.toFixed(2)}`);
      console.log(`  -> Setting joystick: X=${newJoystickX?.toFixed(2)}, Y=${newJoystickY?.toFixed(2)}`);
    }

    // Update joystick state
    this.joystickRenderer.joystickX = newJoystickX;
    this.joystickRenderer.joystickY = newJoystickY;
    this.joystickRenderer.joystickActive = true;

    this.joystickRenderer.updateGravityUI();
    this.joystickRenderer.updateTurbulenceBiasUI();
    this.joystickRenderer.updateJoystickSliders();
  }

  setAccelGravityMultiplier(value) {
    this.accelGravityMultiplier = value;
    return this;
  }

  setAccelSensitivity(value) {
    this.imuData.setAccelSensitivity(value);
    return this;
  }

  calibrate() {
    this.imuData.calibrate();
    return this;
  }

  apply(dt) {
    if (!this.enabled || !this.imuData) return;
  }
}
