import { PresetBaseHandler } from "./presetBaseHandler.js";
import { debugManager } from "../util/debugManager.js";
import { presetFlags } from "./presetFlags.js";
import { syncFeatureGroupFolders } from "./featureGroupFolders.js";
import {
  DEFAULT_BOARD,
  isBoardFolderName,
  pickDefaultBoard,
} from "./boardPresetMap.js";

const SPLIT_FLAG = "presetStoreLocalSplit";
const LOCAL_VERSION = 2;

export class MasterPresetHandler extends PresetBaseHandler {
  constructor(storageKey, defaultPresets, protectedPresets) {
    super(storageKey, defaultPresets, protectedPresets);
    this.uiComponents = {};
    this.initialState = null;
    this.boards = [];
    this.activeBoard = DEFAULT_BOARD;
    this.filePresetsByBoard = {};
    this.localPresetsByBoard = {};
    this.hiddenNamesByBoard = {};
  }

  get db() {
    return debugManager.get('presets');
  }

  getBoards() {
    return this.boards.slice();
  }

  getActiveBoard() {
    return this.activeBoard;
  }

  /** Switch board. Returns true when the active board changed. */
  setActiveBoard(board) {
    if (!board || board === this.activeBoard) return false;
    if (!this.boards.includes(board)) return false;
    this.activeBoard = board;
    this._syncActiveSlices();
    this._rebuildView();
    return true;
  }

  /** Hello / map path: select board only if it exists on disk. */
  setActiveBoardIfPresent(board) {
    if (!board || !this.boards.includes(board)) return false;
    return this.setActiveBoard(board);
  }

  _syncActiveSlices() {
    if (!this.filePresetsByBoard[this.activeBoard]) {
      this.filePresetsByBoard[this.activeBoard] = {};
    }
    if (!this.localPresetsByBoard[this.activeBoard]) {
      this.localPresetsByBoard[this.activeBoard] = {};
    }
    if (!this.hiddenNamesByBoard[this.activeBoard]) {
      this.hiddenNamesByBoard[this.activeBoard] = new Set();
    }
    this.filePresets = this.filePresetsByBoard[this.activeBoard];
    this.localPresets = this.localPresetsByBoard[this.activeBoard];
    this.hiddenNames = this.hiddenNamesByBoard[this.activeBoard];
  }

  async _fetchBoardNames() {
    const origin = presetFlags.storeOrigin;
    const boardsResponse = await fetch(`${origin}/presets/master/`);
    if (!boardsResponse.ok) {
      throw new Error(`boards ${boardsResponse.status}`);
    }
    const boardNames = await boardsResponse.json();
    if (!Array.isArray(boardNames)) {
      throw new Error("boards list was not an array");
    }
    return boardNames.filter(isBoardFolderName);
  }

  /**
   * @returns {Promise<object|null>} name→data map, or null when the board list
   *   cannot be read (so callers can leave the previous cache alone).
   */
  async _loadBoardFiles(board) {
    const origin = presetFlags.storeOrigin;
    const files = {};
    try {
      const listResponse = await fetch(`${origin}/presets/master/${board}/`);
      if (!listResponse.ok) {
        console.warn(`Skipped master board list ${board}: ${listResponse.status}`);
        return null;
      }
      const filenames = await listResponse.json();
      if (!Array.isArray(filenames)) {
        console.warn(`Skipped master board list ${board}: not an array`);
        return null;
      }
      for (const filename of filenames) {
        try {
          const fileResponse = await fetch(
            `${origin}/presets/master/${board}/${filename}`
          );
          if (!fileResponse.ok) {
            console.warn(
              `Skipped preset file master/${board}/${filename}: ${fileResponse.status}`
            );
            continue;
          }
          const body = await fileResponse.json();
          if (!body || typeof body.name !== "string" || !("data" in body)) {
            console.warn(`Skipped unreadable preset file master/${board}/${filename}`);
            continue;
          }
          files[body.name] = body.data;
        } catch (error) {
          console.warn(`Skipped preset file master/${board}/${filename}`, error);
        }
      }
      return files;
    } catch (error) {
      console.warn(`Skipped master board ${board}`, error);
      return null;
    }
  }

