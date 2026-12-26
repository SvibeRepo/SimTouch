import { BaseUi } from "../baseUi.js";
import { eventBus } from '../../util/eventManager.js';

const G_MODE_OPTIONS = {
  None: "none",
  Buoyancy: "buoyancy",
  Weights: "weights",
};

export class GravityUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.controls = {};
    this.gui.title("Gravity");

    // Add class to identify gravity controllers
    this.gui.domElement.classList.add('gravity-controller');

    // Store reference to this instance on the DOM element
    this.gui.domElement.__controller = this;

    this._rSizeAction = { randomize: () => this.onRandomizeSize() };

    this.initGravityControls();
    this._onParams = ({ simParams }) => {
      this.syncGravityVisibility(simParams);
    };
    eventBus.on('simParamsUpdated', this._onParams);
    eventBus.on('uiControlChanged', this._onUiChanged = ({ paramPath }) => {
      if (
        paramPath === 'turbulence.affectScale' ||
        paramPath === 'turbulence.minScale' ||
        paramPath === 'turbulence.maxScale' ||
        paramPath === 'gravity.mode' ||
        paramPath === 'gravity.rSize' ||
        paramPath === 'gravity.cycleSpeed' ||
        paramPath === 'gravity.cycleSpread' ||
        paramPath === 'simulation.particleRadius'
      ) {
        this.syncGravityVisibility();
      }
    });
  }

  //#region Physics
  initGravityControls() {
    this.gravityXController = this.gui
      // Bind to simParams
      .add(this.main.simParams.gravity, "directionX", -2, 2, 0.1)
      .name("G-X")
      .onChange((value) => {
        // Emit event
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.directionX', value });
      });

    this.gravityYController = this.gui
      // Bind to simParams
      .add(this.main.simParams.gravity, "directionY", -2, 2, 0.1)
      .name("G-Y")
      .onChange((value) => {
        // Emit event
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.directionY', value });
      });

    if (this.main.simParams.gravity.mode === undefined) {
      this.main.simParams.gravity.mode = "none";
    }
    if (this.main.simParams.gravity.cycleSpeed === undefined) {
      this.main.simParams.gravity.cycleSpeed = 0.35;
    }
    if (this.main.simParams.gravity.cycleSpread === undefined) {
      this.main.simParams.gravity.cycleSpread = 1;
    }

    this.gravityModeController = this.gui
      .add(this.main.simParams.gravity, "mode", G_MODE_OPTIONS)
      .name("G-Mode")
      .onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.mode', value });
        if (this.main.ps?.gravity) this.main.ps.gravity.setMode(value);
        this.syncGravityVisibility();
      });

    this.rSizeController = this.gui
      .add(this._rSizeAction, "randomize")
      .name("R Size");

    // Same row: G-Mode + R Size. Grow G-Mode so the dropdown fills the row.
    this.gravityModeController.domElement.classList.add("left-input", "theme-select");
    this.rSizeController.domElement.classList.add("right-input");
    const modeRow = document.createElement("div");
    modeRow.className = "theme-row-container gravity-mode-row";
    const children = this.gui.domElement.querySelector(".children");
    if (children) {
      children.insertBefore(modeRow, this.gravityModeController.domElement);
      modeRow.appendChild(this.gravityModeController.domElement);
      modeRow.appendChild(this.rSizeController.domElement);
    }

    this.modeHint = document.createElement("div");
    this.modeHint.className = "gravity-mode-hint";
    this.modeHint.textContent = "Needs Size or R Size";
    if (children && modeRow.parentNode === children) {
      children.insertBefore(this.modeHint, modeRow.nextSibling);
    } else if (children) {
      children.appendChild(this.modeHint);
    }

    const turb = this.main.simParams.turbulence;
    this.minScaleController = this.gui
      .add(turb, "minScale", 0.001, 0.05, 0.001)
      .name("G-MinSize")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "turbulence.minScale", value });
      });
    this.maxScaleController = this.gui
      .add(turb, "maxScale", 0.001, 0.05, 0.001)
      .name("G-MaxSize")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "turbulence.maxScale", value });
      });

    this.cycleSpeedController = this.gui
      .add(this.main.simParams.gravity, "cycleSpeed", 0, 1, 0.01)
      .name("G-Cycle")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "gravity.cycleSpeed", value });
        if (this.main.ps) this.main.ps.cycleSpeed = value;
        this.syncModeHint();
      });

    this.cycleSpreadController = this.gui
      .add(this.main.simParams.gravity, "cycleSpread", 0, 1, 0.01)
      .name("G-Spread")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "gravity.cycleSpread", value });
        if (this.main.ps) this.main.ps.cycleSpread = value;
        this.syncModeHint();
      });

    this.syncGravityVisibility();
  }

  gravityModeOn(simParams = this.main.simParams) {
    const mode = simParams?.gravity?.mode;
    return mode === "buoyancy" || mode === "weights" || mode === 1 || mode === 2;
  }

  syncGravityVisibility(simParams = this.main.simParams) {
    this.syncRSizeEnabled(simParams);
    this.syncSizeRange(simParams);
    this.syncCycleVisible(simParams);
    this.syncModeHint(simParams);
  }

  syncRSizeEnabled(simParams = this.main.simParams) {
    const sizeOn = !!simParams?.turbulence?.affectScale;
    if (!this.rSizeController) return;
    if (sizeOn) this.rSizeController.disable();
    else this.rSizeController.enable();
  }

  syncSizeRange(simParams = this.main.simParams) {
    const sizeOn = !!simParams?.turbulence?.affectScale;
    const show = !sizeOn && this.gravityModeOn(simParams);
    this.minScaleController?.show(show);
    this.maxScaleController?.show(show);
    this.minScaleController?.updateDisplay?.();
    this.maxScaleController?.updateDisplay?.();
  }

  syncCycleVisible(simParams = this.main.simParams) {
    const on = this.gravityModeOn(simParams);
    this.cycleSpeedController?.show(on);
    this.cycleSpreadController?.show(on);
  }

  syncModeHint(simParams = this.main.simParams) {
    if (!this.modeHint) return;
    const mode = simParams?.gravity?.mode;
    const buoyancy = mode === "buoyancy" || mode === 1;
    const weights = mode === "weights" || mode === 2;
    const sizeOn = !!simParams?.turbulence?.affectScale;
    const spread = !!this.main.ps?.radiiDifferFromPSize?.();
    const cycleSpread = Number(simParams?.gravity?.cycleSpread ?? 0);
    const show = !sizeOn && (
      (weights && !spread) ||
      (buoyancy && cycleSpread <= 0 && !spread)
    );
    this.modeHint.style.display = show ? "" : "none";
  }

  onRandomizeSize() {
    const turb = this.main.simParams?.turbulence;
    if (turb?.affectScale) return;
    const ps = this.main.ps;
    if (!ps?.randomizeRadii) return;
    const minScale = turb?.minScale ?? 0.008;
    const maxScale = turb?.maxScale ?? 0.04;
    ps.randomizeRadii(minScale, maxScale);
    eventBus.emit("uiControlChanged", { paramPath: "gravity.rSize", value: 1 });
    this.syncModeHint();
  }

  getControlTargets() {
    const targets = {};

    targets["G-X"] = this.gravityXController;
    targets["G-Y"] = this.gravityYController;
    targets["G-Mode"] = this.gravityModeController;
    targets["G-Cycle"] = this.cycleSpeedController;
    targets["G-Spread"] = this.cycleSpreadController;

    return targets;
  }

  captureCycleState() {
    const ps = this.main.ps;
    const n = ps?.numParticles ?? 0;
    const radii = [];
    const sizePhase = [];
    for (let i = 0; i < n; i++) {
      radii.push(ps.particleRadii?.[i] ?? ps.particleRadius ?? 0.01);
      sizePhase.push(ps.sizePhase?.[i] ?? 0);
    }
    return {
      radii,
      sizePhase,
      cycleTime: ps?.cycleTime ?? 0,
    };
  }

  restoreCycleState(data) {
    const ps = this.main.ps;
    if (!ps || !data) return;
    const n = ps.numParticles ?? 0;
    const savedRadii = Array.isArray(data.radii) ? data.radii : null;
    const savedPhase = Array.isArray(data.sizePhase) ? data.sizePhase : null;
    if (savedRadii && ps.particleRadii) {
      const copy = Math.min(n, savedRadii.length, ps.particleRadii.length);
      for (let i = 0; i < copy; i++) {
        const r = Number(savedRadii[i]);
        ps.particleRadii[i] = Number.isFinite(r) ? r : ps.particleRadius;
      }
      for (let i = copy; i < n; i++) {
        ps.particleRadii[i] = ps.particleRadius;
      }
    }
    if (savedPhase && ps.sizePhase) {
      const copy = Math.min(n, savedPhase.length, ps.sizePhase.length);
      for (let i = 0; i < copy; i++) {
        const p = Number(savedPhase[i]);
        ps.sizePhase[i] = Number.isFinite(p) ? p : 0;
      }
    }
    if (data.cycleTime !== undefined) {
      const t = Number(data.cycleTime);
      ps.cycleTime = Number.isFinite(t) ? t : 0;
      const core = this.main.rustCore?.core;
      if (core?.set_cycle_time) core.set_cycle_time(ps.cycleTime);
    }
  }

  // Add to ParamUi class
  getData() {
    const controllers = {};
    const targets = this.getControlTargets();

    for (const [key, controller] of Object.entries(targets)) {
      if (controller && typeof controller.getValue === "function") {
        controllers[key] = controller.getValue();
      }
    }
    return { controllers, ...this.captureCycleState() };
  }

  setData(data) {
    if (!data || !data.controllers) {
      console.warn("Invalid Gravity preset data");
      return false;
    }

    try {
      const targets = this.getControlTargets();

      // Apply values from preset to controllers
      for (const [key, value] of Object.entries(data.controllers)) {
        if (targets[key] && typeof targets[key].setValue === "function") {
          targets[key].setValue(value);
        }
      }

      this.restoreCycleState(data);

      // Update UI display
      this.updateControllerDisplays();
      return true;
    } catch (error) {
      console.error("Error applying Gravity preset:", error);
      return false;
    }
  }

  updateControllerDisplays() {
    // Helper function to safely update a controller's display
    const safeUpdateDisplay = (controller) => {
      if (controller && typeof controller.updateDisplay === "function") {
        try {
          controller.updateDisplay();
        } catch (e) {
          console.warn("Error updating GRAVITY display:", e);
        }
      }
    };

    safeUpdateDisplay(this.gravityXController);
    safeUpdateDisplay(this.gravityYController);
    safeUpdateDisplay(this.gravityModeController);
    safeUpdateDisplay(this.cycleSpeedController);
    safeUpdateDisplay(this.cycleSpreadController);
    this.syncGravityVisibility();
  }

  // Clean up when UI is destroyed
  destroy() {
    if (this._onParams) eventBus.off?.('simParamsUpdated', this._onParams);
    if (this._onUiChanged) eventBus.off?.('uiControlChanged', this._onUiChanged);
    super.destroy && super.destroy();
  }
}
