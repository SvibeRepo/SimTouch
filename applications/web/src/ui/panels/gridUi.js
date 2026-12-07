import GUI from "lil-gui";
import { BaseUi } from "../baseUi.js";
import { eventBus } from '../../util/eventManager.js';
import { PresetManager } from "../../presets/presetManager.js";
import { debugManager } from '../../util/debugManager.js';

// Define available screen types
// const SCREEN_TYPES = {
//   "240x240 Rnd": { width: 240, height: 240, shape: "circular" },
//   "412x412 Rnd": { width: 412, height: 412, shape: "circular" },
//   "360x360 Rnd": { width: 360, height: 360, shape: "circular" },
//   "480x480 Rnd": { width: 480, height: 480, shape: "circular" },
//   "72x420 Rect": { width: 72, height: 420, shape: "rectangular" },
//   "170x320 Rect": { width: 170, height: 320, shape: "rectangular" },
//   "172x320 Rect": { width: 172, height: 320, shape: "rectangular" },
//   "240x280 Rect": { width: 240, height: 380, shape: "rectangular" },
//   "320x170 Rect": { width: 320, height: 170, shape: "rectangular" },
//   "368x448 Rect": { width: 368, height: 448, shape: "rectangular" },
//   "480x480 Rect": { width: 480, height: 480, shape: "rectangular" },
//   "800x480 Rect": { width: 800, height: 480, shape: "rectangular" },
//   "1024x600 Rect": { width: 1024, height: 600, shape: "rectangular" },
//   // Add more predefined types here as needed
// };

export class GridUi extends BaseUi {
  constructor(main, container) {
    super(main, container);

    this.presetManager = null;
    this.presetControls = null;

    try {
      this.gui.title("Grid");
      const appearance = new GUI({ container: this.gui.domElement.parentElement, title: "Appearance" });
      appearance.domElement.classList.add("gui-titleless");
      this.gui.domElement.parentElement.insertBefore(appearance.domElement, this.gui.domElement);
      this.appearanceGui = appearance;

      // Initialize internal UI state with deep copies
      this.uiGridParams = {
        screen: { ...main.gridParams.screen },
        gridSpecs: { ...main.gridParams.gridSpecs },
        shadow: { ...main.gridParams.shadow },
        flags: { ...main.gridParams.flags },
        renderSize: { ...main.gridParams.renderSize },
        colors: { ...main.gridParams.colors }
      };

      // this.viewScale = 1.0;
      this.initGridControls();

      this.gui.open(false);
    } catch (error) {
      console.error("Error initializing GridUi:", error);
    }
  }

  dispose() {
    this.appearanceGui?.destroy();
    super.dispose();
  }

  get db() {
    return debugManager.get('grid');
  }

