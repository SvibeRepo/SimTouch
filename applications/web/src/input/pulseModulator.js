import { warpOscillatorPhase } from "./timing.js";

const WARPED_WAVE_TYPES = new Set(["sine", "square", "triangle", "sawtooth", "pulse"]);
/** Waves that rise and fall each cycle — ease each leg, not the whole clock. */
const PING_PONG_WAVE_TYPES = new Set(["sine", "square", "triangle"]);

export class PulseModulator {
  constructor(manager, debugFlag) {
    if (!manager) {
      throw new Error("ModulatorManager is required for PulseModulator");
    }
    this.debugFlag = debugFlag;
    this.manager = manager;
    this.enabled = true;
    this.targetName = "";
    this.type = "sine";
    this.timing = "linear";
    this.frequency = 1.0;
    this.frequencyBpm = 60.0; // Add BPM representation of frequency
    this.sync = true;
    this.phase = 0;
    this.min = 0;
    this.max = 1;
    this.time = 0;
    this.targetController = null;
    this.originalValue = null;
    this.currentPhase = 0;
    this.isSelector = false;
    this.selectorOptions = [];
    this.beatDivision = "1";
    this.currentIndex = 0;
    this.direction = 1;
    this.previousWaveType = null;

    this.continuousWaveTypes = ["sine", "square", "triangle", "sawtooth", "pulse", "random", "increment"];
    this.selectorWaveTypes = ["forward", "backward", "loop", "random"];

    // For special wave types
    this._lastBeatTime = 0;
    this._incrementValue = 0;
    this._incrementDirection = 1;
    this._randomValue = 0.5;
    this._wasEnabled = false;
  }


  getDisplayName(index = 1) {
    // Format: "Modulator 1 | TARGET'S NAME"
    if (this.targetName) {
      return `Modulator ${index} | "${this.targetName}"`;
    }
    return `Modulator ${index} | No Target`;
  }


  getBeatDivisionValue() {
    if (!this.beatDivision || this.beatDivision === "1") {
      return 1.0;
    }

    // Parse fractions like "1/4" into decimal values
    if (this.beatDivision.includes("/")) {
      const [numerator, denominator] = this.beatDivision.split("/").map(Number);
      if (!isNaN(numerator) && !isNaN(denominator) && denominator !== 0) {
        // For musical notation, 1/4 means 4 notes per measure, so we invert
        return denominator / numerator;
      }
    }

    // If it's a simple number (like "2" or "4"), use as divisor (slower)
    // This makes "2" half-time (0.5x) and "4" quarter-time (0.25x)
    const value = Number(this.beatDivision);
    return !isNaN(value) ? 1.0 / value : 1.0;
  }

  /** Next index in [low, high]. Skips the current one when more than one choice exists. */
  _randomIndex(lowIndex, highIndex, currentIndex) {
    const span = highIndex - lowIndex + 1;
    if (span <= 1) return lowIndex;
    let pick = lowIndex + Math.floor(Math.random() * span);
    if (pick === currentIndex) {
      pick = lowIndex + ((pick - lowIndex + 1) % span);
    }
    return pick;
  }

  // Add a method to reinitialize state when enabled
  reinitialize() {
    // Reset phase and timing related variables
    this.currentPhase = 0;
    this.time = 0;
    this._lastBeatTime = 0;

    // Reset state for special wave types
    if (this.type === "random" && !this.isSelector) {
      this._randomValue = Math.random(); // Generate new random value
    } else if (this.type === "increment") {
      this._incrementValue = 0; // Reset to starting value
      this._incrementDirection = 1; // Reset to moving upward
    } else if (this.isSelector) {
      // For selectors, reset to min index and forward direction
      this.currentIndex = Math.floor(this.min);
      this.direction = 1;
    }
  }

  setTarget(targetName) {
    if (!targetName) {
      throw new Error("Target name is required for setTarget");
    }

    const resolved = typeof this.manager.resolveTargetName === "function"
      ? this.manager.resolveTargetName(targetName)
      : targetName;
    const target = this.manager.targets[resolved];
    if (!target) {
      throw new Error(`Target "${targetName}" not found in ModulatorManager`);
    }

    // Store target info
    this.targetName = resolved;
    this.target = target;
    this.targetController = target;

    // Get current value and store as original
    try {
      this.originalValue = target.getValue();
    } catch (e) {
      throw new Error(`Failed to get value for target "${targetName}": ${e.message}`);
    }

    // Check if target is a selector/dropdown (like Boundary or Mode)
    const wasSelector = this.isSelector;
    this.isSelector = this._detectIfSelector(targetName, target);

    // Handle wave type changes based on target type
    this._handleWaveTypeChange(wasSelector);

    // If it's a selector, get the available options
    if (this.isSelector) {
      this.selectorOptions = this._getSelectorOptions(targetName, target);
      // Update min and max based on number of options
      this.min = 0;
      this.max = this.selectorOptions.length - 1;
      // Initialize current index to min
      this.currentIndex = Math.floor(this.min);
      this.direction = 1; // Default to forward direction
    }
    // Only update min and max if we're NOT loading from preset and it's not a selector
    else if (!this._loadingFromPreset) {
      // Update min and max to match target's range with NaN protection
      this.min = !isNaN(target.min) ? target.min : 0;
      this.max = !isNaN(target.max) ? target.max : 1;
    }
  }

