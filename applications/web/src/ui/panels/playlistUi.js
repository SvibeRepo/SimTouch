import { BaseUi } from "../baseUi.js";
import { PresetManager } from "../../presets/presetManager.js";
import { debugManager } from "../../util/debugManager.js";

export class PlaylistUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.presetManager = null;
    this.autoPlayActive = false;
    this.autoPlayInterval = null;
    this.autoPlaySpeed = 10000;
    this._dragPlayIndex = null;
    this.playButton = null;
    this.speedContainer = null;
    this.playList = null;
    this.gui.title("Playlist");
  }

  dispose() {
    this.stopAutoPlay();
    super.dispose();
  }

  initWithPresetManager(presetManager) {
    this.presetManager = presetManager;
    this._buildControls();

    this.presetManager.on("masterBoardChanged", () => {
      if (this.autoPlayActive) {
        if (this.playButton) this.toggleAutoPlay(this.playButton);
        else this.stopAutoPlay();
      }
      this.updatePlayList();
    });

    this.presetManager.on("masterBoardFilesReloaded", () => {
      this.updatePlayList();
    });

    this.presetManager.on("masterPlayOrderChanged", () => {
      this.updatePlayList();
    });

    this.updatePlayList();
  }

  _buildControls() {
    const children = this.gui.domElement.querySelector(".children");
    if (!children) {
      console.warn("Could not find children container in Playlist GUI");
      return;
    }
    children.innerHTML = "";

    const playRow = document.createElement("div");
    playRow.classList.add("preset-buttons-container");
    const playButton = this._createButton("▶ Play", () => {
      this.toggleAutoPlay(playButton);
    });
    playRow.appendChild(playButton);
    children.appendChild(playRow);

    const speedContainer = document.createElement("div");
    speedContainer.className = "preset-play-speed";
    speedContainer.style.display = "none";

    const speedLabel = document.createElement("div");
    speedLabel.className = "preset-play-speed-label";
    speedLabel.textContent = `Speed: ${(this.autoPlaySpeed / 1000).toFixed(1)}s`;

    const speedSlider = document.createElement("input");
    speedSlider.type = "range";
    speedSlider.className = "preset-play-speed-slider";
    speedSlider.min = "1000";
    speedSlider.max = "30000";
    speedSlider.step = "1000";
    speedSlider.value = this.autoPlaySpeed.toString();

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
    children.appendChild(speedContainer);

    const listFolder = this.gui.addFolder("List");
    listFolder.close();
    const listChildren = listFolder.domElement.querySelector(".children");
    const list = document.createElement("div");
    list.className = "preset-play-list";
    listChildren.appendChild(list);

    this.playButton = playButton;
    this.speedContainer = speedContainer;
    this.playList = list;
    this.listFolder = listFolder;
  }

  updatePlayList() {
    const list = this.playList;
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
      remove.className = "preset-play-remove";
      remove.textContent = "×";
      remove.title = `Remove ${name} from Play`;
      remove.addEventListener("click", (e) => {
        e.stopPropagation();
        this.presetManager.removeMasterPlayOrder(name);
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
      if (this.speedContainer) this.speedContainer.style.display = "block";
      this.startAutoPlay();
    } else {
      playButton.textContent = "▶ Play";
      if (this.speedContainer) this.speedContainer.style.display = "none";
      this.stopAutoPlay();
    }
  }

  startAutoPlay() {
    if (this.autoPlayInterval) {
      clearInterval(this.autoPlayInterval);
    }

    this.autoPlayInterval = setInterval(() => {
      this.navigatePlayList(1);
    }, this.autoPlaySpeed);
  }

  stopAutoPlay() {
    if (this.autoPlayInterval) {
      clearInterval(this.autoPlayInterval);
      this.autoPlayInterval = null;
    }
  }

  /** Names on the play list that still exist in the master dropdown. */
  _playableNames() {
    if (!this.presetManager) return [];
    const options = new Set(
      this.presetManager.getPresetOptions(PresetManager.TYPES.MASTER) || []
    );
    return this.presetManager
      .getMasterPlayOrder()
      .filter((name) => options.has(name));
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

  get db() {
    return debugManager.get("preset");
  }
}