  // Initialize grid configuration controls
  initGridControls() {
    const gridGenRenderer = this.main.gridGenRenderer;
    if (!gridGenRenderer) {
      console.error("NewGridUi: this.main.gridGenRenderer is not available. Cannot initialize controls.");
      return;
    }



    // this.screenScaleController = this.gui.add(this, "viewScale", 0.1, 1, 0.01).name("View Scale")
    //   .onChange((value) => { this.viewScale = value; });


    // Create main folders in a logical hierarchy
    const gridParamFolder = this.gui.addFolder("Grid Parameters");
    const statsFolder = this.gui.addFolder("Grid Statistics");
    const offsetFolder = this.gui.addFolder("Offsets");
    const displayFolder = this.gui.addFolder("Display Options");
    const shadowFolder = this.gui.addFolder("Shadow");
    displayFolder.open(false);
    offsetFolder.open(false);
    shadowFolder.open(false);



    const gradient = this.main.gridGenRenderer.gradient;

    // Theme + inv. on one row (same pattern as screen W×H)
    if (typeof this.uiGridParams.colors.gradientInvert !== "boolean") {
      this.uiGridParams.colors.gradientInvert = false;
    }
    const presetOptions = gradient.getPresetOptions();

    this.themeController = this.appearanceGui
      .add(this.uiGridParams.colors, "gradientPreset", presetOptions)
      .name("Theme")
      .onChange((presetName) => {
        eventBus.emit('gridChanged', { paramPath: 'colors.gradientPreset', value: presetName });
      });
    this.themeController.domElement.classList.add("left-input", "theme-select");

    this.invertController = this.appearanceGui
      .add(this.uiGridParams.colors, "gradientInvert")
      .name("inv.")
      .onChange((value) => {
        eventBus.emit('gridChanged', { paramPath: 'colors.gradientInvert', value: value === true });
      });
    this.invertController.domElement.classList.add("right-input", "theme-invert");

    const themeRow = document.createElement("div");
    themeRow.classList = "theme-row-container";
    const appearanceChildren = this.appearanceGui.domElement.querySelector(".children");
    appearanceChildren.insertBefore(themeRow, this.themeController.domElement);
    themeRow.appendChild(this.themeController.domElement);
    themeRow.appendChild(this.invertController.domElement);

    this.backgroundColorUi = {
      color: rgbToHex(this.uiGridParams.colors.gridBackgroundColor)
    };
    this.backgroundColorController = this.appearanceGui
      .addColor(this.backgroundColorUi, "color")
      .name("Background")
      .onChange((hex) => {
        const rgb = hexToRgb(hex);
        this.uiGridParams.colors.gridBackgroundColor = rgb;
        eventBus.emit('gridChanged', { paramPath: 'colors.gridBackgroundColor', value: rgb });
      });


    // --- SCREEN CONFIGURATION ---

    const screenRezContainer = document.createElement("div");
    screenRezContainer.classList = "screenRez-container";
    offsetFolder.domElement.appendChild(screenRezContainer);

    this.screenRezControllerWidth = offsetFolder.add(this.uiGridParams.screen, "width").name("Screen Specs")
      .onChange((value) => {
        if (this.uiGridParams.screen.shape === "circular") {
          this.uiGridParams.screen.height = value;
          this.screenRezControllerHeight?.updateDisplay();
          eventBus.emit('gridChanged', { paramPath: 'screen.height', value });
        }
        eventBus.emit('gridChanged', { paramPath: 'screen.width', value });
      });
    this.screenRezControllerWidth.domElement.classList.add("left-input");
    screenRezContainer.appendChild(this.screenRezControllerWidth.domElement);

    this.screenRezControllerHeight = offsetFolder.add(this.uiGridParams.screen, "height").name("X")
      .onChange((value) => {
        if (this.uiGridParams.screen.shape === "circular") {
          this.uiGridParams.screen.width = value;
          this.screenRezControllerWidth?.updateDisplay();
          eventBus.emit('gridChanged', { paramPath: 'screen.width', value });
        }
        eventBus.emit('gridChanged', { paramPath: 'screen.height', value });
      });
    this.screenRezControllerHeight.domElement.classList.add("right-input");
    screenRezContainer.appendChild(this.screenRezControllerHeight.domElement);

    this.screenShapeButton = document.createElement("button");
    this.screenShapeButton.classList = "screenShape-button";
    this.screenShapeButton.textContent = this.uiGridParams.screen.shape === "rectangular" ? "R" : "C";
    screenRezContainer.appendChild(this.screenShapeButton);

    this.screenShapeButton.addEventListener("click", () => {
      this.uiGridParams.screen.shape = this.uiGridParams.screen.shape === "rectangular" ? "circular" : "rectangular";
      if (this.enforceCircularSquare()) {
        eventBus.emit('gridChanged', { paramPath: 'screen.width', value: this.uiGridParams.screen.width });
        eventBus.emit('gridChanged', { paramPath: 'screen.height', value: this.uiGridParams.screen.height });
        this.screenRezControllerWidth?.updateDisplay();
        this.screenRezControllerHeight?.updateDisplay();
      }
      eventBus.emit('gridChanged', { paramPath: 'screen.shape', value: this.uiGridParams.screen.shape });
      this.screenShapeButton.textContent = this.uiGridParams.screen.shape === "rectangular" ? "R" : "C";
    });

    // Add the button container to the GUI children
    const guiChildren = this.gui.domElement.querySelector(".children");
    if (!guiChildren) {
      throw new Error("GUI children container not found");
    }

    guiChildren.insertBefore(screenRezContainer, guiChildren.firstChild);






    this.centerOffsetXController = offsetFolder.add(this.uiGridParams.gridSpecs, "centerOffsetX", -100, 100, 1).name("X Offset")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.centerOffsetX', value: this.uiGridParams.gridSpecs.centerOffsetX }); });

    this.centerOffsetYController = offsetFolder.add(this.uiGridParams.gridSpecs, "centerOffsetY", -100, 100, 1).name("Y Offset")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.centerOffsetY', value: this.uiGridParams.gridSpecs.centerOffsetY }); });

    // --- GRID PARAMETERS ---

    const gridSpecs = this.uiGridParams.gridSpecs;

    const cellCountContainer = document.createElement("div");
    cellCountContainer.classList = "slider-cellCount-container";

    this.targetCellCountCellsController = gridParamFolder.add(gridSpecs, "targetCellCount", 1, 2048, 1).name("TargetCells")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.targetCellCount', value: this.uiGridParams.gridSpecs.targetCellCount }); });
    this.targetCellCountCellsController.domElement.classList.add("slider-dual-input-slider");
    cellCountContainer.appendChild(this.targetCellCountCellsController.domElement);

    const totalCellsController = gridParamFolder.add(gridGenRenderer.grid, "cellCount").name("CellCount").listen();
    totalCellsController.domElement.classList.add("noClick-slider");
    cellCountContainer.appendChild(totalCellsController.domElement);

    const cellsContainer = gridParamFolder.domElement.querySelector(".children");
    cellsContainer.appendChild(cellCountContainer);

    this.gapController = gridParamFolder.add(gridSpecs, "gap", 0, 8, 1).name("Grid Gap")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.gap', value: this.uiGridParams.gridSpecs.gap }); });

    this.aspectRatioController = gridParamFolder.add(gridSpecs, "aspectRatio", 0.2, 5, 0.01).name("Cell Ratio")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.aspectRatio', value: this.uiGridParams.gridSpecs.aspectRatio }); });

    this.scaleController = gridParamFolder.add(gridSpecs, "scale", 0.5, 1, 0.001).name("Grid Scale")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.scale', value: this.uiGridParams.gridSpecs.scale }); });

    // Add allowCut parameter - Bind to gridSpecs.allowCut
    this.allowCutController = gridParamFolder.add(this.uiGridParams.gridSpecs, "allowCut", 0, 3, 1).name("Allow Cut")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'gridSpecs.allowCut', value: this.uiGridParams.gridSpecs.allowCut }); });

    this.shadowIntensityController = shadowFolder.add(this.uiGridParams.shadow, "shadowIntensity", 0, 1, 0.01).name("Intensity")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'shadow.shadowIntensity', value: this.uiGridParams.shadow.shadowIntensity }); });

    this.shadowThresholdController = shadowFolder.add(this.uiGridParams.shadow, "shadowThreshold", 0, 0.5, 0.01).name("Threshold")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'shadow.shadowThreshold', value: this.uiGridParams.shadow.shadowThreshold }); });

    this.blurAmountController = shadowFolder.add(this.uiGridParams.shadow, "blurAmount", 0, 1, 0.01).name("Blur")
      .onChange(() => { eventBus.emit('gridChanged', { paramPath: 'shadow.blurAmount', value: this.uiGridParams.shadow.blurAmount }); });

    // --- DISPLAY OPTIONS ---

    const buttonContainer = document.createElement("div");
    buttonContainer.className = "toggle-button-container";

    // Configuration for toggle buttons
    const toggleButtonsConfig = [
      { text: "Data Colors", flag: "showGridCells" },
      { text: "Centers", flag: "showCellCenters" },
      { text: "Indices", flag: "showIndices" },
      { text: "Boundary", flag: "showBoundary" },
    ];

    // Create buttons from config
    toggleButtonsConfig.forEach((config) => {
      const button = document.createElement("button");
      button.textContent = config.text;
      button.className = "toggle-button";
      button.dataset.flag = config.flag; // Store flag name on button

      // Set initial active state
      if (this.uiGridParams.flags[config.flag]) button.classList.add("active");

      // Add event listener
      button.addEventListener("click", (event) => {
        const clickedButton = event.currentTarget;
        const flagName = clickedButton.dataset.flag;

        // Update internal UI state first
        this.uiGridParams.flags[flagName] = !this.uiGridParams.flags[flagName];
        clickedButton.classList.toggle("active");

        // Notify change via event
        eventBus.emit('gridChanged', { paramPath: 'flags.' + flagName, value: this.uiGridParams.flags[flagName] });
      });
      buttonContainer.appendChild(button);
    });

    // Add button container to the folder
    const buttonContainerChildren = displayFolder.domElement.querySelector(".children");
    buttonContainerChildren.insertBefore(buttonContainer, buttonContainerChildren.firstChild);

    // --- STATISTICS ---

    const statsFlexContainer = document.createElement("div");
    statsFlexContainer.classList = "flex-container";

    const colsController = statsFolder.add(gridGenRenderer.grid, "cols").name("Columns").listen();
    const rowsController = statsFolder.add(gridGenRenderer.grid, "rows").name("Rows     ").listen();
    const cellWidthController = statsFolder.add(gridGenRenderer.grid, "calculatedCellWidth").name("Cell pxW").listen();
    const cellHeightController = statsFolder.add(gridGenRenderer.grid, "calculatedCellHeight").name("Cell pxH").listen();
    const statsControllers = [colsController, rowsController, cellWidthController, cellHeightController];

    // Step 5: Iterate, style, and append controller elements
    statsControllers.forEach((controller) => {
      const element = controller.domElement;
      element.style.flexBasis = "calc(50% - 5px)"; // 2 columns, accounting for 10px gap
      statsFlexContainer.appendChild(element); // Move element to flex container
    });

    // Step 6: Append the flex container to the folder's element
    // Lil-gui folders have a specific structure, append to the '.children' div
    const childrenContainer = statsFolder.domElement.querySelector(".children");
    childrenContainer.appendChild(statsFlexContainer);
  }

  initWithPresetManager(presetManager) {
    this.presetManager = presetManager;
    if (!this.presetManager) {
      console.error("GridUi: PresetManager instance is required for initialization.");
      return;
    }

    const gridContainer = this.gui.domElement.querySelector(".children");
    if (gridContainer) {
      this.presetControls = this.presetManager.createPresetControls(
        PresetManager.TYPES.GRID,
        gridContainer,
        { insertFirst: true }
      );
      if (!this.presetControls) {
        console.error("GridUi: Failed to create preset controls.");
      }
    } else {
      console.error("GridUi: Could not find the container element (.children) to insert preset controls.");
    }
  }

  getControlTargets() {
    const targets = {};
    targets["Theme"] = this.themeController;
    targets["inv."] = this.invertController;
    targets["Background"] = this.backgroundColorController;
    targets["Screen Width"] = this.screenRezControllerWidth;
    targets["Screen Height"] = this.screenRezControllerHeight;
    targets["Center X Offset"] = this.centerOffsetXController;
    targets["Center Y Offset"] = this.centerOffsetYController;
    targets["Target Cells"] = this.targetCellCountCellsController;
    targets["Grid Gap"] = this.gapController;
    targets["Cell Ratio"] = this.aspectRatioController;
    targets["Grid Scale"] = this.scaleController;
    targets["Allow Cut"] = this.allowCutController;
    targets["Shadow Intensity"] = this.shadowIntensityController;
    targets["Shadow Threshold"] = this.shadowThresholdController;
    targets["Blur Amount"] = this.blurAmountController;

    return targets;
  }

  getControllers() {
    const targets = {};

    // Screen configuration controls
    targets["Screen Specs"] = this.screenRezControllerWidth;
    targets["Center X Offset"] = this.centerOffsetXController;
    targets["Center Y Offset"] = this.centerOffsetYController;

    // Grid controllers
    targets["Target Cells"] = this.targetCellCountCellsController;
    targets["Grid Gap"] = this.gapController;
    targets["Cell Ratio"] = this.aspectRatioController;
    targets["Grid Scale"] = this.scaleController;
    targets["Allow Cut"] = this.allowCutController;

    return targets;
  }

  updateControllerDisplays() {
    // Helper function to safely update controllers
    const safeUpdateDisplay = (controller) => {
      if (controller && typeof controller.updateDisplay === "function") {
        try {
          controller.updateDisplay();
        } catch (e) {
          console.warn("Error updating controller display:", controller.property, e);
        }
      }
    };

    this.syncBackgroundSwatch();
    safeUpdateDisplay(this.themeController);
    safeUpdateDisplay(this.invertController);
    safeUpdateDisplay(this.backgroundColorController);
    safeUpdateDisplay(this.screenRezControllerWidth);
    safeUpdateDisplay(this.screenRezControllerHeight);
    safeUpdateDisplay(this.centerOffsetXController);
    safeUpdateDisplay(this.centerOffsetYController);

    safeUpdateDisplay(this.targetCellCountCellsController);
    safeUpdateDisplay(this.gapController);
    safeUpdateDisplay(this.aspectRatioController);
    safeUpdateDisplay(this.scaleController);
    safeUpdateDisplay(this.allowCutController);

    // Update stats (listening controllers update automatically, but manual call ensures sync)
    safeUpdateDisplay(this.colsController);
    safeUpdateDisplay(this.rowsController);
    safeUpdateDisplay(this.cellWidthController);
    safeUpdateDisplay(this.cellHeightController);
    safeUpdateDisplay(this.totalCellsController);

    safeUpdateDisplay(this.shadowIntensityController);
    safeUpdateDisplay(this.shadowThresholdController);
    safeUpdateDisplay(this.blurAmountController);

    // Update toggle button active states
    const buttons = this.gui.domElement.querySelectorAll('.toggle-button[data-flag]');
    buttons.forEach(button => {
      const flagName = button.dataset.flag;
      if (flagName && typeof this.uiGridParams.flags[flagName] === 'boolean') {
        button.classList.toggle('active', this.uiGridParams.flags[flagName]);
      }
    });

    // Update screen shape button text
    if (this.screenShapeButton) {
      this.screenShapeButton.textContent = this.uiGridParams.screen.shape === "rectangular" ? "R" : "C";
    }
  }


  /** Keep circular Screen Specs square. Returns true when height was changed. */
  enforceCircularSquare() {
    const screen = this.uiGridParams.screen;
    if (!screen || screen.shape !== "circular") return false;
    if (screen.height === screen.width) return false;
    screen.height = screen.width;
    return true;
  }

  updateUIState(newGridParams) {

    // Update properties of existing objects instead of replacing them
    if (newGridParams.screen) {
      Object.assign(this.uiGridParams.screen, newGridParams.screen);
      this.enforceCircularSquare();
    }
    if (newGridParams.gridSpecs) {
      Object.assign(this.uiGridParams.gridSpecs, newGridParams.gridSpecs);
    }
    if (newGridParams.shadow) {
      Object.assign(this.uiGridParams.shadow, newGridParams.shadow);
    }
    if (newGridParams.flags) {
      Object.assign(this.uiGridParams.flags, newGridParams.flags);
    }
    if (newGridParams.renderSize) {
      Object.assign(this.uiGridParams.renderSize, newGridParams.renderSize);
    }
      if (newGridParams.colors) {
      Object.assign(this.uiGridParams.colors, newGridParams.colors);
      if (Array.isArray(newGridParams.colors.gridBackgroundColor)) {
        this.uiGridParams.colors.gridBackgroundColor = newGridParams.colors.gridBackgroundColor.slice(0, 3);
      }
      this.syncBackgroundSwatch();
      this.backgroundColorController?.updateDisplay();
      this.themeController?.updateDisplay();
      this.invertController?.updateDisplay();
    }
    // --- END REFACTOR ---

    // Refresh lil-gui controller displays
    this.screenRezControllerWidth?.updateDisplay();
    this.screenRezControllerHeight?.updateDisplay();
    this.centerOffsetXController?.updateDisplay();
    this.centerOffsetYController?.updateDisplay();
    this.targetCellCountCellsController?.updateDisplay();
    this.gapController?.updateDisplay();
    this.aspectRatioController?.updateDisplay();
    this.scaleController?.updateDisplay();
    this.allowCutController?.updateDisplay();
    this.shadowIntensityController?.updateDisplay();
    this.shadowThresholdController?.updateDisplay();
    this.blurAmountController?.updateDisplay();

    // Update toggle button active states
    const buttons = this.gui.domElement.querySelectorAll('.toggle-button[data-flag]');
    buttons.forEach(button => {
      const flagName = button.dataset.flag;
      if (flagName && typeof this.uiGridParams.flags[flagName] === 'boolean') {
        button.classList.toggle('active', this.uiGridParams.flags[flagName]);
      }
    });

    // Update screen shape button text
    if (this.screenShapeButton) {
      this.screenShapeButton.textContent = this.uiGridParams.screen.shape === "rectangular" ? "R" : "C";
    }
  }

  getData() {
    const presetData = {
      screen: { ...this.uiGridParams.screen },
      gridSpecs: { ...this.uiGridParams.gridSpecs },
      shadow: { ...this.uiGridParams.shadow },
      flags: { ...this.uiGridParams.flags },
      colors: {
        gradientPreset: this.uiGridParams.colors.gradientPreset,
        gradientInvert: this.uiGridParams.colors.gradientInvert === true,
        gridBackgroundColor: [...(this.uiGridParams.colors.gridBackgroundColor || [0, 0, 0])]
      }
    };
    if (this.db) console.log("GridUi.getData() returning:", JSON.parse(JSON.stringify(presetData)));
    return presetData;
  }

  setData(presetData) {
    if (this.db) console.log("GridUi.setData() called with:", JSON.parse(JSON.stringify(presetData)));

    if (!presetData) {
      console.warn("GridUi.setData: Received null or undefined preset data. Cannot apply.");
      return false;
    }

    try {
      // Update internal UI state from preset data
      if (presetData.screen) {
        Object.assign(this.uiGridParams.screen, presetData.screen);
        this.enforceCircularSquare();
      }
      if (presetData.gridSpecs) {
        Object.assign(this.uiGridParams.gridSpecs, presetData.gridSpecs);
      }
      if (presetData.shadow) {
        Object.assign(this.uiGridParams.shadow, presetData.shadow);
      }
      if (presetData.flags) {
        Object.assign(this.uiGridParams.flags, presetData.flags);
      }
      if (presetData.colors) {
        const savedBackground = presetData.colors.gridBackgroundColor;
        this.uiGridParams.colors.gridBackgroundColor = Array.isArray(savedBackground) && savedBackground.length >= 3
          ? [savedBackground[0], savedBackground[1], savedBackground[2]]
          : [0, 0, 0];
        this.uiGridParams.colors.gradientInvert = presetData.colors.gradientInvert === true;
      } else {
        this.uiGridParams.colors.gradientInvert = false;
      }

      const savedTheme = presetData.colors?.gradientPreset;
      const themeApplied = typeof savedTheme === "string" && savedTheme
        ? this.applyStoredTheme(savedTheme, { emit: false })
        : false;

      // Refresh displays of all controllers/buttons
      this.updateControllerDisplays();

      // Emit events to notify main simulation of the changes.
      // A missing or unknown theme leaves the current palette in place.
      eventBus.emit('gridChanged', { paramPath: 'screen', value: this.uiGridParams.screen });
      eventBus.emit('gridChanged', { paramPath: 'gridSpecs', value: this.uiGridParams.gridSpecs });
      eventBus.emit('gridChanged', { paramPath: 'shadow', value: this.uiGridParams.shadow });
      eventBus.emit('gridChanged', { paramPath: 'flags', value: this.uiGridParams.flags });
      if (themeApplied) {
        eventBus.emit('gridChanged', { paramPath: 'colors.gradientPreset', value: this.uiGridParams.colors.gradientPreset });
      }
      eventBus.emit('gridChanged', { paramPath: 'colors.gradientInvert', value: this.uiGridParams.colors.gradientInvert === true });
      eventBus.emit('gridChanged', { paramPath: 'colors.gridBackgroundColor', value: this.uiGridParams.colors.gridBackgroundColor });

      return true;
    } catch (error) {
      console.error("Error applying grid preset:", error, "Data:", presetData);
      return false;
    }
  }

  syncBackgroundSwatch() {
    if (!this.backgroundColorUi) return;
    this.backgroundColorUi.color = rgbToHex(this.uiGridParams.colors.gridBackgroundColor);
  }

  /** Apply a stored theme id (c0–c10). Unknown or empty names leave the current theme. */
  applyStoredTheme(presetName, { emit = true } = {}) {
    const names = this.main?.gridGenRenderer?.gradient?.getPresetNames?.() || [];
    if (typeof presetName !== "string" || !names.includes(presetName)) return false;
    this.uiGridParams.colors.gradientPreset = presetName;
    this.themeController?.updateDisplay();
    if (emit) {
      eventBus.emit('gridChanged', { paramPath: 'colors.gradientPreset', value: presetName });
    }
    return true;
  }
}

function rgbToHex(rgb = [0, 0, 0]) {
  const channel = (value) => Math.max(0, Math.min(255, Math.round((value || 0) * 255)));
  const r = channel(rgb[0]);
  const g = channel(rgb[1]);
  const b = channel(rgb[2]);
  return `${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;
}

function hexToRgb(hex) {
  const raw = String(hex).trim().replace(/^#/, "");
  const expanded = raw.length === 3 ? raw.split("").map((channel) => channel + channel).join("") : raw;
  const packed = Number.parseInt(expanded, 16);
  if (!Number.isFinite(packed) || expanded.length !== 6) return [0, 0, 0];
  return [((packed >> 16) & 255) / 255, ((packed >> 8) & 255) / 255, (packed & 255) / 255];
}