  /**
   * Re-list board folders from the store. Loads files for newly seen boards only.
   * Keeps the active board and localStorage working copies.
   */
  async refreshBoards() {
    const before = this.boards.slice();
    try {
      const names = await this._fetchBoardNames();
      this.storeReachable = true;
      this.boards = names;
      for (const board of this.boards) {
        if (!Object.prototype.hasOwnProperty.call(this.filePresetsByBoard, board)) {
          this.filePresetsByBoard[board] = (await this._loadBoardFiles(board)) || {};
        }
        if (!this.localPresetsByBoard[board]) this.localPresetsByBoard[board] = {};
        if (!this.hiddenNamesByBoard[board]) this.hiddenNamesByBoard[board] = new Set();
      }
      let activeChanged = false;
      if (this.boards.length > 0 && !this.boards.includes(this.activeBoard)) {
        this.activeBoard = pickDefaultBoard(this.boards);
        activeChanged = true;
        this._syncActiveSlices();
        this._rebuildView();
      }
      const boardsChanged =
        before.length !== this.boards.length ||
        before.some((name, i) => name !== this.boards[i]);
      return { ok: true, boardsChanged, activeChanged };
    } catch (error) {
      if (this.db) console.warn("Preset store board refresh failed", error);
      return { ok: false, boardsChanged: false, activeChanged: false };
    }
  }

  /**
   * Re-fetch *.json for the active board. Replaces filePresets; leaves localPresets.
   * Star comparison then uses the files just read. Failed list leaves the cache alone.
   */
  async reloadActiveBoardFiles() {
    const board = this.activeBoard;
    if (!board) return { ok: false };
    const files = await this._loadBoardFiles(board);
    if (!files) {
      if (this.db) console.warn(`Preset store reload failed for ${board}`);
      return { ok: false };
    }
    this.storeReachable = true;
    this.filePresetsByBoard[board] = files;
    this._syncActiveSlices();
    this._rebuildView();
    return { ok: true };
  }

  async loadFiles() {
    this.filePresetsByBoard = {};
    this.boards = [];
    this.storeReachable = false;
    try {
      this.boards = await this._fetchBoardNames();
      this.storeReachable = true;
      this.activeBoard = pickDefaultBoard(this.boards);

      for (const board of this.boards) {
        this.filePresetsByBoard[board] = (await this._loadBoardFiles(board)) || {};
      }
    } catch (error) {
      this.storeReachable = false;
      if (this.db) console.warn("Preset store unreachable for master", error);
      if (this.boards.length === 0) {
        this.boards = [DEFAULT_BOARD];
        this.activeBoard = DEFAULT_BOARD;
        this.filePresetsByBoard[DEFAULT_BOARD] = {};
      }
    }

    this._loadLocal();
    this._syncActiveSlices();
    this._rebuildView();
    return this.storeReachable;
  }

  _loadLocal() {
    this.localPresetsByBoard = {};
    this.hiddenNamesByBoard = {};
    if (!presetFlags.useLocalStorage) {
      return;
    }
    const parsed = this._readLocalRaw();
    const boardsMap = this._normalizeLocalBoards(parsed);
    const hiddenMap = this._normalizeLocalHidden(parsed);
    const splitDone =
      typeof localStorage !== "undefined" && localStorage.getItem(SPLIT_FLAG) === "1";

    const boardNames = new Set([...Object.keys(boardsMap), ...Object.keys(hiddenMap)]);
    for (const board of boardNames) {
      if (!isBoardFolderName(board)) continue;
      const map = boardsMap[board];
      const mapOk = map && typeof map === "object" && !Array.isArray(map);
      if (map != null && !mapOk) continue;
      const files = this.filePresetsByBoard[board] || {};
      const local = {};
      if (mapOk) {
        if (this.storeReachable && !splitDone) {
          for (const name of Object.keys(map)) {
            if (!Object.prototype.hasOwnProperty.call(files, name)) {
              local[name] = map[name];
            }
          }
        } else {
          Object.assign(local, map);
        }
      }
      this.localPresetsByBoard[board] = local;
      this.hiddenNamesByBoard[board] = new Set(this._hiddenList(hiddenMap[board]));
    }

    if (this.storeReachable && !splitDone) {
      this._writeLocal();
    }
  }

