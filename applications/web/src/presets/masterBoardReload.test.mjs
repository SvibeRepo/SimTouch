/**
 * Re-read active board files: local presets stay; star clears when file matches.
 * Export uses the localStorage body for master.
 *
 * Run: node --test src/presets/masterBoardReload.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { MasterPresetHandler } from "./masterPresetHandler.js";
import { PresetManager } from "./presetManager.js";
import { presetFlags } from "./presetFlags.js";
import {
  addToBoardPlayOrder,
  getBoardPlayOrder,
  pruneBoardPlayOrder,
  setBoardPlayOrder,
} from "./masterPlayOrder.js";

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

function seedMaster(handler, { labFiles, labLocal }) {
  handler.boards = ["lab"];
  handler.activeBoard = "lab";
  handler.storeReachable = true;
  handler.filePresetsByBoard = { lab: { ...labFiles } };
  handler.localPresetsByBoard = { lab: { ...labLocal } };
  handler.hiddenNamesByBoard = { lab: new Set() };
  handler._syncActiveSlices();
  handler._rebuildView();
}

test("isLocalChange is false when local matches file", () => {
  mockLocalStorage();
  const body = { paramUi: { marker: "same" } };
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, {
    labFiles: { Heart_01: body },
    labLocal: { Heart_01: JSON.parse(JSON.stringify(body)) },
  });
  assert.equal(handler.isLocalChange("Heart_01"), false);
});

test("isLocalChange is true when local differs from file", () => {
  mockLocalStorage();
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, {
    labFiles: { Heart_01: { paramUi: { marker: "disk" } } },
    labLocal: { Heart_01: { paramUi: { marker: "local" } } },
  });
  assert.equal(handler.isLocalChange("Heart_01"), true);
});

test("isLocalChange is true when local has no file", () => {
  mockLocalStorage();
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, {
    labFiles: {},
    labLocal: { OnlyLocal: { paramUi: { marker: "browser" } } },
  });
  assert.equal(handler.isLocalChange("OnlyLocal"), true);
});

test("reloadActiveBoardFiles replaces filePresets and leaves localPresets", async () => {
  mockLocalStorage();
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, {
    labFiles: { Heart_01: { paramUi: { marker: "old-disk" } } },
    labLocal: { Heart_01: { paramUi: { marker: "local" } }, OnlyLocal: { paramUi: { marker: "keep" } } },
  });

  const fresh = { Heart_01: { paramUi: { marker: "local" } } };
  handler._loadBoardFiles = async () => fresh;

  const result = await handler.reloadActiveBoardFiles();
  assert.equal(result.ok, true);
  assert.equal(handler.filePresets.Heart_01.paramUi.marker, "local");
  assert.equal(handler.localPresets.OnlyLocal.paramUi.marker, "keep");
  assert.equal(handler.isLocalChange("Heart_01"), false);
  assert.equal(handler.isLocalChange("OnlyLocal"), true);
});

test("reloadActiveBoardFiles leaves cache when load fails", async () => {
  mockLocalStorage();
  const handler = new MasterPresetHandler("savedMasterPresets", { Default: {} }, ["Default"]);
  seedMaster(handler, {
    labFiles: { Heart_01: { paramUi: { marker: "cached" } } },
    labLocal: {},
  });
  handler._loadBoardFiles = async () => null;
  const result = await handler.reloadActiveBoardFiles();
  assert.equal(result.ok, false);
  assert.equal(handler.filePresets.Heart_01.paramUi.marker, "cached");
});

test("master export uses localStorage body when present", () => {
  mockLocalStorage();
  assert.equal(presetFlags.useLocalStorage, true);
  const paramUi = makeUi("live");
  const manager = new PresetManager({ paramUi });
  const handler = manager.getHandler(PresetManager.TYPES.MASTER);
  seedMaster(handler, {
    labFiles: { Heart_01: { paramUi: { marker: "disk" } } },
    labLocal: { Heart_01: { paramUi: { marker: "saved-local" } } },
  });
  handler.selectedPreset = "Heart_01";
  paramUi.setData({ marker: "live-tweaked" });

  const file = manager.selectedPresetFile(PresetManager.TYPES.MASTER);
  assert.equal(file.name, "Heart_01");
  assert.equal(file.data.paramUi.marker, "saved-local");
});

test("play order prune drops missing names and keeps order", () => {
  mockLocalStorage();
  setBoardPlayOrder("lab", ["A", "B", "C"]);
  const pruned = pruneBoardPlayOrder("lab", ["C", "A"]);
  assert.deepEqual(pruned, ["A", "C"]);
  assert.deepEqual(getBoardPlayOrder("lab"), ["A", "C"]);
});

test("addToBoardPlayOrder skips duplicates", () => {
  mockLocalStorage();
  setBoardPlayOrder("lab", ["Heart_01"]);
  addToBoardPlayOrder("lab", "Heart_01");
  addToBoardPlayOrder("lab", "Blob_01");
  assert.deepEqual(getBoardPlayOrder("lab"), ["Heart_01", "Blob_01"]);
});
