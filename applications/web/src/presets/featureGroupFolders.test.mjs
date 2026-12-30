/**
 * Master preset load opens used feature groups and closes unused ones.
 *
 * Run: node --test src/presets/featureGroupFolders.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MasterPresetHandler } from "./masterPresetHandler.js";
import { SimplePresetHandler } from "./simplePresetHandler.js";
import { syncFeatureGroupFolders } from "./featureGroupFolders.js";

function presetData(file, board = "lab") {
  const body = JSON.parse(
    readFileSync(new URL(`../../store/presets/master/${board}/${file}`, import.meta.url), "utf8")
  );
  return body.data;
}

function fakeGui(startClosed = false) {
  return {
    _closed: startClosed,
    open() {
      this._closed = false;
    },
    close() {
      this._closed = true;
    },
  };
}

function fakePanel(data, startClosed = false) {
  const panel = {
    gui: fakeGui(startClosed),
    data,
    getData() {
      return this.data;
    },
    setData(next) {
      if (next && typeof next === "object") this.data = next;
      return true;
    },
  };
  return panel;
}

function flagsOffTurbulence(extra = {}) {
  return {
    controllers: {
      "T-AfPosition": false,
      "T-AfPopulate": false,
      "T-AfScaleF": false,
      "T-AfSwurl": false,
      "T-AfScale": false,
      "T-Pos Sens": 7.79,
      "T-Swurl": 1.2,
      ...extra,
    },
  };
}

test("all turbulence flags off closes Turbulence even with leftover sliders", () => {
  const lava = presetData("lavalamp-01.json");
  const turbulenceUi = fakePanel(lava.turbulenceUi, false);
  syncFeatureGroupFolders({ turbulenceUi });
  assert.equal(turbulenceUi.gui._closed, true);
});

test("one turbulence flag on opens Turbulence", () => {
  const heart = presetData("heart-02.json");
  const turbulenceUi = fakePanel(heart.turbulenceUi, true);
  syncFeatureGroupFolders({ turbulenceUi });
  assert.equal(heart.turbulenceUi.controllers["T-AfScale"], true);
  assert.equal(turbulenceUi.gui._closed, false);
});

test("V-Strength 0 closes Voronoi", () => {
  const voronoiUi = fakePanel({ controllers: { "V-Strength": 0 } }, false);
  syncFeatureGroupFolders({ voronoiUi });
  assert.equal(voronoiUi.gui._closed, true);
});

test("V-Strength above 0 opens Voronoi", () => {
  const voronoiUi = fakePanel({ controllers: { "V-Strength": 1.5 } }, true);
  syncFeatureGroupFolders({ voronoiUi });
  assert.equal(voronoiUi.gui._closed, false);
});

test("Organic None closes the group", () => {
  const organicUi = fakePanel({ controllers: { "O-Behavior": "None" } }, false);
  syncFeatureGroupFolders({ organicUi });
  assert.equal(organicUi.gui._closed, true);
});

test("Organic Fluid opens the group", () => {
  const organicUi = fakePanel({ controllers: { "O-Behavior": "Fluid" } }, true);
  syncFeatureGroupFolders({ organicUi });
  assert.equal(organicUi.gui._closed, false);
});

test("empty Pulse list closes Pulse", () => {
  const pulseModUi = fakePanel({ modulators: [] }, false);
  syncFeatureGroupFolders({ pulseModUi });
  assert.equal(pulseModUi.gui._closed, true);
});

test("one Pulse modulator opens Pulse", () => {
  const pulseModUi = fakePanel({ modulators: [{ targetName: "T-Phase" }] }, true);
  syncFeatureGroupFolders({ pulseModUi });
  assert.equal(pulseModUi.gui._closed, false);
});

test("empty Mic list closes Mic", () => {
  const inputModUi = fakePanel({ modulators: [] }, false);
  syncFeatureGroupFolders({ inputModUi });
  assert.equal(inputModUi.gui._closed, true);
});

test("one Mic modulator opens Mic", () => {
  const inputModUi = fakePanel({ modulators: [{ targetName: "T-Scale" }] }, true);
  syncFeatureGroupFolders({ inputModUi });
  assert.equal(inputModUi.gui._closed, false);
});

test("missing gui skips that group", () => {
  const turbulenceUi = { getData: () => flagsOffTurbulence() };
  assert.doesNotThrow(() => syncFeatureGroupFolders({ turbulenceUi }));
});

test("master applyPreset closes unused Turbulence and opens used groups", () => {
  const lava = presetData("lavalamp-01.json");
  const turbulenceUi = fakePanel(
    {
      controllers: {
        "T-AfPosition": true,
        "T-AfPopulate": false,
        "T-AfScaleF": false,
        "T-AfSwurl": false,
        "T-AfScale": false,
      },
    },
    false
  );
  const voronoiUi = fakePanel({ controllers: { "V-Strength": 4 } }, false);
  const organicUi = fakePanel({ controllers: { "O-Behavior": "None" } }, true);
  const pulseModUi = fakePanel({ modulators: [{ targetName: "T-Phase" }] }, false);
  const inputModUi = fakePanel({ modulators: [{ targetName: "T-Scale" }] }, false);
  const gravityUi = fakePanel({ controllers: { "G-X": 0 } }, false);

  const handler = new MasterPresetHandler("savedMasterPresets", {}, []);
  handler.presets = { LavaLamp_01: lava };
  handler.uiComponents = {
    turbulenceUi,
    voronoiUi,
    organicUi,
    pulseModUi,
    inputModUi,
    gravityUi,
  };

  assert.equal(handler.applyPreset("LavaLamp_01"), true);
  assert.equal(turbulenceUi.gui._closed, true);
  assert.equal(voronoiUi.gui._closed, true);
  assert.equal(organicUi.gui._closed, false);
  assert.equal(pulseModUi.gui._closed, true);
  assert.equal(inputModUi.gui._closed, true);
  assert.equal(gravityUi.gui._closed, false);
});

test("Default master applyPreset runs the group pass", () => {
  const turbulenceUi = fakePanel(flagsOffTurbulence(), false);
  const handler = new MasterPresetHandler("savedMasterPresets", {}, []);
  handler.presets = {
    Default: {
      turbulenceUi: flagsOffTurbulence(),
    },
  };
  handler.uiComponents = { turbulenceUi };
  assert.equal(handler.applyPreset("Default"), true);
  assert.equal(turbulenceUi.gui._closed, true);
});

test("panel-only Turbulence load does not move the group", () => {
  const turbulenceUi = fakePanel(flagsOffTurbulence(), false);
  const handler = new SimplePresetHandler("savedTurbulencePresets", {}, []);
  handler.presets = { Quiet: flagsOffTurbulence() };
  assert.equal(handler.applyPreset("Quiet", turbulenceUi), true);
  assert.equal(turbulenceUi.gui._closed, false);
});