  _handleWaveTypeChange(wasSelector) {
    // Target type has changed (from selector to continuous or vice versa)
    if (this.isSelector !== wasSelector) {
      if (this.isSelector) {
        // Switching from continuous to selector
        // Store the current wave type before switching
        this.previousWaveType = this.type;

        // Set a default selector wave type
        this.type = "forward";
      } else {
        // Switching from selector to continuous
        // Restore previous wave type if available, or use default
        if (this.previousWaveType && this.continuousWaveTypes.includes(this.previousWaveType)) {
          this.type = this.previousWaveType;
        } else {
          this.type = "sine"; // Default
        }
      }
    }
  }

  _detectIfSelector(targetName, controller) {
    // Check specific target names known to be selectors
    if (targetName === "Boundary" || targetName === "Mode" || targetName === "T-PatternStyle") {
      return true;
    }

    // Check if controller has options property or is a select type
    if (controller.options !== undefined ||
      (controller.__select !== undefined)) {
      return true;
    }

    return false;
  }


  _getSelectorOptions(targetName, controller) {
    if (targetName === "Boundary") {
      return ["BOUNCE", "WARP"];
    }

    if (targetName === "Mode") {
      return [
        "--- NOISE ---",
        "Proximity",
        "ProximityB",
        "Density",
        "Velocity",
        "Pressure",
        "Vorticity",
        "Collision",
        "Overlap"
      ];
    }

    if (targetName === "T-PatternStyle") {
      return [
        "checkerboard",
        "waves",
        "spiral",
        "grid",
        "circles",
        "diamonds",
        "ripples",
        "dots",
        "voronoi",
        "cells",
        "fractal",
        "vortex",
        "bubbles",
        "water",
        "classicdrop",
        "pores",
        "stipple",
        "membrane",
        "maze",
        "fingerprint",
        "urchin",
        "drips",
        "grain",
        "helix",
        "dendrite",
        "nodes",
      ];
    }
    // Attempt to get options from controller properties
    if (controller.options) {
      // If options is an object like {key1: value1, key2: value2}
      if (typeof controller.options === 'object' && !Array.isArray(controller.options)) {
        return Object.keys(controller.options);
      }
      // If options is already an array
      else if (Array.isArray(controller.options)) {
        return controller.options;
      }
    }

    // Look for options in select element
    if (controller.__select) {
      const options = [];
      for (let i = 0; i < controller.__select.options.length; i++) {
        options.push(controller.__select.options[i].textContent);
      }
      if (options.length > 0) {
        return options;
      }
    }

    // Fallback: create numeric options from min to max if available
    if (controller.min !== undefined && controller.max !== undefined) {
      const options = [];
      for (let i = controller.min; i <= controller.max; i++) {
        options.push(i.toString());
      }
      return options;
    }

    // Empty fallback
    return [];
  }

  resetToOriginal() {
    if (this.targetController && this.originalValue !== null) {
      try {
        this.targetController.setValue(this.originalValue);
        if (this.targetController.updateDisplay) {
          this.targetController.updateDisplay();
        }
      } catch (e) { console.warn("Could not reset target to original value:", e); }
    }
  }

