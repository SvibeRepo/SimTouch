import { debugManager } from "../util/debugManager.js";

const LIST_TARGETS = new Set(["Theme", "T-PatternStyle"]);
const LIST_STEPS = new Set(["forward", "backward", "loop", "random"]);

export function isMicListTarget(name) {
  return LIST_TARGETS.has(name);
}

export class InputModulator {
  constructor(manager) {
    this.manager = manager;
    this.enabled = true;
    this.inputSource = "mic";
    this.frequencyBand = "None";
    this.sensitivity = 1.0;
    this.attack = 0.3;
    this.release = 0.7;
    this.threshold = 0;
    this.envelope = "Follow";
    this.hit = "Rise";
    this.step = "forward";
    this.fallThreshold = 0;
    this.armed = true;
    this.pendingHit = false;
    this.min = 0;
    this.max = 1;
    this.targetName = null;
    this.target = null;
    this.targetController = null;
    this.originalValue = 0;
    this.currentInputValue = 0;
    this.lastOutputValue = 0;
    this.lastShaped = 0;
    this.locked = false;
    this.isListTarget = false;
    this.selectorOptions = [];
    this.currentIndex = 0;
    this.direction = 1;
    this.listHit = false;

    // Replace min/max with center frequency and width
    this.customFreq = 1000; // Center frequency (Hz)
    this.customWidth = 100;  // Width of band (Hz)
  }

  get db() {
    return debugManager.get('inputMod');
  }

  getDisplayName(index = 1) {
    // Format: "Audio Modulator 1 | TARGET'S NAME"
    if (this.targetName) {
      return `Audio Modulator ${index} | "${this.targetName}"`;
    }
    return `Audio Modulator ${index} | No Target`;
  }

  setTarget(targetName) {
    const resolved = typeof this.manager.resolveTargetName === "function"
      ? this.manager.resolveTargetName(targetName)
      : targetName;
    const target = this.manager.targets[resolved];
    if (!target) {
      console.warn(`Target "${targetName}" not found`);
      return;
    }

    try {
      // Store target info
      this.targetName = resolved;
      this.target = target;

      // CRITICAL FIX: Set the targetController property which is used in update()
      this.targetController = target;

      // Get current value and store as original
      this.originalValue = target.getValue();
      this.isListTarget = isMicListTarget(resolved);
      this.selectorOptions = Array.isArray(target.options) ? target.options.slice() : [];
      this.direction = 1;
      this.listHit = false;
      this.currentIndex = this._indexFromValue(this.originalValue);

      // Update min and max to match target's range (autorange)
      this.min = target.min;
      this.max = target.max;

      if (this.db) console.log(`Set target ${resolved} with range: ${target.min} - ${target.max}`);
    } catch (e) {
      console.warn("Could not store original value:", e);
      // Set default value as fallback
      this.originalValue = 0;
    }
  }

  _indexFromValue(value) {
    if (Array.isArray(this.selectorOptions) && this.selectorOptions.length > 0) {
      const found = this.selectorOptions.indexOf(value);
      if (found >= 0) return found;
    }
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return Math.round(numeric);
    return 0;
  }

  _listWindow() {
    const last = this.selectorOptions.length > 0 ? this.selectorOptions.length - 1 : Math.max(this.min, this.max);
    let low = Math.floor(Math.min(this.min, this.max));
    let high = Math.floor(Math.max(this.min, this.max));
    if (low < 0) low = 0;
    if (high > last) high = last;
    if (high < low) high = low;
    return { low, high };
  }

  _randomIndex(lowIndex, highIndex, currentIndex) {
    const span = highIndex - lowIndex + 1;
    if (span <= 1) return lowIndex;
    let pick = lowIndex + Math.floor(Math.random() * span);
    if (pick === currentIndex) {
      pick = lowIndex + ((pick - lowIndex + 1) % span);
    }
    return pick;
  }

  _stepList() {
    const { low, high } = this._listWindow();
    if (this.currentIndex < low) this.currentIndex = low;
    if (this.currentIndex > high) this.currentIndex = high;
    if (low === high) {
      this.currentIndex = low;
      return;
    }

    const mode = LIST_STEPS.has(this.step) ? this.step : "forward";
    if (mode === "backward") {
      this.currentIndex--;
      if (this.currentIndex < low) this.currentIndex = high;
    } else if (mode === "loop") {
      this.currentIndex += this.direction;
      if (this.currentIndex > high) {
        this.currentIndex = high - 1;
        this.direction = -1;
      } else if (this.currentIndex < low) {
        this.currentIndex = low + 1;
        this.direction = 1;
      }
    } else if (mode === "random") {
      this.currentIndex = this._randomIndex(low, high, this.currentIndex);
    } else {
      this.currentIndex++;
      if (this.currentIndex > high) this.currentIndex = low;
    }
  }

  resetToOriginal() {
    if (this.targetController && this.originalValue !== null) {
      try {
        if (this.db) console.log(`Resetting target ${this.targetName} to original value ${this.originalValue}`);
        this.targetController.setValue(this.originalValue);
        if (this.targetController.updateDisplay) {
          this.targetController.updateDisplay();
        }
      } catch (e) {
        console.warn("Could not reset target to original value:", e);
      }
    }
  }

  setInputSource(source) {
    if (["mic", "imu", "external"].includes(source)) {
      this.inputSource = source;
    }
  }

  setFrequencyBand(band) {
    this.frequencyBand = band;
  }