  _normalizeLocalBoards(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    if (parsed.v === LOCAL_VERSION && parsed.boards && typeof parsed.boards === "object") {
      return parsed.boards;
    }
    // Pre-board flat map of master snapshots → lab.
    return { [DEFAULT_BOARD]: parsed };
  }

  _normalizeLocalHidden(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    if (parsed.v !== LOCAL_VERSION || !parsed.hidden || typeof parsed.hidden !== "object" || Array.isArray(parsed.hidden)) {
      return {};
    }
    return parsed.hidden;
  }

  _hiddenList(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((name) => typeof name === "string");
  }

  _writeLocal() {
    if (!presetFlags.useLocalStorage || typeof localStorage === "undefined") return false;
    // Keep the nested map in sync if a base method reassigned this.localPresets.
    if (this.activeBoard) {
      this.localPresetsByBoard[this.activeBoard] = this.localPresets;
      if (this.hiddenNames) this.hiddenNamesByBoard[this.activeBoard] = this.hiddenNames;
    }
    const hidden = {};
    for (const [board, names] of Object.entries(this.hiddenNamesByBoard)) {
      if (!(names instanceof Set) || names.size === 0) continue;
      const list = [...names].filter((name) => typeof name === "string").sort();
      if (list.length > 0) hidden[board] = list;
    }
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({ v: LOCAL_VERSION, boards: this.localPresetsByBoard, hidden })
      );
      return true;
    } catch (error) {
      console.error(`Failed to save presets for ${this.storageKey}:`, error);
      return false;
    }
  }

  /** Replace working copies for the active board only. */
  replaceLocal(map) {
    if (!presetFlags.useLocalStorage) return false;
    const previous = { ...this.localPresets };
    const previousHidden = new Set(this.hiddenNames);
    this.localPresets = {};
    this.localPresetsByBoard[this.activeBoard] = this.localPresets;
    this.hiddenNames.clear();
    if (!this._writeLocal()) {
      this.localPresets = previous;
      this.localPresetsByBoard[this.activeBoard] = this.localPresets;
      this.hiddenNames.clear();
      for (const name of previousHidden) this.hiddenNames.add(name);
      return false;
    }
    this._rebuildView();
    for (const [name, data] of Object.entries(map)) {
      if (this.protectedPresets.includes(name)) continue;
      if (!this.savePreset(name, data)) return false;
    }
    return true;
  }

  setComponents(components) {
    this.uiComponents = components;
    // setTimeout(() => this.captureInitialState(), 0); // Remove setTimeout
    // Don't call captureInitialState immediately
  }

  // New method to be called after handlers are set up
  finalizeInitialization() {
    this.captureInitialState();
  }

  captureInitialState() {
    // if (this.getPreset("Default")) return; // Don't overwrite if Default exists
    if (this.db) console.log("Capturing initial UI state for Default preset");
    const initialState = {};
    for (const key of Object.keys(this.uiComponents)) {
      const uiComponent = this.uiComponents[key];
      if (uiComponent && typeof uiComponent.getData === "function") {
        initialState[key] = uiComponent.getData();
        if (this.db) console.log(`Captured initial state from ${key}`);
      } else {
        console.warn(`Could not capture initial state from ${key}`);
      }
    }
    this.initialState = initialState;
    if (this.db) console.log("Initial state captured");
  }

  applyDefaultPreset() {
    if (this.db) console.log("Applying Default master preset");
    let success = true;

    try {
      if (this.initialState) {
        Object.entries(this.initialState).forEach(([key, data]) => {
          try {
            const component = this.uiComponents[key];
            const componentSuccess = component.setData(data);
            if (!componentSuccess) {
              console.warn(`Component ${key} returned false from setData()`);
              success = false;
            }
          } catch (error) {
            console.error(`Caught error applying initial state to component: ${key}`);
            success = false;
          }
        });
      } else {
        console.warn("No initial state captured - resetting critical components");
        this.resetCriticalComponents();
      }

      this.selectedPreset = "Default";
    } catch (error) {
      console.error("Error applying Default preset:", error);
      success = false;
    }

    syncFeatureGroupFolders(this.uiComponents);
    return success;
  }

  resetCriticalComponents() {
    console.log("Resetting critical components to defaults");
    let success = true;

    try {
      ["turbulenceUi", "voronoiUi"].forEach((key) => {
        try {
          const component = this.uiComponents[key];
          component.setData("None");
        } catch (error) {
          console.error(`Error resetting ${key}:`, error);
          success = false;
        }
      });

      try {
        this.uiComponents.pulseModUi.clearAllModulators({ restore: false });
      } catch (error) {
        console.error("Error clearing pulse modulators:", error);
        success = false;
      }

      try {
        this.uiComponents.inputModUi.clearAllModulators({ restore: false });
      } catch (error) {
        console.error("Error clearing input modulators:", error);
        success = false;
      }
    } catch (error) {
      console.error("Error in resetCriticalComponents:", error);
      success = false;
    }

    return success;
  }

  applyPreset(presetName) {
    if (presetName === "Default") {
      let success = true;
      if (this.db) console.log("Applying Default master preset");
      // Special handling for Default: Reload initial state
      const defaultState = this.getPreset("Default");
      if (defaultState) {
        // Add any specific reset logic here
        // Example: Reset simulation parameters or clear dynamic elements
        if (this.db) console.log("Resetting critical components to defaults");
        // TODO: Define what needs explicit resetting

        // After reset, apply the potentially modified 'Default' state

        try {
          Object.entries(defaultState).forEach(([key, data]) => {
            if (key === "inputsUi") return;
            try {
              const component = this.uiComponents[key];
              const componentSuccess = key === "inputModUi" || key === "pulseModUi"
                ? component.setData(data, { restore: false })
                : component.setData(data);
              if (!componentSuccess) {
                console.warn(`Component ${key} returned false from setData()`);
                success = false;
              }
            } catch (error) {
              console.error(`Caught error applying initial state to component: ${key}`);
              success = false;
            }
          });
        } catch (error) {
          console.error("Error applying Default preset:", error);
          success = false;
        }

        if (!this.applyInputsPreset(defaultState)) success = false;
        this.applyStoredGridTheme(defaultState);

        if (success) {
          this.selectedPreset = "Default";
          if (this.db) console.log(`Successfully applied master preset: ${presetName}`);
        }
      }
      syncFeatureGroupFolders(this.uiComponents);
      return success;
    }

    if (this.db) console.log("Loading Default master preset");
    const preset = this.getPreset(presetName);
    if (!preset) {
      console.warn(`Preset not found: ${presetName}`);
      return false;
    }

    if (this.db) console.log(`Applying master preset: ${presetName}`);
    let allSuccess = true;

    // Apply each part of the master preset
    [
      "paramUi",
      "particleUi",
      "gravityUi",
      "collisionUi",
      "boundaryUi",
      "turbulenceUi",
      "voronoiUi",
      "organicUi",
    ].forEach((key) => {
      const uiComponent = this.uiComponents[key];
      if (uiComponent && preset[key] && typeof uiComponent.setData === "function") {
        try {
          if (this.db) console.log(`Applying preset to ${key}`);
          const success = uiComponent.setData(preset[key]);
          if (!success) {
            // console.error(`Failed applying preset data to component: ${key}`);
            allSuccess = false;
          }
        } catch (error) {
          console.error(`Error applying preset to ${key}:`, error);
          allSuccess = false;
        }
      }
    });

    if (!this.applyInputsPreset(preset)) allSuccess = false;

    // Special handling for modulator types using dedicated presets
    if (this.uiComponents.pulseModUi && preset.pulseModUi) {
      const pulsePresetData = preset.pulseModUi;
      if (this.db) console.log("Applying pulse modulation preset");
      if (this.uiComponents.pulseModUi && typeof this.uiComponents.pulseModUi.setData === 'function') {
        // Panel values are already applied. Restoring a modulator's captured
        // slider (Heart T-Phase) would overwrite the preset just loaded.
        this.uiComponents.pulseModUi.setData(pulsePresetData, { restore: false });
      }
    }

    if (this.uiComponents.inputModUi && preset.inputModUi) {
      const inputPresetData = preset.inputModUi;
      if (this.db) console.log("Applying input modulation preset");
      if (this.uiComponents.inputModUi && typeof this.uiComponents.inputModUi.setData === 'function') {
        // Panel values are already applied. Restoring a modulator's captured
        // slider (Audio-Heart T-Scale) would overwrite the preset just loaded.
        this.uiComponents.inputModUi.setData(inputPresetData, { restore: false });
      }
    }

    this.applyStoredGridTheme(preset);

    if (allSuccess) {
      this.selectedPreset = presetName;
      if (this.db) console.log(`Successfully applied master preset: ${presetName}`);
    }

    syncFeatureGroupFolders(this.uiComponents);
    return allSuccess;
  }

  applyInputsPreset(preset) {
    const inputsUi = this.uiComponents?.inputsUi;
    if (!inputsUi || typeof inputsUi.setData !== "function") return true;
    const raw = preset?.inputsUi && typeof preset.inputsUi === "object" ? preset.inputsUi : {};
    const controllers =
      raw.controllers && typeof raw.controllers === "object" ? { ...raw.controllers } : {};
    if (controllers["Enable IMU"] === undefined && controllers["Enable EMU"] !== undefined) {
      controllers["Enable IMU"] = controllers["Enable EMU"];
    }
    // Store files and older saves omit Inputs. IMU stays off unless the preset says on.
    if (controllers["Enable IMU"] === undefined) controllers["Enable IMU"] = false;
    // Older files omit Accel Sensitivity. Restore the lab default so a leftover
    // slider cannot stick across looks.
    if (controllers["Accel Sensitivity"] === undefined) controllers["Accel Sensitivity"] = 1;
    try {
      if (this.db) console.log("Applying preset to inputsUi");
      return inputsUi.setData({ ...raw, controllers }) !== false;
    } catch (error) {
      console.error("Error applying preset to inputsUi:", error);
      return false;
    }
  }

  applyStoredGridTheme(preset) {
    const theme = preset?.gridUi?.colors?.gradientPreset;
    if (typeof theme !== "string" || !theme) return;
    this.uiComponents.gridUi?.applyStoredTheme?.(theme);
  }

  captureData() {
    const data = {};
    for (const key of Object.keys(this.uiComponents || {})) {
      const uiComponent = this.uiComponents[key];
      if (uiComponent && typeof uiComponent.getData === "function") {
        try {
          data[key] = uiComponent.getData();
        } catch (error) {
          console.error(`Error getting data from ${key}:`, error);
        }
      }
    }
    return data;
  }

  savePresetFromUI(presetName) {
    if (!this.uiComponents) {
      console.warn("No UI components registered");
      return false;
    }

    try {
      return this.savePreset(presetName, this.captureData());
    } catch (error) {
      console.error("Error saving master preset:", error);
      return false;
    }
  }
}