  update(deltaTime, globalTime) {
    // Check if we're transitioning from disabled to enabled
    if (this.enabled && !this._wasEnabled) {
      this.reinitialize();
    }

    // Update previous state tracking
    this._wasEnabled = this.enabled;

    if (!this.enabled || !this.targetController) return;

    try {
      // Check if sync is enabled and update frequency
      if (
        this.sync &&
        this.manager &&
        typeof this.manager.masterFrequency === "number"
      ) {
        this.frequency = this.manager.masterFrequency;
      }

      // Get beat division multiplier (e.g., 1 for whole notes, 2 for half notes, 4 for quarter notes)
      const divisionMultiplier = this.getBeatDivisionValue();

      // Calculate the effective frequency based on the beat division
      const effectiveFrequency = this.frequency * divisionMultiplier;

      // Calculate range for value mapping
      const actualRange = Math.abs(this.max - this.min);

      // Get current time from global time or internal time
      const currentTime = globalTime || this.time;

      // Calculate phase directly from effective frequency and time
      // This ensures exact beat timing with division multipliers
      const oscillationPhase = (currentTime * effectiveFrequency + this.phase) % 1.0;
      this.currentPhase = oscillationPhase * Math.PI * 2; // Store in radians for compatibility

      // Get the waveform type
      const waveType = this.type || this.waveform || "sine";

      // For beat-synced modes, detect beat boundaries
      // A beat occurs when oscillationPhase crosses from high to low values
      const isBeatBoundary = oscillationPhase < 0.05 &&
        (currentTime - this._lastBeatTime) >= (0.9 / effectiveFrequency);

      // Selector loop types keep their own tick. Sharing this clock resets it
      // every cycle and the index never moves.
      if (isBeatBoundary && !this.isSelector) {
        this._lastBeatTime = currentTime;

        // For random wave type, generate a new random value on each beat
        if (waveType === "random") {
          this._randomValue = Math.random();
        }

        // For increment wave type, step the value on each beat
        if (waveType === "increment") {
          // Calculate step size based on range and desired steps
          const stepCount = this.isSelector ?
            (this.selectorOptions.length - 1) :
            Math.max(10, Math.round(actualRange * 10)); // At least 10 steps

          const stepSize = 1 / stepCount;

          // Update the current position
          this._incrementValue += stepSize * this._incrementDirection;

          // Handle boundary conditions (wrap or bounce)
          if (this._incrementValue >= 1.0) {
            // Reached top, change direction
            this._incrementValue = 1.0;
            this._incrementDirection = -1;
          } else if (this._incrementValue <= 0.0) {
            // Reached bottom, change direction
            this._incrementValue = 0.0;
            this._incrementDirection = 1;
          }
        }
      }

      // Special handling for selector/dropdown type targets
      if (this.isSelector && this.selectorOptions.length > 0) {
        // Either slider can be the high end. The window is the span between them.
        const lowIndex = Math.min(Math.floor(this.min), Math.floor(this.max));
        const highIndex = Math.max(Math.floor(this.min), Math.floor(this.max));

        if (lowIndex === highIndex) {
          // Just use the single allowed value
          const optionValue = this.selectorOptions[lowIndex];
          this.targetController.setValue(optionValue);
        } else {
          // Simple timing based on frequency
          const tickInterval = 1.0 / effectiveFrequency;
          if (currentTime - this._lastBeatTime >= tickInterval) {
            this._lastBeatTime = currentTime;

            // Update index based on wave type
            if (waveType === "forward") {
              // Forward: increment index, wrap from high to low
              this.currentIndex++;
              if (this.currentIndex > highIndex) {
                this.currentIndex = lowIndex;
              }
            }
            else if (waveType === "backward") {
              // Backward: decrement index, wrap from low to high
              this.currentIndex--;
              if (this.currentIndex < lowIndex) {
                this.currentIndex = highIndex;
              }
            }
            else if (waveType === "loop") {
              // Loop/Bounce: increment or decrement based on direction, reverse at boundaries
              this.currentIndex += this.direction;

              // Check boundaries and reverse direction if needed
              if (this.currentIndex > highIndex) {
                this.currentIndex = highIndex - 1; // Go back one step
                this.direction = -1; // Reverse direction
              } else if (this.currentIndex < lowIndex) {
                this.currentIndex = lowIndex + 1; // Go forward one step
                this.direction = 1; // Reverse direction
              }
            }
            else if (waveType === "random") {
              this.currentIndex = this._randomIndex(lowIndex, highIndex, this.currentIndex);
            }
            else {
              // Default behavior (same as forward)
              this.currentIndex++;
              if (this.currentIndex > highIndex) {
                this.currentIndex = lowIndex;
              }
            }

            // Apply the current pattern
            const optionValue = this.selectorOptions[this.currentIndex];
            this.targetController.setValue(optionValue);
          }
        }
      } else {
        let normalizedValue = this.sampleContinuousWave(waveType, oscillationPhase);

        // Safety check for NaN
        if (isNaN(normalizedValue)) {
          console.warn(`Wave calculation produced NaN for ${this.targetName}. Using default value.`);
          normalizedValue = 0.5;
        }

        // For numeric values, directly map to the target range
        const targetValue = this.min + normalizedValue * (this.max - this.min);

        // Special case handling for T-PatternStyle which needs string values
        if (this.targetName === "T-PatternStyle") {
          // If this is a pattern style target but we're not using selector modes,
          // we need to convert the numeric value to a valid pattern style string
          const turbulenceField = this.manager.main?.turbulenceField;
          if (turbulenceField && turbulenceField.patternOffsets) {
            const patternKeys = Object.keys(turbulenceField.patternOffsets);
            if (patternKeys.length > 0) {
              // Calculate index from targetValue, ensuring it's within bounds
              const index = Math.floor(Math.abs(targetValue)) % patternKeys.length;
              // Set the pattern style to a valid string value
              this.targetController.setValue(patternKeys[index]);
              return; // Skip the normal setValue below
            }
          }
        }

        this.targetController.setValue(targetValue);
      }
    } catch (e) {
      console.error(`Error in pulse modulator update for ${this.targetName}:`, e);
    }

    // Always increment time regardless of errors
    this.time += deltaTime;
  }

