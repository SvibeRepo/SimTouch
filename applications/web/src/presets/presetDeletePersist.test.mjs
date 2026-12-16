/**
 * Delete must survive a restart. Store files stay on disk; the working list
 * hides those names, and that hide has to be in localStorage.
 *
 * Run: node --test src/presets/presetDeletePersist.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { MasterPresetHandler } from "./masterPresetHandler.js";
import { SimplePresetHandler } from "./simplePresetHandler.js";

function mockLocalStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  localStorage.setItem("presetStoreLocalSplit", "1");
  return map;
}

function seedMaster(handler, files) {
  handler.boards = ["lab"];
  handler.activeBoard = "lab";
  handler.storeReachable = true;
  handler.filePresetsByBoard = { lab: { ...files } };
  handler.localPresetsByBoard = { lab: {} };
  handler.hiddenNamesByBoard = { lab: new Set() };
  handler._syncActiveSlices();
  handler._rebuildView();
}

/** What loadFiles does after the store responds: read localStorage over the files. */
function restartMaster(files) {
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  handler.boards = ["lab"];
  handler.activeBoard = "lab";
  handler.storeReachable = true;
  handler.filePresetsByBoard = { lab: { ...files } };
  handler._loadLocal();
  handler._syncActiveSlices();
  handler._rebuildView();
  return handler;
}

test("deleted store preset stays off the master list after restart", () => {
  mockLocalStorage();
  const files = {
    Heart_01: { paramUi: { marker: "heart" } },
    Other: { paramUi: { marker: "other" } },
  };
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, files);

  assert.equal(handler.deletePreset("Heart_01"), true);
  assert.equal(handler.getPresetOptions().includes("Heart_01"), false);

  const restarted = restartMaster(files);
  assert.equal(restarted.getPresetOptions().includes("Heart_01"), false);
  assert.equal(restarted.getPresetOptions().includes("Other"), true);
});

test("deleted local-only master preset stays gone after restart", () => {
  mockLocalStorage();
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, { Other: { paramUi: { marker: "other" } } });
  assert.equal(handler.savePreset("Mine", { paramUi: { marker: "mine" } }), true);
  assert.equal(handler.deletePreset("Mine"), true);

  const restarted = restartMaster({ Other: { paramUi: { marker: "other" } } });
  assert.equal(restarted.getPresetOptions().includes("Mine"), false);
  assert.equal(restarted.getPresetOptions().includes("Other"), true);
});

test("saving a deleted store preset brings that name back after restart", () => {
  mockLocalStorage();
  const files = { Heart_01: { paramUi: { marker: "heart" } } };
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, files);
  handler.deletePreset("Heart_01");
  assert.equal(handler.savePreset("Heart_01", { paramUi: { marker: "edited" } }), true);

  const restarted = restartMaster(files);
  assert.equal(restarted.getPresetOptions().includes("Heart_01"), true);
  assert.equal(restarted.presets.Heart_01.paramUi.marker, "edited");
});

test("deleted store preset stays off a panel list after restart", () => {
  mockLocalStorage();
  const files = {
    Swirl: { controllers: { amount: 1 } },
    Other: { controllers: { amount: 2 } },
  };
  const handler = new SimplePresetHandler("savedTurbulencePresets", { Default: { controllers: {} } }, ["Default"]);
  handler.storeReachable = true;
  handler.filePresets = { ...files };
  handler._loadLocal();
  handler._rebuildView();

  assert.equal(handler.deletePreset("Swirl"), true);

  const restarted = new SimplePresetHandler(
    "savedTurbulencePresets",
    { Default: { controllers: {} } },
    ["Default"]
  );
  restarted.storeReachable = true;
  restarted.filePresets = { ...files };
  restarted._loadLocal();
  restarted._rebuildView();

  assert.equal(restarted.getPresetOptions().includes("Swirl"), false);
  assert.equal(restarted.getPresetOptions().includes("Other"), true);
});