  // Fix the setInputValue method to store and process the input
  setInputValue(value) {
    // Store the raw input value
    this.currentInputValue = value;

    // For immediate feedback, we can also process it right away
    // Important to do this so the value is available for visualization immediately
    if (this.enabled && this.sensitivity > 0) {
      // Process the input value and update lastOutputValue
      const processedValue = this.processInput();
      this.lastOutputValue = processedValue;

      // Debug log for high values
      if (processedValue > 0.1) {
        if (this.db) console.log(`Input modulator ${this.targetName || "unnamed"}: processed value = ${processedValue.toFixed(2)}`);
      }
    }
  }

  // Update processInput to apply threshold logic
  processInput() {
    this.listHit = false;

    // Make sure we have a valid input value
    if (
      this.currentInputValue === undefined ||
      this.currentInputValue === null
    ) {
      return 0;
    }

    // Apply sensitivity
    let value = Math.min(
      1,
      Math.max(0, this.currentInputValue * this.sensitivity)
    );

    // Apply threshold logic
    if (this.threshold > 0) {
      if (value < this.threshold) {
        value = 0; // Below threshold, no effect (will map to minimum)
      } else {
        // Rescale the value so threshold->1 maps to 0->1
        value = (value - this.threshold) / (1 - this.threshold);
      }
    }

    const shaped = value;
    if (this.envelope === "Pulse") {
      return this.processPulse(shaped);
    }

    // Apply attack/release depending on signal direction
    if (this.lastOutputValue !== undefined) {
      if (value > this.lastOutputValue) {
        // Signal is increasing - use attack (lower value = faster attack)
        value = this.lastOutputValue * this.attack + value * (1 - this.attack);
      } else {
        // Signal is decreasing - use release (higher value = longer sustain)
        value = this.lastOutputValue * this.release + value * (1 - this.release);
      }
    }
    this.lastShaped = shaped;
    return value;
  }

  pulseWouldHit(shaped, decayed, rose, ignoreLock) {
    const hit = this.hit || "Rise";
    if (hit === "Peak-hold") return shaped > decayed;
    if (hit === "Lock" && !ignoreLock && this.locked) return false;
    return rose && shaped > 0;
  }

  processPulse(shaped) {
    const lastOutput = this.lastOutputValue || 0;
    const release = Number(this.release) || 0;
    const decayed = lastOutput * release < 0.001 ? 0 : lastOutput * release;
    const rose = shaped > this.lastShaped;
    const hit = this.hit || "Rise";
    const fall = Number(this.fallThreshold) || 0;
    let out = decayed;
    let jumped = false;

    // Fall only holds retrigger while the pulse is still up.
    if (fall > 0 && !this.armed) {
      if (this.pulseWouldHit(shaped, decayed, rose, true)) this.pendingHit = true;
      if (decayed < fall) {
        this.armed = true;
        if (hit === "Lock") this.locked = false;
      }
      this.lastShaped = shaped;
      this.listHit = false;
      return decayed;
    }

    if (hit === "Lock" && this.locked && fall <= 0 && decayed === 0) {
      this.locked = false;
    }

    const takeHit = this.pendingHit || this.pulseWouldHit(shaped, decayed, rose, false);
    this.pendingHit = false;
    if (takeHit && shaped > 0) {
      out = shaped;
      jumped = true;
      if (hit === "Lock") this.locked = true;
    }

    if (!jumped) out = decayed;
    if (jumped && fall > 0) this.armed = false;
    this.lastShaped = shaped;
    // Peak-hold re-jumps every frame while the peak is held. A list step
    // fires only when that jump raises the envelope.
    this.listHit = jumped && out > lastOutput;
    return out;
  }

  resetEnvelope() {
    this.lastOutputValue = 0;
    this.lastShaped = 0;
    this.locked = false;
    this.armed = true;
    this.pendingHit = false;
    this.listHit = false;
  }


  update(deltaTime) {
    if (!this.enabled || this.sensitivity === 0) {
      return;
    }
    // Serial owns the onboard mic. Lab PC audio must not SET those targets.
    if (this.manager?.skipMicTargetWrites) {
      return;
    }

    try {
      // The output value has already been processed in setInputValue
      const normalizedValue = this.lastOutputValue || 0;

      // Only update target if we have one
      if (this.targetController && this.targetName) {
        if (this.isListTarget) {
          if (this.listHit) {
            this._stepList();
            this.targetController.setValue(this.currentIndex);
            this._lastAppliedValue = this.currentIndex;
            this._driving = true;
            this.listHit = false;
          }
          return;
        }

        // Silence keeps the authored preset value. Audio maps min..max.
        // Falling back to silence restores the value captured at attach.
        if (normalizedValue > 0) {
          const mappedValue = this.min + normalizedValue * (this.max - this.min);
          this.targetController.setValue(mappedValue);
          this._lastAppliedValue = mappedValue;
          this._driving = true;

          if (normalizedValue > 0.2) {
            if (this.db) console.log(`Setting ${this.targetName} to ${mappedValue.toFixed(2)} (from ${normalizedValue.toFixed(2)})`);
          }
        } else if (this._driving) {
          this.resetToOriginal();
          this._driving = false;
          this._lastAppliedValue = undefined;
        }
      }
    } catch (e) {
      console.error(
        `Error updating input modulator for ${this.targetName || "unnamed"}:`,
        e
      );
    }
  }

  disable(options = {}) {
    this.enabled = false;
    this.resetEnvelope();
    this._driving = false;
    this._lastAppliedValue = undefined;
    // Preset replace already wrote the new slider value. Restoring the value
    // captured when this modulator attached would overwrite it.
    if (options.restore !== false) this.resetToOriginal();
  }
}
