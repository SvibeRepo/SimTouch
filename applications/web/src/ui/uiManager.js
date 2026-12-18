import { TurbulenceUi } from "./panels/turbulenceUi.js";
import { VoronoiUi } from "./panels/voronoiUi.js";
import { OrganicUi } from "./panels/organicUi.js";
import { PulseModulationUi } from "./panels/pulseModulationUi.js";
import { ComUi } from "./panels/comUi.js";
import { InputModulationUi } from "./panels/inputModulationUi.js";
import { PresetUi } from "./panels/presetUi.js";
import { PlaylistUi } from "./panels/playlistUi.js";
import { PresetManager } from "../presets/presetManager.js";
import { InputsUi } from "./panels/inputsUi.js";
import { DebugUi } from "./panels/debugUi.js";
import { ParamUi } from "./panels/paramUi.js";
import { ParticleUi } from "./panels/particleUi.js";
import { GravityUi } from "./panels/gravityUi.js";
import { CollisionUi } from "./panels/collisionUi.js";
import { BoundaryUi } from "./panels/boundaryUi.js";
import { RandomizerUi } from "./panels/randomizerUi.js";
import { GridUi } from "./panels/gridUi.js";

import Stats from "../util/statsModule.js";
import { HeadroomMeter } from "../util/headroomMeter.js";
import { eventBus } from "../util/eventManager.js";
import { boardLink } from "../com/board/boardLink.js";

export class UiManager {
  constructor(main) {
    if (!main) {
      throw new Error("Main reference is required for UiManager");
    }

    this.main = main;

    this._buildDock();

    this.initializeUIComponents();

    this.stats = new Stats();
    this.headroom = new HeadroomMeter(this.stats.headPanel);
    this.initStats();
    this.allTargets = {};

    this.initializeModulatorManager();
    this.presetReady = this.initializePresetManager();

    eventBus.on('uiControlChanged', ({ paramPath, value }) => {
      if (paramPath === "rendering.cellMode" || paramPath === "rendering.gridMode") {
        this.organicUi.updateOrganicFolders(value);
      }
    });

    // Create and add the linked logo
    const logoLink = document.createElement('a');
    logoLink.href = 'https://github.com/MagicMods/SimTouch/tree/phase1';
    logoLink.target = '_blank'; // Open in new tab
    logoLink.rel = 'noopener noreferrer'; // Security best practice

    const logoImg = document.createElement('img');
    logoImg.id = 'app-logo'; // Keep the ID for styling
    // Use relative path from ui/ to image/
    logoImg.src = '../src/image/MagicMods-brush-extended_200W.png';
    logoImg.alt = 'MagicMods Logo - Link to GitHub'; // Update alt text

    logoLink.appendChild(logoImg); // Place the image inside the link
    document.body.appendChild(logoLink); // Append the link (containing the image)

    this._bindDockLayout();
  }

  initializeUIComponents() {
    //Left UI
    this.paramUi = new ParamUi(this.main, this.leftContainer);
    this.particleUi = new ParticleUi(this.main, this.leftContainer);
    this.collisionUi = new CollisionUi(this.main, this.leftContainer);
    this.gravityUi = new GravityUi(this.main, this.leftContainer);

    this.boundaryUi = new BoundaryUi(this.main, this.leftContainer);
    this.inputsUi = new InputsUi(this.main, this.leftContainer);
    this.comUi = new ComUi(this.main, this.leftContainer);
    this.debugUi = new DebugUi(this.main, this.leftContainer);

    // Center + side modulators (construction order preserved for preset startup)
    this.pulseModUi = new PulseModulationUi(this.main, this.pulseModContainer);
    this.inputModUi = new InputModulationUi(this.main, this.inputModContainer);
    this.presetUi = new PresetUi(this.main, this.presetContainer);
    this.playlistUi = new PlaylistUi(this.main, this.playlistContainer);

    this.turbulenceUi = new TurbulenceUi(this.main, this.rightContainer);
    this.voronoiUi = new VoronoiUi(this.main, this.rightContainer);
    this.organicUi = new OrganicUi(this.main, this.rightContainer);
    this.gridUi = new GridUi(this.main, this.rightContainer);

    this.randomizerUi = new RandomizerUi(this.main, this.randomizerContainer);
    boardLink.bind(this);
  }

  _buildDock() {
    const dock = document.createElement("div");
    dock.className = "ui-dock";

    const sideLeft = document.createElement("div");
    sideLeft.className = "ui-side-left";

    this.centerGroup = document.createElement("div");
    this.centerGroup.className = "ui-center-group";

    const sideRight = document.createElement("div");
    sideRight.className = "ui-side-right";

    this.leftContainer = this._makeContainer("left");
    this.pulseModContainer = this._makeContainer("pulse");
    this.randomizerContainer = this._makeContainer("randomizer");
    this.presetContainer = this._makeContainer("presets");
    this.playlistContainer = this._makeContainer("playlist");
    this.inputModContainer = this._makeContainer("input");
    this.rightContainer = this._makeContainer("right");

    this.pulseStack = document.createElement("div");
    this.pulseStack.className = "ui-pulse-stack";
    this.pulseStack.appendChild(this.pulseModContainer);

    this.inputStack = document.createElement("div");
    this.inputStack.className = "ui-input-stack";
    this.inputStack.appendChild(this.inputModContainer);

    sideLeft.appendChild(this.leftContainer);
    sideLeft.appendChild(this.pulseStack);

    this.centerGroup.appendChild(this.randomizerContainer);
    this.centerGroup.appendChild(this.presetContainer);
    this.centerGroup.appendChild(this.playlistContainer);

    sideRight.appendChild(this.inputStack);
    sideRight.appendChild(this.rightContainer);

    dock.appendChild(sideLeft);
    dock.appendChild(this.centerGroup);
    dock.appendChild(sideRight);
    document.body.appendChild(dock);

    this.dock = dock;
  }

