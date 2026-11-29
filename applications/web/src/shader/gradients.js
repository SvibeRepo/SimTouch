import c0 from "./gradients/c0.js";
import c1 from "./gradients/c1.js";
import c2 from "./gradients/c2.js";
import c3 from "./gradients/c3.js";
import c4 from "./gradients/c4.js";
import c5 from "./gradients/c5.js";
import c6 from "./gradients/c6.js";
import c7 from "./gradients/c7.js";
import c8 from "./gradients/c8.js";
import c9 from "./gradients/c9.js";
import c10 from "./gradients/c10.js";
import { comManager } from "../com/comManager.js";
import { debugManager } from '../util/debugManager.js';
export class Gradients {
  // 256-entry 8-bit tables. Stored preset ids stay c0–c10.
  static PRESETS = {
    c0,
    c1,
    c2,
    c3,
    c4,
    c5,
    c6,
    c7,
    c8,
    c9,
    c10,
  };

  // Display names for c0–c10. Same order as the Waveshare tune page (param 146).
  static THEME_LABELS = {
    c0: "Fire",
    c1: "Magenta",
    c2: "Sunset",
    c3: "Grove",
    c4: "Violet",
    c5: "Twilight",
    c6: "Emerald",
    c7: "Aurora",
    c8: "Gold",
    c9: "Ice",
    c10: "Gray",
  };

  constructor(presetName = "c0") {
    this.currentPreset = presetName;
    this.points = [];
    this.inverted = false;
    this.forwardValues = new Array(256).fill(0).map(() => ({ r: 0, g: 0, b: 0 }));
    this.values = new Array(256).fill(0).map(() => ({ r: 0, g: 0, b: 0 }));
    this.comManager = comManager;
    this.applyPreset(presetName);
  }

  get db() {
    return debugManager.get('gradients');
  }

  applyPreset(presetName) {
    if (this.db) console.log(`>>> applyPreset called with presetName: ${typeof presetName}`, presetName);
    if (!Gradients.PRESETS[presetName]) {
      console.warn(`Preset "${presetName}" not found, using default`);
      presetName = "c0";
    }

    const oldPreset = this.currentPreset;
    this.currentPreset = presetName;

    // 256 8-bit samples. Index is the cell byte. RGB565 packing of these is sim_palettes.cpp.
    const preset = Gradients.PRESETS[presetName];
    this.points = preset;
    for (let i = 0; i < 256; i++) {
      const sample = preset[i];
      this.forwardValues[i].r = sample[0] / 255;
      this.forwardValues[i].g = sample[1] / 255;
      this.forwardValues[i].b = sample[2] / 255;
    }
    this.refreshServedValues();

    // If preset actually changed, send notification over socket
    if (oldPreset !== presetName) {
      if (this.db) console.log(`>>> applyPreset calling sendGradientsUpdate`);
    }

    return this.points;
  }

  setInverted(inverted) {
    this.inverted = inverted === true;
    this.refreshServedValues();
  }

  isInverted() {
    return this.inverted === true;
  }

  refreshServedValues() {
    for (let i = 0; i < 256; i++) {
      const src = this.inverted ? this.forwardValues[255 - i] : this.forwardValues[i];
      this.values[i].r = src.r;
      this.values[i].g = src.g;
      this.values[i].b = src.b;
    }
  }

  setColorStops(colorStopsArray) {
    // Validation
    if (!Array.isArray(colorStopsArray) || colorStopsArray.length < 2) {
      console.warn("setColorStops: Input must be an array with at least two color stops.");
      return false;
    }
    const isValid = colorStopsArray.every(stop =>
      typeof stop.pos === 'number' &&
      typeof stop.color === 'object' &&
      stop.color !== null &&
      typeof stop.color.r === 'number' &&
      typeof stop.color.g === 'number' &&
      typeof stop.color.b === 'number'
    );
    if (!isValid) {
      console.warn("setColorStops: Each color stop must have { pos: number, color: { r: number, g: number, b: number } }.");
      return false;
    }

    // Deep clone and sort
    this.points = JSON.parse(JSON.stringify(colorStopsArray));
    this.points.sort((a, b) => a.pos - b.pos);

    // Set state and update lookup table
    this.currentPreset = "custom"; // Use "custom" to indicate non-preset state
    this.update();

    console.log("setColorStops: Successfully applied custom color stops.");
    return true;
  }



  // Get the numeric index of a preset (c0=0, c1=1, etc.)
  getPresetIndex(presetName) {
    const presetNames = this.getPresetNames();
    return presetNames.indexOf(presetName);
  }

  getPresetNames() {
    return Object.keys(Gradients.PRESETS);
  }

  // lil-gui options: label → stored preset id (c0–c10).
  getPresetOptions() {
    const options = {};
    for (const name of this.getPresetNames()) {
      options[Gradients.THEME_LABELS[name] || name] = name;
    }
    return options;
  }

  getCurrentPreset() {
    return this.currentPreset;
  }

  update() {
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let lower = this.points[0];
      let upper = this.points[this.points.length - 1];

      for (let j = 0; j < this.points.length - 1; j++) {
        if (t * 100 >= this.points[j].pos && t * 100 < this.points[j + 1].pos) {
          lower = this.points[j];
          upper = this.points[j + 1];
          break;
        }
      }

      const range = upper.pos - lower.pos;
      const localT = (t * 100 - lower.pos) / range;

      this.forwardValues[i] = {
        r: this.lerp(lower.color.r, upper.color.r, localT),
        g: this.lerp(lower.color.g, upper.color.g, localT),
        b: this.lerp(lower.color.b, upper.color.b, localT),
      };
    }
    this.refreshServedValues();
  }

  lerp(a, b, t) {
    return a + (b - a) * t;
  }

  getPoints() {
    return this.points;
  }

  getValues() {
    return this.values;
  }
}
