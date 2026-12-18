import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { InputModulator } from "../input/inputModulator.js";
import { ModulatorManager } from "../input/modulatorManager.js";
import { MasterPresetHandler } from "./masterPresetHandler.js";

function presetData(file, board = "lab") {
  const body = JSON.parse(readFileSync(new URL(`../../store/presets/master/${board}/${file}`, import.meta.url), "utf8"));
  return body.data;
}

function phaseTarget(phase) {
  return {
    getValue() { return phase.value; },
    setValue(value) { phase.value = value; },
    min: 0,
    max: 1,
  };
}

function attachHeartPhase(manager, phase, heart) {
  const mod = manager.createPulseModulator();
  mod.min = heart.pulseModUi.modulators[0].min;
  mod.max = heart.pulseModUi.modulators[0].max;
  mod._loadingFromPreset = true;
  mod.setTarget("T-Phase");
  mod._loadingFromPreset = false;
  return mod;
}

test("replacing a preset drops the pulse modulator without restoring its captured phase", () => {
  const heart = presetData("heart-02.json");
  const holePhase = presetData("blackhole-01.json").turbulenceUi.controllers["T-Phase"];
  const phase = { value: heart.turbulenceUi.controllers["T-Phase"] };
  const manager = new ModulatorManager();
  manager.addTarget("T-Phase", phaseTarget(phase));
  attachHeartPhase(manager, phase, heart);

  phase.value = holePhase;
  manager.removeModulatorsByType("pulse", { restore: false });

  assert.equal(phase.value, holePhase);
  assert.equal(manager.getModulatorsByType("pulse").length, 0);
});

test("BlackHole_01 keeps its T-Phase after Heart_02", () => {
  const heart = presetData("heart-02.json");
  const hole = presetData("blackhole-01.json");
  const holePhase = hole.turbulenceUi.controllers["T-Phase"];
  const phase = { value: heart.turbulenceUi.controllers["T-Phase"] };
  const target = phaseTarget(phase);
  const manager = new ModulatorManager();
  manager.addTarget("T-Phase", target);
  attachHeartPhase(manager, phase, heart);

  const handler = new MasterPresetHandler("savedMasterPresets", {}, []);
  handler.presets = { BlackHole_01: hole };
  handler.uiComponents = {
    turbulenceUi: {
      setData(data) {
        const next = data?.controllers?.["T-Phase"];
        if (typeof next === "number") target.setValue(next);
        return true;
      },
    },
    pulseModUi: {
      setData(data, options = {}) {
        manager.removeModulatorsByType("pulse", options);
        assert.equal(data.modulators.length, 0);
        return true;
      },
    },
  };

  assert.equal(handler.applyPreset("BlackHole_01"), true);
  assert.equal(phase.value, holePhase);
});

function scaleTarget(scale) {
  return {
    getValue() { return scale.value; },
    setValue(value) { scale.value = value; },
    min: 0.1,
    max: 10,
  };
}

function attachAudioHeartScale(manager, scale, heart) {
  const mod = manager.createInputModulator();
  const slot = heart.inputModUi.modulators[0];
  mod.min = slot.min;
  mod.max = slot.max;
  mod.sensitivity = slot.sensitivity;
  mod.setTarget("T-Scale");
  mod.min = slot.min;
  mod.max = slot.max;
  return mod;
}

test("replacing a preset drops the mic modulator without restoring its captured T-Scale", () => {
  const heart = presetData("audio-heart-01.json", "1.85B");
  const arturiaScale = presetData("arturia-01.json", "1.85B").turbulenceUi.controllers["T-Scale"];
  const scale = { value: heart.turbulenceUi.controllers["T-Scale"] };
  const manager = new ModulatorManager();
  manager.addTarget("T-Scale", scaleTarget(scale));
  attachAudioHeartScale(manager, scale, heart);

  scale.value = arturiaScale;
  manager.removeModulatorsByType("input", { restore: false });

  assert.equal(scale.value, arturiaScale);
  assert.equal(manager.getModulatorsByType("input").length, 0);
});

test("Arturia_01 keeps its T-Scale after Audio-Heart_01", () => {
  const heart = presetData("audio-heart-01.json", "1.85B");
  const arturia = presetData("arturia-01.json", "1.85B");
  const arturiaScale = arturia.turbulenceUi.controllers["T-Scale"];
  const scale = { value: heart.turbulenceUi.controllers["T-Scale"] };
  const target = scaleTarget(scale);
  const manager = new ModulatorManager();
  manager.addTarget("T-Scale", target);
  attachAudioHeartScale(manager, scale, heart);

  const handler = new MasterPresetHandler("savedMasterPresets", {}, []);
  handler.presets = { Arturia_01: arturia };
  handler.uiComponents = {
    turbulenceUi: {
      setData(data) {
        const next = data?.controllers?.["T-Scale"];
        if (typeof next === "number") target.setValue(next);
        return true;
      },
    },
    inputModUi: {
      setData(data, options = {}) {
        manager.removeModulatorsByType("input", options);
        assert.equal(data.modulators.length, 0);
        return true;
      },
    },
  };

  assert.equal(handler.applyPreset("Arturia_01"), true);
  assert.equal(scale.value, arturiaScale);
});

test("turning mic modulators off still restores the captured T-Scale", () => {
  const heart = presetData("audio-heart-01.json", "1.85B");
  const heartScale = heart.turbulenceUi.controllers["T-Scale"];
  const scale = { value: heartScale };
  const manager = new ModulatorManager();
  manager.addTarget("T-Scale", scaleTarget(scale));
  attachAudioHeartScale(manager, scale, heart);
  scale.value = 0.9;

  manager.removeModulatorsByType("input");

  assert.equal(scale.value, heartScale);
});

test("turning pulse modulators off still restores the captured value", () => {
  const heart = presetData("heart-02.json");
  const heartPhase = heart.turbulenceUi.controllers["T-Phase"];
  const phase = { value: heartPhase };
  const manager = new ModulatorManager();
  manager.addTarget("T-Phase", phaseTarget(phase));
  attachHeartPhase(manager, phase, heart);
  phase.value = 0.9;

  manager.removeModulatorsByType("pulse");

  assert.equal(phase.value, heartPhase);
});
