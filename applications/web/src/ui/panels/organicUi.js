import { BaseUi } from "../baseUi.js";
import { Behaviors } from "../../simulation/particles/behaviors/organic.js";
import { PresetManager } from "../../presets/presetManager.js";
import { eventBus } from '../../util/eventManager.js';
import { debugManager } from '../../util/debugManager.js';
export class OrganicUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.gui.title("Organic Behavior");
    this.initOrganicControls();
    this.gui.open(false);
  }

  initWithPresetManager(presetManager) {
    this.presetManager = presetManager;

    const organicContainer = this.gui.domElement.querySelector(".children");
    if (organicContainer) {
      this.presetControls = this.presetManager.createPresetControls(
        PresetManager.TYPES.ORGANIC,
        organicContainer,
        { insertFirst: true }
      );

      // Add the button controls after the preset controls
      if (this.buttonContainer) {
        const presetElement =
          organicContainer.querySelector(".preset-controls");
        if (presetElement && presetElement.nextSibling) {
          organicContainer.insertBefore(
            this.buttonContainer,
            presetElement.nextSibling
          );
        } else {
          organicContainer.insertBefore(
            this.buttonContainer,
            organicContainer.firstChild.nextSibling
          );
        }
      }
    }

    // if (this.main && this.main.turbulenceField && this.presetManager) {
    //   this.presetManager.setTurbulenceField(this.main.turbulenceField);
    // }
  }

  initOrganicControls() {
    const organicParams = this.main.simParams.organic;

    this.behaviorTypeController = this.gui
      .add(organicParams, "behavior", Object.values(Behaviors))
      .name("Behavior")
      .onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'organic.behavior', value });
        this.updateOrganicFolders(value);
      });

    this.behaviorTypeController.domElement.classList.add("full-width");
    this.addGlobalForceControl();
    this.addBehaviorSpacer();

    this.initFluidControls();
    this.initSwarmControls();
    this.initAutomataControls();
    this.initChainControls();

    this.updateOrganicFolders(organicParams.behavior);
  }

  addBehaviorSpacer() {
    this.behaviorSpacer = document.createElement("div");
    this.behaviorSpacer.className = "organic-behavior-spacer";
    this.behaviorSpacer.style.cssText = "height:12px;width:100%";
    const children = this.gui.domElement.querySelector(".children");
    if (children && this.globalRadiusController?.domElement) {
      children.insertBefore(
        this.behaviorSpacer,
        this.globalRadiusController.domElement.nextSibling
      );
    }
  }

  addGlobalForceControl() {
    const organicParams = this.main.simParams.organic;

    this.globalForceController = this.gui.add(organicParams, "globalForce", 0, 5).name("O-Force")
      .onChange((value) => eventBus.emit('uiControlChanged', { paramPath: 'organic.globalForce', value }));

    this.globalRadiusController = this.gui.add(organicParams, "globalRadius", 5, 100).name("O-Radius")
      .onChange((value) => eventBus.emit('uiControlChanged', { paramPath: 'organic.globalRadius', value }));
  }

  initFluidControls() {
    const organicParams = this.main.simParams.organic;
    if (!organicParams || !organicParams.Fluid) return;
    const fluidParams = organicParams.Fluid;

    this.fluidSurfaceTensionController = this.gui.add(fluidParams, "surfaceTension", 0, 1).name("F-SurfaceT")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Fluid.surfaceTension', value }));
    this.fluidViscosityController = this.gui.add(fluidParams, "viscosity", 0, 1).name("F-Visco")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Fluid.viscosity', value }));
    this.fluidDampingController = this.gui.add(fluidParams, "damping", 0, 1).name("F-Damp")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Fluid.damping', value }));
  }

  initSwarmControls() {
    const organicParams = this.main.simParams.organic;
    if (!organicParams || !organicParams.Swarm) return;
    const swarmParams = organicParams.Swarm;

    this.swarmCohesionController = this.gui.add(swarmParams, "cohesion", 0, 2).name("S-Cohesion")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Swarm.cohesion', value }));
    this.swarmAlignmentController = this.gui.add(swarmParams, "alignment", 0, 2).name("S-Align")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Swarm.alignment', value }));
    this.swarmSeparationController = this.gui.add(swarmParams, "separation", 0, 2).name("S-Separation")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Swarm.separation', value }));
    this.swarmMaxSpeedController = this.gui.add(swarmParams, "maxSpeed", 0, 1).name("S-MaxSpeed")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Swarm.maxSpeed', value }));
  }

  initAutomataControls() {
    const organicParams = this.main.simParams.organic;
    if (!organicParams || !organicParams.Automata) return;
    const automataParams = organicParams.Automata;

    this.automataRepulsionController = this.gui.add(automataParams, "repulsion", 0, 2).name("A-Repulse")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Automata.repulsion', value }));
    this.automataAttractionController = this.gui.add(automataParams, "attraction", 0, 10).name("A-Attract")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Automata.attraction', value }));
    this.automataThresholdController = this.gui.add(automataParams, "threshold", 0, 1).name("A-Threshold")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Automata.threshold', value }));
  }

  initChainControls() {
    const organicParams = this.main.simParams.organic;
    if (!organicParams || !organicParams.Chain) return;
    const chainParams = organicParams.Chain;

    this.chainLinkDistController = this.gui.add(chainParams, "linkDistance", 0.01, 50, 0.1).name("Ch-LinkDist")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Chain.linkDistance', value }));
    this.chainLinkStrengthController = this.gui.add(chainParams, "linkStrength", 0, 10).name("Ch-LinkStr")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Chain.linkStrength', value }));
    this.chainAlignController = this.gui.add(chainParams, "alignment", 0, 10, 0.1).name("Ch-Align")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Chain.alignment', value }));
    this.chainBranchController = this.gui.add(chainParams, "branchProb", 0, 10, 1).name("Ch-Branch")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Chain.branchProb', value }));
    this.chainMaxLinksController = this.gui.add(chainParams, "maxLinks", 2, 100, 1).name("Ch-MaxLen")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'organic.Chain.maxLinks', value }));
  }

  updateOrganicFolders(mode) {
    const behaviorOn =
      mode === "Fluid" || mode === "Swarm" || mode === "Automata" || mode === "Chain";
    if (this.db) console.log(`Updating organic controls for mode: ${mode}`);

    this.globalForceController?.show(behaviorOn);
    this.globalRadiusController?.show(behaviorOn);
    if (this.behaviorSpacer) {
      this.behaviorSpacer.style.display = behaviorOn ? "" : "none";
    }

    const showGroup = (controllers, on) => {
      for (const controller of controllers) {
        controller?.show(on);
      }
    };

    showGroup(
      [
        this.fluidSurfaceTensionController,
        this.fluidViscosityController,
        this.fluidDampingController,
      ],
      mode === "Fluid"
    );
    showGroup(
      [
        this.swarmCohesionController,
        this.swarmAlignmentController,
        this.swarmSeparationController,
        this.swarmMaxSpeedController,
      ],
      mode === "Swarm"
    );
    showGroup(
      [
        this.automataRepulsionController,
        this.automataAttractionController,
        this.automataThresholdController,
      ],
      mode === "Automata"
    );
    showGroup(
      [
        this.chainLinkDistController,
        this.chainLinkStrengthController,
        this.chainAlignController,
        this.chainBranchController,
        this.chainMaxLinksController,
      ],
      mode === "Chain"
    );

    if (this.main.ps && this.main.ps.organicBehavior) {
      this.main.ps.organicBehavior.currentBehavior = mode;
    }
  }

  getControlTargets() {
    const targets = {};
    if (this.behaviorTypeController) targets["O-Behavior"] = this.behaviorTypeController;
    if (this.globalForceController) targets["O-Force"] = this.globalForceController;
    if (this.globalRadiusController) targets["O-Radius"] = this.globalRadiusController;

    if (this.fluidSurfaceTensionController) targets["F-SurfaceT"] = this.fluidSurfaceTensionController;
    if (this.fluidViscosityController) targets["F-Visco"] = this.fluidViscosityController;
    if (this.fluidDampingController) targets["F-Damp"] = this.fluidDampingController;

    if (this.swarmCohesionController) targets["S-Cohesion"] = this.swarmCohesionController;
    if (this.swarmAlignmentController) targets["S-Align"] = this.swarmAlignmentController;
    if (this.swarmSeparationController) targets["S-Separation"] = this.swarmSeparationController;
    if (this.swarmMaxSpeedController) targets["S-MaxSpeed"] = this.swarmMaxSpeedController;

    if (this.automataRepulsionController) targets["A-Repulse"] = this.automataRepulsionController;
    if (this.automataAttractionController) targets["A-Attract"] = this.automataAttractionController;
    if (this.automataThresholdController) targets["A-Threshold"] = this.automataThresholdController;

    if (this.chainLinkDistController) targets["Ch-LinkDist"] = this.chainLinkDistController;
    if (this.chainLinkStrengthController) targets["Ch-LinkStr"] = this.chainLinkStrengthController;
    if (this.chainAlignController) targets["Ch-Align"] = this.chainAlignController;
    if (this.chainBranchController) targets["Ch-Branch"] = this.chainBranchController;
    if (this.chainMaxLinksController) targets["Ch-MaxLinks"] = this.chainMaxLinksController;
    if (this.chainRepelController) targets["Ch-Repel"] = this.chainRepelController;

    return targets;
  }

  getData() {
    const controllers = {};
    const targets = this.getControlTargets();
    for (const [key, controller] of Object.entries(targets)) {
      if (controller && typeof controller.getValue === "function") {
        controllers[key] = controller.getValue();
      }
    }
    return { controllers };
  }

  setData(data) {
    if (!data || !data.controllers) {
      console.warn("Invalid Organics preset data");
      return false;
    }

    try {
      const targets = this.getControlTargets();
      for (const [key, value] of Object.entries(data.controllers)) {
        if (targets[key] && typeof targets[key].setValue === "function") {
          targets[key].setValue(value);
        }
      }
      this.updateControllerDisplays();
      this.updateOrganicFolders(
        this.behaviorTypeController?.getValue?.() ?? this.main.simParams.organic.behavior
      );
      return true;
    } catch (error) {
      console.error("Error applying Organics preset:", error);
      return false;
    }
  }

  updateControllerDisplays() {
    const safeUpdateDisplay = (controller) => {
      if (controller && typeof controller.updateDisplay === "function") {
        try {
          controller.updateDisplay();
        } catch (e) {
          console.warn("Error updating controller display:", e);
        }
      }
    };

    safeUpdateDisplay(this.behaviorTypeController);
    safeUpdateDisplay(this.globalForceController);
    safeUpdateDisplay(this.globalRadiusController);

    safeUpdateDisplay(this.fluidSurfaceTensionController);
    safeUpdateDisplay(this.fluidViscosityController);
    safeUpdateDisplay(this.fluidDampingController);

    safeUpdateDisplay(this.swarmCohesionController);
    safeUpdateDisplay(this.swarmAlignmentController);
    safeUpdateDisplay(this.swarmSeparationController);
    safeUpdateDisplay(this.swarmMaxSpeedController);

    safeUpdateDisplay(this.automataRepulsionController);
    safeUpdateDisplay(this.automataAttractionController);
    safeUpdateDisplay(this.automataThresholdController);

    safeUpdateDisplay(this.chainLinkDistController);
    safeUpdateDisplay(this.chainLinkStrengthController);
    safeUpdateDisplay(this.chainAlignController);
    safeUpdateDisplay(this.chainBranchController);
    safeUpdateDisplay(this.chainMaxLinksController);
    safeUpdateDisplay(this.chainRepelController);
  }

  get db() {
    return debugManager.get('organic');
  }
}
