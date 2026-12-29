/** Lab URL query: board folder and master preset name. */

import { matchBoardFolder } from "./boardPresetMap.js";
import { slugPresetName } from "./presetSlug.js";

function queryValue(params, key) {
  const raw = params.get(key);
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed || null;
}

export function readPresetUrl(search) {
  const text = typeof search === "string" ? search : "";
  const params = new URLSearchParams(text.startsWith("?") ? text.slice(1) : text);
  return {
    board: queryValue(params, "board"),
    preset: queryValue(params, "preset"),
  };
}

export function resolvePresetName(wanted, options) {
  if (typeof wanted !== "string" || !wanted || !Array.isArray(options)) return null;
  if (options.includes(wanted)) return wanted;
  const lower = wanted.toLowerCase();
  const byCase = options.find((name) => typeof name === "string" && name.toLowerCase() === lower);
  if (byCase) return byCase;
  const slug = slugPresetName(wanted);
  return options.find((name) => typeof name === "string" && slugPresetName(name) === slug) || null;
}

/**
 * Apply ?board=&preset= after the store is loaded.
 * A matched board stays locked so hello cannot switch the folder.
 */
export function applyPresetUrl(manager, search) {
  if (!manager) return false;
  const { board, preset } = readPresetUrl(search);
  if (!board && !preset) return false;

  let applied = false;

  if (board) {
    const folder = matchBoardFolder(board, manager.getMasterBoards());
    if (!folder) {
      console.warn(`[presets] URL board "${board}" not in store`);
    } else {
      if (folder !== manager.getMasterBoard()) {
        manager.setMasterBoard(folder);
      }
      manager.urlBoardLocked = true;
      applied = true;
    }
  }

  if (preset) {
    const name = resolvePresetName(preset, manager.getPresetOptions(manager.constructor.TYPES.MASTER));
    if (!name) {
      console.warn(`[presets] URL preset "${preset}" not on board ${manager.getMasterBoard()}`);
    } else {
      manager.loadPreset(manager.constructor.TYPES.MASTER, name);
      applied = true;
    }
  }

  return applied;
}
