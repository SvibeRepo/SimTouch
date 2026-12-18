/**
 * Hello handshake name → master preset folder.
 * Run: node --test src/presets/boardPresetMap.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { helloNameToBoard, matchBoardFolder } from "./boardPresetMap.js";

test("helloNameToBoard maps known handshake names", () => {
  assert.equal(helloNameToBoard("3.4C"), "3.4c");
  assert.equal(helloNameToBoard("1.85B"), "1.85B");
  assert.equal(helloNameToBoard("tRGB"), "tRGB");
});

test("helloNameToBoard uses a valid handshake name as the folder", () => {
  assert.equal(helloNameToBoard("lab"), "lab");
  assert.equal(helloNameToBoard("future-board"), "future-board");
});

test("helloNameToBoard rejects empty or unsafe names", () => {
  assert.equal(helloNameToBoard(""), null);
  assert.equal(helloNameToBoard(null), null);
  assert.equal(helloNameToBoard("../lab"), null);
  assert.equal(helloNameToBoard("bad name"), null);
});

test("matchBoardFolder finds an exact or case-insensitive store folder", () => {
  const boards = ["lab", "3.4c", "1.85B", "tRGB"];
  assert.equal(matchBoardFolder("1.85B", boards), "1.85B");
  assert.equal(matchBoardFolder("1.85b", boards), "1.85B");
  assert.equal(matchBoardFolder("3.4c", boards), "3.4c");
  assert.equal(matchBoardFolder("missing", boards), null);
});
