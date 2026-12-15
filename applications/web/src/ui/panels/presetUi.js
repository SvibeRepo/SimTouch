import { BaseUi } from "../baseUi.js";
import { PresetManager } from "../../presets/presetManager.js";
import { askPresetName } from "../../presets/presetNameDialog.js";
import { debugManager } from '../../util/debugManager.js';
import { presetFlags } from '../../presets/presetFlags.js';

export class PresetUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.presetManager = null;
    this.presetControls = {};
    this.autoPlayActive = false;
    this.autoPlayInterval = null;
    this.autoPlaySpeed = 3000;
    this._dragPlayIndex = null;
    this.gui.title("Presets");
  }

  initWithPresetManager(presetManager) {
    this.presetManager = presetManager;
    this.initPresetControls();
  }

  initPresetControls() {
    if (!this.presetManager) {
      console.warn("PresetManager not set, can't initialize preset controls");
      return;
    }

    // Work directly with the gui's DOM element instead of a folder
    const containerElement = this.gui.domElement.querySelector(".children");
    if (!containerElement) {
      console.warn("Could not find children container in GUI");
      return;
    }

    // Clear existing elements
    containerElement.innerHTML = "";

    if (this.presetManager.storeReachable === false) {
      const note = document.createElement("div");
      note.className = "preset-store-notice";
      note.textContent = "Preset store is unreachable.";
      containerElement.appendChild(note);
    }

    const actionsContainer = this._createActionButtons(containerElement);
    const row = this._createBoardAndPresetSelectors(containerElement);
    const navContainer = this._createNavigationControls(containerElement);
    const playList = this._createPlayListControls(containerElement);

    // Store references for later access
    this.presetControls = {
      selector: row.presetSelect,
      boardSelect: row.boardSelect,
      reloadButton: row.reloadButton,
      playAddButton: row.playAddButton,
      playButton: navContainer.playButton,
      saveButton: actionsContainer.saveButton,
      deleteButton: actionsContainer.deleteButton,
      exportButton: actionsContainer.exportButton,
      importButton: actionsContainer.importButton,
      prevButton: navContainer.prevButton,
      nextButton: navContainer.nextButton,
      speedContainer: navContainer.speedContainer,
      playList: playList.list,
    };

    this.presetManager.on("masterBoardChanged", () => {
      if (this.autoPlayActive) {
        const playButton = this.presetControls.playButton;
        if (playButton) this.toggleAutoPlay(playButton);
        else this.stopAutoPlay();
      }
      this.updateBoardDropdown(this.presetControls.boardSelect);
      this.updatePresetDropdown(this.presetControls.selector);
      this.updatePlayList();
    });

    this.presetManager.on("masterBoardFilesReloaded", () => {
      this.updatePresetDropdown(this.presetControls.selector);
      this.updatePlayList();
    });

    this.presetManager.on("masterPlayOrderChanged", () => {
      this.updatePlayList();
    });

    this.updatePlayList();
  }

  _createActionButtons(containerElement) {
    const actionsContainer = document.createElement("div");
    actionsContainer.classList.add("preset-buttons-container");

    const saveButton = this._createButton("Save", async () => {
      const currentPreset = this.presetManager.getSelectedPreset(PresetManager.TYPES.MASTER);
      const defaultValue = (currentPreset && currentPreset !== "Default") ? currentPreset : "";
      await this.presetManager.refreshMasterBoards();
      const result = await askPresetName("Enter preset name:", defaultValue, {
        boards: this.presetManager.getMasterBoards(),
        selectedBoard: this.presetManager.getMasterBoard(),
      });

      if (result) {
        const name = typeof result === "string" ? result : result.name;
        const board = typeof result === "object" ? result.board : null;
        // Capture before any folder switch. setMasterBoard(applySelected) would
        // otherwise load the target folder's selected/fallback preset (e.g. the
        // previous list item) and save that as `name`.
        const saved = this.presetManager.saveMasterPresetToBoard(name, board);
        if (board) {
          this.updateBoardDropdown(this.presetControls.boardSelect);
        }
        this.updatePresetDropdown(this.presetControls.selector);
        this.updatePlayList();
        if (!saved) {
          alert(presetFlags.useLocalStorage ? "Failed to save preset." : "Save refused. Working presets are off.");
        }
      }
    });

    const deleteButton = this._createButton("Delete", () => {
      const current = this.presetControls.selector.value;
      if (confirm(`Delete preset "${current}"?`)) {
        this.presetManager.deletePreset(PresetManager.TYPES.MASTER, current);
        this.updatePresetDropdown(this.presetControls.selector);
        this.updatePlayList();
      }
    });

    const exportButton = this._createButton("Export", () => {
      try {
        this.presetManager.downloadSelected(PresetManager.TYPES.MASTER);
      } catch (error) {
        console.error("Export failed:", error);
        alert("Export failed: " + error.message);
      }
    });

    const importButton = this._createButton("Import", () => {
      this.presetManager._pickImportFile(PresetManager.TYPES.MASTER, () => {
        this.updatePresetDropdown(this.presetControls.selector);
        this.updatePlayList();
      });
    });

    actionsContainer.appendChild(saveButton);
    actionsContainer.appendChild(deleteButton);
    actionsContainer.appendChild(exportButton);
    actionsContainer.appendChild(importButton);
    containerElement.appendChild(actionsContainer);

    return {
      saveButton,
      deleteButton,
      exportButton,
      importButton,
    };
  }

  _createBoardAndPresetSelectors(containerElement) {
    const row = document.createElement("div");
    row.className = "preset-select-row";

    const boardSelect = document.createElement("select");
    boardSelect.className = "preset-select preset-board-select";
    boardSelect.title = "Board";
    const boardWrap = document.createElement("div");
    boardWrap.className = "preset-select-wrap preset-board-wrap";
    boardWrap.appendChild(boardSelect);

    const presetSelect = document.createElement("select");
    presetSelect.className = "preset-select";
    const presetWrap = document.createElement("div");
    presetWrap.className = "preset-select-wrap";
    presetWrap.appendChild(presetSelect);

    const reloadButton = this._createButton("R", () => {
      this._reloadActiveBoard();
    });
    reloadButton.classList.add("preset-reload-button");
    reloadButton.title = "Re-read this board from the store (keeps local presets; clears star when file matches)";

    const playAddButton = this._createButton("+P", () => {
      const name = this.presetControls.selector?.value;
      if (!name) return;
      this.presetManager.addMasterPlayOrder(name);
      this.updatePlayList();
    });
    playAddButton.classList.add("preset-play-add-button");
    playAddButton.title = "Add selected preset to Play";

    row.appendChild(boardWrap);
    row.appendChild(presetWrap);
    row.appendChild(reloadButton);
    row.appendChild(playAddButton);
    containerElement.appendChild(row);

    this.updateBoardDropdown(boardSelect);
    this.updatePresetDropdown(presetSelect);

    // Store is read once at boot; re-list board folders when the dropdown is opened.
    boardSelect.addEventListener("pointerdown", () => {
      this._refreshBoardList(boardSelect, presetSelect);
    });
    boardSelect.addEventListener("focus", () => {
      this._refreshBoardList(boardSelect, presetSelect);
    });

    // Re-read active board files so stars match disk after an overwrite.
    presetSelect.addEventListener("pointerdown", () => {
      this._reloadActiveBoard({ quiet: true });
    });
    presetSelect.addEventListener("focus", () => {
      this._reloadActiveBoard({ quiet: true });
    });

    boardSelect.addEventListener("change", (e) => {
      const board = e.target.value;
      if (this.db) console.log(`Selected board: ${board}`);
      // setMasterBoard emits masterBoardChanged → stops Play and refreshes lists.
      if (!this.presetManager.setMasterBoard(board)) {
        this.updatePresetDropdown(presetSelect);
        this.updatePlayList();
      }
    });

    presetSelect.addEventListener("change", (e) => {
      const selected = e.target.value;
      if (this.db) console.log(`Selected preset: ${selected}`);
      this.presetManager.loadPreset(PresetManager.TYPES.MASTER, selected);
    });

    return { boardSelect, presetSelect, reloadButton, playAddButton };
  }

  updateBoardDropdown(selectElement) {
    if (!selectElement || !this.presetManager) return;
    const boards = this.presetManager.getMasterBoards();
    selectElement.innerHTML = "";
    for (const board of boards) {
      const option = document.createElement("option");
      option.value = board;
      option.textContent = board;
      selectElement.appendChild(option);
    }
    const current = this.presetManager.getMasterBoard();
    if (current && boards.includes(current)) {
      selectElement.value = current;
    }
  }

  async _refreshBoardList(boardSelect, presetSelect) {
    if (!this.presetManager || this._boardRefreshBusy) return;
    this._boardRefreshBusy = true;
    try {
      const result = await this.presetManager.refreshMasterBoards();
      if (result?.boardsChanged) {
        this.updateBoardDropdown(boardSelect || this.presetControls?.boardSelect);
      }
      if (result?.activeChanged) {
        this.updatePresetDropdown(presetSelect || this.presetControls?.selector);
        this.updatePlayList();
      }
    } finally {
      this._boardRefreshBusy = false;
    }
  }

  async _reloadActiveBoard(options = {}) {
    if (!this.presetManager || this._boardReloadBusy) return;
    this._boardReloadBusy = true;
    try {
      const result = await this.presetManager.reloadActiveMasterBoard();
      if (result?.ok) {
        this.updatePresetDropdown(this.presetControls?.selector);
        this.updatePlayList();
      } else if (!options.quiet) {
        alert("Could not re-read this board from the store.");
      }
    } finally {
      this._boardReloadBusy = false;
    }
  }

  _createNavigationControls(containerElement) {
    const navContainer = document.createElement("div");
    navContainer.classList.add("preset-buttons-container");

    const prevButton = this._createButton("← Prev", () => {
      this.navigatePreset(-1);
      this.updatePresetDropdown(this.presetControls.selector);
    });

    const playButton = this._createButton("▶ Play", () => {
      this.toggleAutoPlay(playButton);
    });

    const nextButton = this._createButton("Next →", () => {
      this.navigatePreset(1);
      this.updatePresetDropdown(this.presetControls.selector);
    });

    navContainer.appendChild(prevButton);
    navContainer.appendChild(playButton);
    navContainer.appendChild(nextButton);
    containerElement.appendChild(navContainer);

    const speedContainer = document.createElement("div");
    speedContainer.style.margin = "8px 0";
    speedContainer.style.display = "none";

    const speedLabel = document.createElement("div");
    speedLabel.textContent = `Speed: ${(this.autoPlaySpeed / 1000).toFixed(
      1
    )}s`;
    speedLabel.style.textAlign = "center";
    speedLabel.style.fontSize = "0.85em";
    speedLabel.style.marginBottom = "3px";

    const speedSlider = document.createElement("input");
    speedSlider.type = "range";
    speedSlider.min = "500";
    speedSlider.max = "10000";
    speedSlider.step = "500";
    speedSlider.value = this.autoPlaySpeed.toString();
    speedSlider.style.width = "100%";

    speedSlider.addEventListener("input", (e) => {
      const value = parseInt(e.target.value);
      this.autoPlaySpeed = value;
      speedLabel.textContent = `Speed: ${(value / 1000).toFixed(1)}s`;

      if (this.autoPlayActive) {
        this.stopAutoPlay();
        this.startAutoPlay();
      }
    });

    speedContainer.appendChild(speedLabel);
    speedContainer.appendChild(speedSlider);
    containerElement.appendChild(speedContainer);

    return {
      prevButton,
      playButton,
      nextButton,
      speedContainer,
    };
  }

  _createPlayListControls(containerElement) {
    const wrap = document.createElement("div");
    wrap.className = "preset-play-list-wrap";

    const list = document.createElement("div");
    list.className = "preset-play-list";
    wrap.appendChild(list);

    containerElement.appendChild(wrap);
    return { list };
  }

  updatePlayList() {
    const list = this.presetControls?.playList;
    if (!list || !this.presetManager) return;

    const names = this.presetManager.getMasterPlayOrder();
    list.innerHTML = "";

    names.forEach((name, index) => {
      const row = document.createElement("div");
      row.className = "preset-play-row";
      row.draggable = true;
      row.dataset.index = String(index);

      const label = document.createElement("span");
      label.className = "preset-play-row-label";
      label.textContent = name;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "preset-control-button preset-play-remove";
      remove.textContent = "×";
      remove.title = `Remove ${name} from Play`;
      remove.addEventListener("click", (e) => {
        e.stopPropagation();
        this.presetManager.removeMasterPlayOrder(name);
        this.updatePlayList();
      });

      row.appendChild(label);
      row.appendChild(remove);

      row.addEventListener("dragstart", (e) => {
        this._dragPlayIndex = index;
        row.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(index));
      });
      row.addEventListener("dragend", () => {
        this._dragPlayIndex = null;
        row.classList.remove("dragging");
        list.querySelectorAll(".preset-play-row").forEach((el) => {
          el.classList.remove("drag-over");
        });
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        row.classList.add("drag-over");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("drag-over");
      });
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        row.classList.remove("drag-over");
        const from = this._dragPlayIndex;
        const to = index;
        if (from == null || from === to) return;
        const next = this.presetManager.getMasterPlayOrder();
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        this.presetManager.setMasterPlayOrder(next);
        this.updatePlayList();
      });

      list.appendChild(row);
    });
  }

  _createButton(text, clickHandler) {
    const button = document.createElement("button");
    button.textContent = text;
    button.className = "preset-control-button";
    button.addEventListener("click", clickHandler);
    return button;
  }

  toggleAutoPlay(playButton) {
    const playable = this._playableNames();
    if (!this.autoPlayActive && playable.length < 2) {
      alert("Add at least two presets to the Play list.");
      return;
    }

    this.autoPlayActive = !this.autoPlayActive;

    if (this.autoPlayActive) {
      playButton.textContent = "⏹ Stop";
      if (this.presetControls.speedContainer) {
        this.presetControls.speedContainer.style.display = "block";
      }
      this.startAutoPlay();
    } else {
      playButton.textContent = "▶ Auto Play";
      if (this.presetControls.speedContainer) {
        this.presetControls.speedContainer.style.display = "none";
      }
      this.stopAutoPlay();
    }
  }

  startAutoPlay() {
    if (this.autoPlayInterval) {
      clearInterval(this.autoPlayInterval);
    }

    this.autoPlayInterval = setInterval(() => {
      this.navigatePlayList(1);
      this.updatePresetDropdown(this.presetControls.selector);
    }, this.autoPlaySpeed);
  }

  stopAutoPlay() {
    if (this.autoPlayInterval) {
      clearInterval(this.autoPlayInterval);
      this.autoPlayInterval = null;
    }
  }

  /** Names on the play list that still exist in the dropdown. */
  _playableNames() {
    if (!this.presetManager) return [];
    const options = new Set(
      this.presetManager.getPresetOptions(PresetManager.TYPES.MASTER) || []
    );
    return this.presetManager.getMasterPlayOrder().filter((name) => options.has(name));
  }

  navigatePlayList(direction) {
    if (!this.presetManager) return;

    const playable = this._playableNames();
    if (playable.length < 2) return;

    const currentPreset = this.presetManager.getSelectedPreset(
      PresetManager.TYPES.MASTER
    );
    let currentIndex = playable.indexOf(currentPreset);
    // Not on the list → next tick loads the first name (direction +1 from -1).
    if (currentIndex === -1) currentIndex = direction > 0 ? -1 : 0;

    const nextIndex =
      (currentIndex + direction + playable.length) % playable.length;

    this.presetManager.loadPreset(
      PresetManager.TYPES.MASTER,
      playable[nextIndex]
    );
  }

  navigatePreset(direction) {
    if (!this.presetManager) return;

    const options = this.presetManager.getPresetOptions(
      PresetManager.TYPES.MASTER
    );
    if (!options || options.length <= 1) return;

    const currentPreset = this.presetManager.getSelectedPreset(
      PresetManager.TYPES.MASTER
    );
    let currentIndex = options.indexOf(currentPreset);

    if (currentIndex === -1) currentIndex = 0;

    let nextIndex =
      (currentIndex + direction + options.length) % options.length;

    this.presetManager.loadPreset(
      PresetManager.TYPES.MASTER,
      options[nextIndex]
    );
  }

  updatePresetDropdown(selectElement) {
    if (!selectElement || !this.presetManager) return;

    const options = this.presetManager.getPresetOptions(
      PresetManager.TYPES.MASTER
    );

    selectElement.innerHTML = "";

    options.forEach((preset) => {
      const option = document.createElement("option");
      option.value = preset;
      option.textContent = this.presetManager.presetOptionLabel(
        PresetManager.TYPES.MASTER,
        preset
      );
      selectElement.appendChild(option);
    });

    const currentPreset = this.presetManager.getSelectedPreset(
      PresetManager.TYPES.MASTER
    );
    if (currentPreset) {
      selectElement.value = currentPreset;
    }
  }

  get db() {
    return debugManager.get('preset');
  }
}