  /** Map a radian oscillator phase to a 0–1 cycle position. */
  cyclePhaseFromRadians(radians) {
    const twoPi = Math.PI * 2;
    let p = (radians / twoPi) % 1;
    if (p < 0) p += 1;
    return p;
  }

  /**
   * Sample a continuous wave at a linear 0–1 cycle position.
   * Timing curves warp the phase for sine/square/triangle/sawtooth/pulse only.
   * Sine/triangle/square ease each half-cycle so both directions get the curve.
   */
  sampleContinuousWave(waveType, linearPhase01, options = {}) {
    const phase = WARPED_WAVE_TYPES.has(waveType)
      ? warpOscillatorPhase(
          this.timing,
          linearPhase01,
          PING_PONG_WAVE_TYPES.has(waveType) ? "pingPong" : "cycle"
        )
      : linearPhase01;

    switch (waveType) {
      case "sine":
        return (Math.sin(phase * Math.PI * 2) + 1) / 2;
      case "square":
        return phase < 0.5 ? 1 : 0;
      case "triangle":
        return phase < 0.5 ? phase * 2 : 2 - phase * 2;
      case "sawtooth":
        return phase;
      case "pulse":
        return phase < 0.2 ? 1.0 - phase * 5 : 0;
      case "random":
        if (options.pseudoRandomSeed !== undefined) {
          return (Math.sin(options.pseudoRandomSeed * 12345.6789) + 1) / 2;
        }
        return this._randomValue;
      case "increment":
        if (options.useLinearRamp) {
          return linearPhase01;
        }
        return this._incrementValue;
      case "sustainedPulse": {
        if (phase < 0.5) return 1.0;
        return 1.0 - (phase - 0.5) * 2;
      }
      default:
        return (Math.sin(phase * Math.PI * 2) + 1) / 2;
    }
  }

  calculateModulation(time, frequency = null) {
    // If no frequency provided, use the appropriate one based on sync setting
    if (frequency === null) {
      frequency = this.sync ? this.manager.masterFrequency : this.frequency;
    }

    // Apply beat division
    const divisionMultiplier = this.getBeatDivisionValue();
    const effectiveFrequency = frequency * divisionMultiplier;

    const radians = time * effectiveFrequency * Math.PI * 2 + this.phase;
    const linearPhase = this.cyclePhaseFromRadians(radians);

    if (this.type === "random") {
      return this.sampleContinuousWave("random", linearPhase, {
        pseudoRandomSeed: Math.floor(radians / Math.PI),
      });
    }
    if (this.type === "increment") {
      return this.sampleContinuousWave("increment", linearPhase, { useLinearRamp: true });
    }

    return this.sampleContinuousWave(this.type, linearPhase);
  }

  calculateModulationWithGlobalTime(globalTime) {
    // Apply beat division
    const divisionMultiplier = this.getBeatDivisionValue();
    const effectiveFrequency = this.frequency * divisionMultiplier;

    const radians = globalTime * effectiveFrequency * Math.PI * 2 + this.phase;
    const linearPhase = this.cyclePhaseFromRadians(radians);

    if (this.type === "random") {
      return this.sampleContinuousWave("random", linearPhase, {
        pseudoRandomSeed: Math.floor(radians / Math.PI),
      });
    }
    if (this.type === "increment") {
      return this.sampleContinuousWave("increment", linearPhase, { useLinearRamp: true });
    }

    return this.sampleContinuousWave(this.type, linearPhase);
  }


  disable(options = {}) {
    this.enabled = false;
    // Preset replace already wrote the new slider value. Restoring the value
    // captured when this modulator attached would overwrite it.
    if (options.restore !== false) this.resetToOriginal();
  }

  resetOnBeat() {
    if (this.type === "random") {
      // Generate a new random value
      this._randomValue = Math.random();
    }
    else if (this.type === "increment") {
      // Step increment value
      const actualRange = Math.abs(this.max - this.min);
      const stepCount = this.isSelector ?
        (this.selectorOptions?.length - 1 || 10) :
        Math.max(10, Math.round(actualRange * 10));

      const stepSize = 1 / stepCount;

      // Update the current position
      this._incrementValue += stepSize * this._incrementDirection;

      // Handle boundary conditions (wrap or bounce)
      if (this._incrementValue >= 1.0) {
        this._incrementValue = 1.0;
        this._incrementDirection = -1;
      } else if (this._incrementValue <= 0.0) {
        this._incrementValue = 0.0;
        this._incrementDirection = 1;
      }
    }
  }
}