  _makeContainer(name) {
    const container = document.createElement("div");
    container.className = `gui-container gui-container-${name}`;
    return container;
  }

  _bindDockLayout() {
    this._dockNarrow = null;
    this._onDockResize = () => this._applyDockLayout();
    window.addEventListener("resize", this._onDockResize);
    this._dockResizeObserver = new ResizeObserver(this._onDockResize);
    this._dockResizeObserver.observe(document.documentElement);
    this._applyDockLayout();
  }

  // Wide row is every panel side by side, plus the 8px gap between each pair.
  _wideRowWidth() {
    const panels = [
      this.leftContainer,
      this.pulseModContainer,
      this.randomizerContainer,
      this.presetContainer,
      this.playlistContainer,
      this.inputModContainer,
      this.rightContainer,
    ];
    const gap = 8;
    let total = gap * (panels.length - 1);
    for (const panel of panels) {
      total += panel.offsetWidth;
    }
    return total;
  }

  _applyDockLayout() {
    const needed = this._wideRowWidth();
    if (needed <= 0) return;

    const narrow = document.documentElement.clientWidth < needed;
    if (narrow === this._dockNarrow) return;

    if (narrow) {
      this.pulseStack.appendChild(this.randomizerContainer);
      this.inputStack.appendChild(this.playlistContainer);
    } else {
      this.centerGroup.insertBefore(this.randomizerContainer, this.presetContainer);
      this.centerGroup.appendChild(this.playlistContainer);
    }

    this._dockNarrow = narrow;
  }

  initStats() {
    const statsContainer = document.createElement("div");
    statsContainer.className = "stats-container";
    statsContainer.appendChild(this.stats.dom);
    document.body.appendChild(statsContainer);
  }

  initializeModulatorManager() {
    if (!this.main.modulatorManager) {
      throw new Error("ModulatorManager is required in main for UiManager");
    }

    // Pass ModulatorManager to UI components
    this.pulseModUi.setModulatorManager(this.main.modulatorManager);
    this.inputModUi.setModulatorManager(this.main.modulatorManager);
    this.randomizerUi.setModulatorManager(this.main.modulatorManager);

    // Register UI components with a meaningful name for each
    const uiComponents = {
      paramUi: this.paramUi,
      particleUi: this.particleUi,
      gravityUi: this.gravityUi,
      collisionUi: this.collisionUi,
      boundaryUi: this.boundaryUi,
      turbulenceUi: this.turbulenceUi,
      voronoiUi: this.voronoiUi,
      organicUi: this.organicUi,
      gridUi: this.gridUi,
      randomizerUi: this.randomizerUi,
      inputsUi: this.inputsUi,
    };

    // Register UI components to the modulator manager
    this.main.modulatorManager.registerUiComponents(uiComponents);
    this.randomizerUi.initParameterTargets();
  }

  async initializePresetManager() {
    // Create a collection of all UI components that can have presets
    const presetComponents = {
      paramUi: this.paramUi,
      particleUi: this.particleUi,
      gravityUi: this.gravityUi,
      collisionUi: this.collisionUi,
      boundaryUi: this.boundaryUi,
      pulseModUi: this.pulseModUi,
      inputModUi: this.inputModUi,
      turbulenceUi: this.turbulenceUi,
      voronoiUi: this.voronoiUi,
      organicUi: this.organicUi,
      randomizerUi: this.randomizerUi,
      gridUi: this.gridUi,
      // Master save/load includes Enable IMU. Apply treats a missing field as off.
      inputsUi: this.inputsUi,
    };

    // Create the preset manager with all components
    this.presetManager = new PresetManager(presetComponents);
    await this.presetManager.loadStore();

    // Initialize UI components with preset manager
    this.turbulenceUi.initWithPresetManager(this.presetManager);
    this.voronoiUi.initWithPresetManager(this.presetManager);
    this.organicUi.initWithPresetManager(this.presetManager);
    this.pulseModUi.initWithPresetManager(this.presetManager);
    this.inputModUi.initWithPresetManager(this.presetManager);
    this.presetUi.initWithPresetManager(this.presetManager);
    this.playlistUi.initWithPresetManager(this.presetManager);
    this.randomizerUi.initWithPresetManager(this.presetManager);
    this.gridUi.initWithPresetManager(this.presetManager);

    // Finalize MasterPresetHandler initialization after all handlers are set
    this.presetManager.handlers[PresetManager.TYPES.MASTER].finalizeInitialization();
    // Dropdowns already show selectedPreset; apply so UI (Noise/Spline folders,
    // controllers, modulators) matches those names instead of init defaults.
    this.presetManager.applySelectedPresetsAtStartup();
  }

  // Update method for UiManager
  update(deltaTime) {
    // Update UI components with time step
    this.inputModUi.update(deltaTime);
    this.stats.update();
  }

  dispose() {
    window.removeEventListener("resize", this._onDockResize);
    this._dockResizeObserver?.disconnect();

    // Dispose all UI components
    this.paramUi.dispose();
    this.particleUi.dispose();
    this.gravityUi.dispose();
    this.collisionUi.dispose();
    this.boundaryUi.dispose();
    this.inputsUi.dispose();
    this.debugUi.dispose();
    this.turbulenceUi.dispose();
    this.voronoiUi.dispose();
    this.organicUi.dispose();
    this.pulseModUi.dispose();
    this.inputModUi.dispose();
    this.comUi.dispose();
    this.presetUi.dispose();
    this.playlistUi.dispose();
    this.randomizerUi.dispose();
    this.gridUi.dispose();

    this.stats.dom.remove();
    this.stats = null;
    this.headroom = null;
  }
}
