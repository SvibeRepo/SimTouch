/**
 * Repro: save master preset to another board folder must keep the live tweaked UI,
 * not reload that folder's selected/fallback preset before capture.
 *
 * Run: node --test src/presets/masterPresetSaveBoard.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { MasterPresetHandler } from "./masterPresetHandler.js";
import { PresetManager } from "./presetManager.js";
import { presetFlags } from "./presetFlags.js";

function mockLocalStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  return map;
}

function makeUi(marker) {
  let data = { marker };
  return {
    getData: () => ({ ...data }),
    setData: (next) => {
      data = next && typeof next === "object" ? { ...next } : { marker: next };
      return true;
    },
  };
}

function seedMasterBoards(handler, { lab, tRGB }) {
  handler.boards = ["lab", "tRGB"];
  handler.activeBoard = "lab";
  handler.storeReachable = true;
  handler.filePresetsByBoard = { lab: { ...lab }, tRGB: { ...tRGB } };
  handler.localPresetsByBoard = { lab: {}, tRGB: {} };
  handler.hiddenNamesByBoard = { lab: new Set(), tRGB: new Set() };
  handler._syncActiveSlices();
  handler._rebuildView();
}

/** Same entry PresetUi Save uses when the dialog returns a folder. */
function saveMasterLikePresetUi(manager, name, board) {
  return manager.saveMasterPresetToBoard(name, board);
}

test("saving BlackHole_01 to tRGB keeps lab tweaks, not the previous tRGB list preset", () => {
  mockLocalStorage();
  assert.equal(presetFlags.useLocalStorage, true);

  const bouncing = { paramUi: { marker: "3BouncingBall" } };
  const blackhole = { paramUi: { marker: "BlackHole_01-original" } };
  const tweaked = { marker: "BlackHole_01-tweaked" };

  const paramUi = makeUi("live");
  const manager = new PresetManager({ paramUi });
  const handler = manager.getHandler(PresetManager.TYPES.MASTER);

  seedMasterBoards(handler, {
    lab: {
      "3BouncingBall": bouncing,
      BlackHole_01: blackhole,
    },
    // tRGB already has the previous list item; BlackHole_01 is not there yet.
    tRGB: {
      "3BouncingBall": bouncing,
    },
  });

  handler.selectedPreset = "BlackHole_01";
  paramUi.setData(tweaked);

  const ok = saveMasterLikePresetUi(manager, "BlackHole_01", "tRGB");
  assert.equal(ok, true);
  assert.equal(handler.getActiveBoard(), "tRGB");

  const saved = handler.localPresetsByBoard.tRGB.BlackHole_01
    || handler.presets.BlackHole_01;
  assert.ok(saved, "BlackHole_01 should exist on tRGB after save");
  assert.equal(
    saved.paramUi?.marker,
    "BlackHole_01-tweaked",
    "saved payload must be the tweaked live UI, not 3BouncingBall from the target folder"
  );
  assert.notEqual(
    saved.paramUi?.marker,
    "3BouncingBall",
    "must not write the previous preset in the tRGB list"
  );
});

test("setMasterBoard still loads the target folder selected preset by default", () => {
  mockLocalStorage();
  const bouncing = { paramUi: { marker: "3BouncingBall" } };
  const blackhole = { paramUi: { marker: "BlackHole_01" } };
  const paramUi = makeUi("live");
  const manager = new PresetManager({ paramUi });
  const handler = manager.getHandler(PresetManager.TYPES.MASTER);

  seedMasterBoards(handler, {
    lab: { BlackHole_01: blackhole },
    tRGB: { "3BouncingBall": bouncing },
  });
  handler.selectedPreset = "BlackHole_01";
  paramUi.setData(blackhole.paramUi);

  manager.setMasterBoard("tRGB");
  assert.equal(paramUi.getData().marker, "3BouncingBall");
});
