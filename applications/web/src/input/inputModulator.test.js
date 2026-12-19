import assert from "node:assert/strict";
import test from "node:test";
import { InputModulator } from "./inputModulator.js";

function makeMod(overrides = {}) {
  const mod = new InputModulator({});
  mod.sensitivity = 1;
  mod.threshold = 0;
  mod.attack = 0.5;
  mod.release = 0.5;
  Object.assign(mod, overrides);
  return mod;
}

function step(mod, level) {
  mod.setInputValue(level);
  return mod.lastOutputValue;
}

test("Follow attack 0.5 from 0 toward 1 yields 0.5", () => {
  const mod = makeMod({ envelope: "Follow" });
  assert.equal(step(mod, 1), 0.5);
});

test("Pulse Rise jumps on the hit, then decays while the level stays high", () => {
  const mod = makeMod({ envelope: "Pulse", hit: "Rise", release: 0.5 });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 1), 0.5);
});

test("Pulse Peak-hold keeps a constant 1", () => {
  const mod = makeMod({ envelope: "Pulse", hit: "Peak-hold", release: 0.5 });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 1), 1);
});

test("Pulse Lock ignores a second rise until the output has fallen to 0", () => {
  const mod = makeMod({ envelope: "Pulse", hit: "Lock", release: 0.5 });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 0), 0.5);
  // 0 -> 1 is a Rise, but Lock is still holding the decay.
  assert.equal(step(mod, 1), 0.25);

  let out = mod.lastOutputValue;
  for (let i = 0; i < 20 && out > 0; i++) {
    out = step(mod, 1);
  }
  assert.equal(out, 0);

  // Unlock: a new Rise jumps again.
  assert.equal(step(mod, 0), 0);
  assert.equal(step(mod, 1), 1);
});

test("Pulse Rise Fall Threshold ignores a rise until the output falls below it", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Rise",
    release: 0.5,
    fallThreshold: 0.2,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 0), 0.5);
  // Rise while the decayed output is still >= 0.2.
  assert.equal(step(mod, 1), 0.25);
  // Constant high re-arms once 0.125 < 0.2, but Rise needs a new uptick.
  assert.equal(step(mod, 1), 0.125);
  assert.equal(step(mod, 0), 0.0625);
  assert.equal(step(mod, 1), 1);
});

test("Pulse Peak-hold Fall Threshold re-jumps after the output falls below it", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Peak-hold",
    release: 0.5,
    fallThreshold: 0.2,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 1), 0.5);
  assert.equal(step(mod, 1), 0.25);
  // Output has to land under Fall Threshold before the next pulse.
  assert.equal(step(mod, 1), 0.125);
  assert.equal(step(mod, 1), 1);
});

test("Pulse Peak-hold Fall 0.52 Release 0.7 falls under 0.52 before pulsing", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Peak-hold",
    release: 0.7,
    fallThreshold: 0.52,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 1), 0.7);
  const under = step(mod, 1);
  assert.ok(under < 0.52, `expected output under 0.52, got ${under}`);
  assert.equal(step(mod, 1), 1);
});

test("Pulse Lock Fall Threshold keeps a rise that happened while the output was still up", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Lock",
    release: 0.5,
    fallThreshold: 0.2,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 0.2), 0.5);
  // Rise while the output is still active: Fall holds it, and does not eat it.
  assert.equal(step(mod, 1), 0.25);
  // Output lands under Fall Threshold.
  assert.equal(step(mod, 1), 0.125);
  // Fallen: the held rise may pulse again.
  assert.equal(step(mod, 1), 1);
});

test("Pulse Rise Fall Threshold lets a held rise fire after the output has fallen", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Rise",
    release: 0.5,
    fallThreshold: 0.2,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 0.2), 0.5);
  assert.equal(step(mod, 1), 0.25);
  assert.equal(step(mod, 1), 0.125);
  assert.equal(step(mod, 1), 1);
});

test("Sensitivity 5 lifts a quiet level before the 0-1 clamp", () => {
  const mod = makeMod({ envelope: "Follow", attack: 0, sensitivity: 5 });
  assert.equal(step(mod, 0.1), 0.5);
  assert.equal(step(mod, 0.2), 1);
});

function scaleTarget(scale) {
  return {
    getValue() { return scale.value; },
    setValue(value) { scale.value = value; },
    min: 0.1,
    max: 10,
  };
}

