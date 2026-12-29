/**
 * Lab URL selects master board and preset on load.
 * Run: node --test src/presets/presetUrl.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { PresetManager } from "./presetManager.js";
import { applyPresetUrl, readPresetUrl, resolvePresetName } from "./presetUrl.js";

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

function seedMasterBoards(handler, boards) {
  handler.boards = Object.keys(boards);
  handler.activeBoard = handler.boards.includes("lab") ? "lab" : handler.boards[0];
  handler.storeReachable = true;
  handler.filePresetsByBoard = {};
  handler.localPresetsByBoard = {};
  handler.hiddenNamesByBoard = {};
  for (const [board, files] of Object.entries(boards)) {
    handler.filePresetsByBoard[board] = { ...files };
    handler.localPresetsByBoard[board] = {};
    handler.hiddenNamesByBoard[board] = new Set();
  }
  handler._syncActiveSlices();
  handler._rebuildView();
}

function makeManager() {
  mockLocalStorage();
  const paramUi = makeUi("live");
  const manager = new PresetManager({ paramUi });
  const handler = manager.getHandler(PresetManager.TYPES.MASTER);
  seedMasterBoards(handler, {
    lab: {
      LavaLamp_01: { paramUi: { marker: "lab-LavaLamp_01" } },
    },
    "1.85B": {
      Arturia_01: { paramUi: { marker: "1.85B-Arturia_01" } },
      LavaLamp_01: { paramUi: { marker: "1.85B-LavaLamp_01" } },
    },
    "3.4c": {
      BlackHole_01: { paramUi: { marker: "3.4c-BlackHole_01" } },
    },
  });
  handler.selectedPreset = "LavaLamp_01";
  paramUi.setData({ marker: "lab-LavaLamp_01" });
  return { manager, handler, paramUi };
}

test("readPresetUrl reads board and preset from the query", () => {
  assert.deepEqual(readPresetUrl("?board=1.85B&preset=Arturia_01"), {
    board: "1.85B",
    preset: "Arturia_01",
  });
  assert.deepEqual(readPresetUrl("board=1.85B"), {
    board: "1.85B",
    preset: null,
  });
  assert.deepEqual(readPresetUrl(""), { board: null, preset: null });
});

test("resolvePresetName matches display name, case, and slug", () => {
  const options = ["Arturia_01", "LavaLamp_01"];
  assert.equal(resolvePresetName("Arturia_01", options), "Arturia_01");
  assert.equal(resolvePresetName("arturia_01", options), "Arturia_01");
  assert.equal(resolvePresetName("arturia-01", options), "Arturia_01");
  assert.equal(resolvePresetName("missing", options), null);
});

test("applyPresetUrl loads 1.85B Arturia_01 from the query", () => {
  const { manager, handler, paramUi } = makeManager();
  const ok = applyPresetUrl(manager, "?board=1.85B&preset=Arturia_01");
  assert.equal(ok, true);
  assert.equal(handler.getActiveBoard(), "1.85B");
  assert.equal(handler.getSelectedPreset(), "Arturia_01");
  assert.equal(paramUi.getData().marker, "1.85B-Arturia_01");
});

test("applyPresetUrl accepts the arturia-01 slug", () => {
  const { manager, handler, paramUi } = makeManager();
  applyPresetUrl(manager, "?board=1.85B&preset=arturia-01");
  assert.equal(handler.getSelectedPreset(), "Arturia_01");
  assert.equal(paramUi.getData().marker, "1.85B-Arturia_01");
});

test("unknown board or preset leaves the current selection", () => {
  const { manager, handler, paramUi } = makeManager();
  applyPresetUrl(manager, "?board=missing&preset=Arturia_01");
  assert.equal(handler.getActiveBoard(), "lab");
  assert.equal(handler.getSelectedPreset(), "LavaLamp_01");
  assert.equal(paramUi.getData().marker, "lab-LavaLamp_01");
});

test("hello does not override a URL board", () => {
  const { manager, handler, paramUi } = makeManager();
  applyPresetUrl(manager, "?board=1.85B&preset=Arturia_01");
  manager.setMasterBoardFromHello("3.4c");
  assert.equal(handler.getActiveBoard(), "1.85B");
  assert.equal(handler.getSelectedPreset(), "Arturia_01");
  assert.equal(paramUi.getData().marker, "1.85B-Arturia_01");
});