function attachScaleMod(scale) {
  const manager = {
    targets: { "T-Scale": scaleTarget(scale) },
    resolveTargetName: (name) => name,
  };
  const mod = makeMod({
    envelope: "Follow",
    attack: 0,
    release: 0,
    sensitivity: 1,
    threshold: 0,
  });
  mod.manager = manager;
  mod.setTarget("T-Scale");
  mod.min = 0.6;
  mod.max = 1.06;
  return mod;
}

test("silence leaves the authored T-Scale until audio moves it", () => {
  const scale = { value: 0.609374463558197 };
  const mod = attachScaleMod(scale);
  mod.update();
  assert.equal(scale.value, 0.609374463558197);
});

test("audio maps T-Scale, then silence restores the authored value", () => {
  const authored = 0.609374463558197;
  const scale = { value: authored };
  const mod = attachScaleMod(scale);
  mod.setInputValue(1);
  mod.update();
  assert.equal(scale.value, 1.06);
  mod.setInputValue(0);
  mod.update();
  assert.equal(scale.value, authored);
});

test("lab PC audio still drives the lab target when a board is linked", () => {
  const authored = 0.609374463558197;
  const scale = { value: authored };
  const mod = attachScaleMod(scale);
  // A linked mic board owns the serial copy. The lab still writes its own
  // sim from PC audio so the two captures can be compared.
  mod.setInputValue(1);
  mod.update();
  assert.equal(scale.value, 1.06);
});

function themeTarget(theme) {
  const options = ["c0", "c1", "c2", "c3", "c4"];
  return {
    getValue() { return theme.value; },
    setValue(value) {
      if (typeof value === "number" && Number.isFinite(value)) {
        const index = Math.max(0, Math.min(options.length - 1, Math.round(value)));
        theme.value = options[index];
        return;
      }
      theme.value = value;
    },
    min: 0,
    max: options.length - 1,
    options,
  };
}

function attachThemeMod(theme, overrides = {}) {
  const manager = {
    targets: { Theme: themeTarget(theme) },
    resolveTargetName: (name) => name,
  };
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Rise",
    release: 0.5,
    sensitivity: 1,
    threshold: 0,
    step: "forward",
    min: 0,
    max: 4,
    ...overrides,
  });
  mod.manager = manager;
  mod.setTarget("Theme");
  mod.min = overrides.min ?? 0;
  mod.max = overrides.max ?? 4;
  return mod;
}

function pulseHit(mod, level = 1) {
  mod.setInputValue(level);
  mod.update();
}

test("Theme Rise steps once, then holds through silence", () => {
  const theme = { value: "c1" };
  const mod = attachThemeMod(theme);
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 0);
  assert.equal(theme.value, "c2");
});

test("Theme Peak-hold does not step every frame while the peak is held", () => {
  const theme = { value: "c1" };
  const mod = attachThemeMod(theme, { hit: "Peak-hold" });
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
});

test("Theme Lock waits until the envelope falls before the next step", () => {
  const theme = { value: "c1" };
  const mod = attachThemeMod(theme, { hit: "Lock", release: 0.5 });
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 0);
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
});

test("Theme Fall Threshold gates the next Rise step", () => {
  const theme = { value: "c1" };
  const mod = attachThemeMod(theme, { hit: "Rise", release: 0.5, fallThreshold: 0.2 });
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 0);
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  pulseHit(mod, 1);
  assert.equal(theme.value, "c3");
});

test("Theme forward wraps the Min/Max index window", () => {
  const theme = { value: "c3" };
  const mod = attachThemeMod(theme, { min: 2, max: 3 });
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
});

test("disabling a Theme modulator restores the authored palette", () => {
  const theme = { value: "c1" };
  const mod = attachThemeMod(theme);
  pulseHit(mod, 1);
  assert.equal(theme.value, "c2");
  mod.disable();
  assert.equal(theme.value, "c1");
});

test("Pulse Lock Fall Threshold re-arms before the output hits 0", () => {
  const mod = makeMod({
    envelope: "Pulse",
    hit: "Lock",
    release: 0.5,
    fallThreshold: 0.2,
  });
  assert.equal(step(mod, 1), 1);
  assert.equal(step(mod, 0), 0.5);
  assert.equal(step(mod, 1), 0.25);
  // 0.125 < 0.2 re-arms, but the band did not rise this frame.
  assert.equal(step(mod, 1), 0.125);
  assert.equal(step(mod, 0), 0.0625);
  assert.equal(step(mod, 1), 1);
});
