import { BaseUi } from "../baseUi.js";
import { PresetManager } from "../../presets/presetManager.js";
import { NoisePreviewManager } from "../../util/noisePreviewManager.js";
import { eventBus } from '../../util/eventManager.js';
import { debugManager } from '../../util/debugManager.js';
import { presetFlags } from '../../presets/presetFlags.js';
import {
  flattenSvg,
  contourDocument,
  loadSplineContours,
  loadSplineList,
  splineThumbnailUrl,
} from '../../splines/spline_loader.js';
import { coerceSplineEntry } from '../../splines/spline_library.js';
import { thumbnailDataUrl } from '../../splines/spline_raster.js';

export class TurbulenceUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    // Validate required dependencies
    if (!main.turbulenceField) {
      throw new Error("TurbulenceField is required in main for TurbulenceUi");
    }

    this.presetManager = null;
    this.presetControls = null;
    this.gui.title("Turbulence");
    this.initTurbulenceControls();
    this.gui.open(true);

    // Track folder states
    this.isTurbulenceFolderOpen = true;
    this.isNoiseFolderOpen = true;
    this.isPreviewsFolderOpen = true;
    this.isSplineFolderOpen = false;
    this._folderSwitchGuard = false;
    this._splinePreviewRaf = null;
    this._splineDiskName = "";
    this._lastPatternStyle = String(main.simParams?.turbulence?.patternStyle || "checkerboard").toLowerCase();
    this._patternBeforeSpline = "";

    this.refreshEnabled = true;


    this._modeNoise = false;
    this._affectPosition = false;
    this._affectPopulate = false;
    this._scaleField = false;
    this._affectScale = false;

    // Set up folder state observers
    this.setupFolderStateObservers();
  }

  initWithPresetManager(presetManager) {
    if (!presetManager) {
      throw new Error("PresetManager is required for initWithPresetManager");
    }

    this.presetManager = presetManager;

    const turbulenceContainer = this.gui.domElement.querySelector(".children");
    if (!turbulenceContainer) {
      throw new Error("Turbulence container not found in GUI");
    }

    this.presetControls = this.presetManager.createPresetControls(
      PresetManager.TYPES.TURBULENCE,
      turbulenceContainer,
      { insertFirst: true }
    );

    // Add the button controls after the preset controls
    if (this.buttonContainer) {
      const presetElement = turbulenceContainer.querySelector(".preset-controls-container");
      if (presetElement && presetElement.nextSibling) {
        turbulenceContainer.insertBefore(
          this.buttonContainer,
          presetElement.nextSibling
        );
      } else if (presetElement) {
        presetElement.after(this.buttonContainer);
      } else {
        turbulenceContainer.insertBefore(
          this.buttonContainer,
          turbulenceContainer.firstChild?.nextSibling || null
        );
      }
    }

    // Set the turbulence field in the preset manager
    this.presetManager.setTurbulenceField(this.main.turbulenceField);
  }

  initTurbulenceControls() {
    // Use simParams instead of direct turbulence object reference
    const turbulenceParams = this.main.simParams.turbulence;
    // Keep direct reference for methods not yet moved to event system (e.g., resetParticleSizes, applyPatternSpecificOffset)
    const turbulenceField = this.main.turbulenceField;

    // Setup display properties for uninverted acceleration values
    // These need to remain on the turbulenceField object for lil-gui binding
    if (!turbulenceField._displayBiasAccelX) {
      Object.defineProperties(turbulenceField, {
        "_displayBiasAccelX": {
          get: function () { return -this._biasAccelX; },
          set: function (value) {
            this._biasAccelX = -value;
            // Emit event when display property is set
            eventBus.emit('uiControlChanged', { paramPath: 'turbulence._displayBiasAccelX', value });
          }
        },
        "_displayBiasAccelY": {
          get: function () { return this._biasAccelY; },
          set: function (value) {
            this._biasAccelY = value;
            // Emit event when display property is set
            eventBus.emit('uiControlChanged', { paramPath: 'turbulence._displayBiasAccelY', value });
          }
        }
      });
    }

    if (turbulenceParams.fieldSign === undefined) {
      turbulenceParams.fieldSign = 1;
    }
    if (turbulenceParams.decaySign === undefined) {
      turbulenceParams.decaySign = 0;
    }

    // Create button group container
    const buttonContainer = document.createElement("div");
    buttonContainer.className = "turbulence-toggle-buttons";

    // Store reference to the button container
    this.buttonContainer = buttonContainer;

    // Create position button - Emit event onClick
    const posButton = document.createElement("button");
    posButton.textContent = "Position";
    posButton.className = "toggle-button turb-feat-pos";
    if (turbulenceParams.affectPosition) posButton.classList.add("active");
    posButton.addEventListener("click", () => {
      const newValue = !turbulenceParams.affectPosition;
      // Update button state immediately for responsiveness
      posButton.classList.toggle("active", newValue);
      this.affectPosition = newValue;
      turbulenceParams.affectPosition = newValue;
      if (newValue && turbulenceParams.affectPopulate) {
        turbulenceParams.affectPopulate = false;
        this.affectPopulate = false;
        populateButton.classList.remove("active");
        eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPopulate', value: false });
      }
      // Emit event
      eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPosition', value: newValue });
      this.syncAffectVisibility();
    });

    const populateButton = document.createElement("button");
    populateButton.textContent = "Populate";
    populateButton.className = "toggle-button turb-feat-pos";
    if (turbulenceParams.affectPopulate) populateButton.classList.add("active");
    populateButton.addEventListener("click", () => {
      const newValue = !turbulenceParams.affectPopulate;
      populateButton.classList.toggle("active", newValue);
      this.affectPopulate = newValue;
      turbulenceParams.affectPopulate = newValue;
      if (newValue && turbulenceParams.affectPosition) {
        turbulenceParams.affectPosition = false;
        this.affectPosition = false;
        posButton.classList.remove("active");
        eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPosition', value: false });
      }
      eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPopulate', value: newValue });
      this.syncAffectVisibility();
    });

    // Create field button - Emit event onClick
    const fieldButton = document.createElement("button");
    fieldButton.textContent = "Field";
    fieldButton.className = "toggle-button turb-feat-field";
    if (turbulenceParams.scaleField) fieldButton.classList.add("active");
    fieldButton.addEventListener("click", () => {
      const newValue = !turbulenceParams.scaleField;
      fieldButton.classList.toggle("active", newValue);
      this.scaleField = newValue;
      turbulenceParams.scaleField = newValue;
      // Emit event
      eventBus.emit('uiControlChanged', { paramPath: 'turbulence.scaleField', value: newValue });
      this.syncAffectVisibility();
    });

    const swurlButton = document.createElement("button");
    swurlButton.textContent = "Swurl";
    swurlButton.className = "toggle-button turb-feat-swurl";
    if (turbulenceParams.affectSwurl) swurlButton.classList.add("active");
    swurlButton.addEventListener("click", () => {
      const newValue = !turbulenceParams.affectSwurl;
      swurlButton.classList.toggle("active", newValue);
      turbulenceParams.affectSwurl = newValue;
      eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectSwurl', value: newValue });
      this.syncAffectVisibility();
    });

    // Create scale button - Emit event onClick
    const scaleButton = document.createElement("button");
    scaleButton.textContent = "Size";
    scaleButton.className = "toggle-button turb-feat-size";
    if (turbulenceParams.affectScale) scaleButton.classList.add("active");
    scaleButton.addEventListener("click", () => {
      const newValue = !turbulenceParams.affectScale;
      scaleButton.classList.toggle("active", newValue);
      this.affectScale = newValue;
      turbulenceParams.affectScale = newValue;
      // Emit event
      eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectScale', value: newValue });

      // Keep reset particle sizes logic for now, triggered directly
      // if (!newValue) {
      //   turbulenceField.resetParticleSizes(this.main.ps);
      // }
      // Emit event to reset particle size to base value when AffectScale is turned off
      if (!newValue) {
        eventBus.emit('uiControlChanged', { paramPath: 'simulation.particleRadius', value: this.main.simParams.simulation.particleRadius });
      }

      this.syncAffectVisibility();
    });

    // Add buttons to container
    buttonContainer.appendChild(posButton);
    buttonContainer.appendChild(populateButton);
    buttonContainer.appendChild(fieldButton);
    buttonContainer.appendChild(swurlButton);
    buttonContainer.appendChild(scaleButton);

    // Add the button container to the GUI children
    const guiChildren = this.gui.domElement.querySelector(".children");
    if (!guiChildren) {
      throw new Error("GUI children container not found");
    }

    guiChildren.insertBefore(buttonContainer, guiChildren.firstChild);

    this.positionButton = posButton;
    this.populateButton = populateButton;
    this.fieldButton = fieldButton;
    this.swurlButton = swurlButton;
    this.scaleButton = scaleButton;

    // Bind lil-gui controls to simParams and emit events
    this.turbulencePositionController = this.gui.add(turbulenceParams, "pullFactor", -1, 1, 1).name("T-Pos B/W")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.pullFactor', value }));

    this.turbulencePosSensController = this.gui.add(turbulenceParams, "strength", 0, 10).name("T-Pos Sens")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.strength', value }));
    this.turbulencePosSensController.domElement.classList.add("controller-section-gap");

    if (turbulenceParams.fieldStrength === undefined) {
      turbulenceParams.fieldStrength = turbulenceParams.strength ?? 4;
    }
    this.turbulenceFieldSignController = this.gui.add(turbulenceParams, "fieldSign", -1, 1, 1).name("T-Field B/W")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.fieldSign', value }));

    this.turbulenceFieldSensController = this.gui.add(turbulenceParams, "fieldStrength", 0, 10).name("T-Field Sens")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.fieldStrength', value }));
    this.turbulenceFieldSensController.domElement.classList.add("controller-section-gap");

    if (turbulenceParams.affectSwurl === undefined) turbulenceParams.affectSwurl = false;
    if (turbulenceParams.swurl === undefined) turbulenceParams.swurl = 0;
    if (turbulenceParams.swurlSize === undefined) turbulenceParams.swurlSize = 0.2;
    if (turbulenceParams.swurlSign === undefined) turbulenceParams.swurlSign = 0;
    this.turbulenceSwurlSignController = this.gui.add(turbulenceParams, "swurlSign", -1, 1, 1).name("T-Swurl B/W")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.swurlSign', value }));
    this.turbulenceSwurlController = this.gui.add(turbulenceParams, "swurl", 0, 10, 0.01).name("T-Swurl")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.swurl', value }));
    this.turbulenceSwurlSizeController = this.gui.add(turbulenceParams, "swurlSize", 0.05, 1, 0.01).name("T-Swurl Size")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.swurlSize', value }));
    this.turbulenceSwurlSizeController.domElement.classList.add("controller-section-gap");

    this.turbulenceMinScaleController = this.gui.add(turbulenceParams, "minScale", 0.001, 0.05, 0.001).name("T-Size B")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.minScale', value }));
    this.turbulenceMaxScaleController = this.gui.add(turbulenceParams, "maxScale", 0.001, 0.05, 0.001).name("T-Size W")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.maxScale', value }));
    eventBus.on('uiControlChanged', ({ paramPath }) => {
      if (paramPath === 'turbulence.minScale') this.turbulenceMinScaleController?.updateDisplay?.();
      if (paramPath === 'turbulence.maxScale') this.turbulenceMaxScaleController?.updateDisplay?.();
    });
    this.turbulenceSizeSmoothController = this.gui.add(turbulenceParams, "sizeSmooth", 0, 1, 0.01).name("T-Size Smooth")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.sizeSmooth', value }));
    this.turbulenceSizeSmoothController.domElement.classList.add("controller-section-gap");

    const markFeature = (controller, featureClass) => {
      controller?.domElement?.classList.add(featureClass);
    };
    markFeature(this.turbulencePositionController, "turb-feat-pos");
    markFeature(this.turbulencePosSensController, "turb-feat-pos");
    markFeature(this.turbulenceFieldSignController, "turb-feat-field");
    markFeature(this.turbulenceFieldSensController, "turb-feat-field");
    markFeature(this.turbulenceSwurlSignController, "turb-feat-swurl");
    markFeature(this.turbulenceSwurlController, "turb-feat-swurl");
    markFeature(this.turbulenceSwurlSizeController, "turb-feat-swurl");
    markFeature(this.turbulenceMinScaleController, "turb-feat-size");
    markFeature(this.turbulenceMaxScaleController, "turb-feat-size");
    markFeature(this.turbulenceSizeSmoothController, "turb-feat-size");

    this.turbulenceDecaySignController = this.gui.add(turbulenceParams, "decaySign", -1, 1, 1).name("T-Decay B/W")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.decaySign', value }));

    this.turbulenceDecayRateController = this.gui.add(turbulenceParams, "decayRate", 0, 1).name("T-Decay")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.decayRate', value }));
    this.turbulenceDecayRateController.domElement.classList.add("controller-section-gap");

    this.turbulenceSpeedController = this.gui.add(turbulenceParams, "speed", 0, 3).name("T-Speed")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.speed', value }));

    this.syncAffectVisibility();

    // Add geometric pattern controls folder
    const noiseFolder = this.gui.addFolder("Noise");
    this.noiseFolder = noiseFolder;
    this.previewsFolder = noiseFolder;

    // Pinned height + scrolling thumbs (same shell as the Spline panel).
    const noisePanel = document.createElement('div');
    noisePanel.className = 'noise-panel';
    const previewContainer = document.createElement('div');
    previewContainer.className = 'pattern-preview-container noise-thumb-strip';
    noisePanel.appendChild(previewContainer);

    const previewsContent = noiseFolder.domElement.querySelector('.children');
    if (previewsContent) {
      previewsContent.appendChild(noisePanel);
    }
    this.noisePanel = noisePanel;

    const splineFolder = this.gui.addFolder("Spline");
    this.splineFolder = splineFolder;
    splineFolder.close();
    this._buildSplineFolder(splineFolder, turbulenceParams, turbulenceField);

    const patternControlsFolder = this.gui.addFolder("Pattern Control");
    this.patternControlsFolder = patternControlsFolder;
    patternControlsFolder.open(true);

    // Pattern styles for preview thumbnails
    const patternStyles = {
      "Checkerboard": "checkerboard",
      "Waves": "waves",
      "Spiral": "spiral",
      "Grid": "grid",
      "Circles": "circles",
      "Diamonds": "diamonds",
      "Ripples": "ripples",
      "Dots": "dots",
      "Water": "water",
      "Classic Drop": "classicdrop",
      "Cells": "cells",
      "Voronoi": "voronoi",
      "Fractal": "fractal",
      "Vortex": "vortex",
      "Bubbles": "bubbles",
      "Pores": "pores",
      "Stipple": "stipple",
      "Membrane": "membrane",
      "Maze": "maze",
      "Fingerprint": "fingerprint",
      "Urchin": "urchin",
      "Drips": "drips",
      "Grain": "grain",
      "Helix": "helix",
      "Dendrite": "dendrite",
      "Nodes": "nodes",
    };

    // Pattern style selector - bind to simParams
    this.turbulencePatternStyleController = patternControlsFolder.add(turbulenceParams, "patternStyle")
      .name("T-PatternStyle")
      .options({
        "Checkerboard": "checkerboard",
        "Waves": "waves",
        "Spiral": "spiral",
        "Grid": "grid",
        "Circles": "circles",
        "Diamonds": "diamonds",
        "Ripples": "ripples",
        "Dots": "dots",
        "Water": "water",
        "Classic Drop": "classicdrop",
        "Cells": "cells",
        "Voronoi": "voronoi",
        "Fractal": "fractal",
        "Vortex": "vortex",
        "Bubbles": "bubbles",
        "Spline": "spline",
        "Pores": "pores",
        "Stipple": "stipple",
        "Membrane": "membrane",
        "Maze": "maze",
        "Fingerprint": "fingerprint",
        "Urchin": "urchin",
        "Drips": "drips",
        "Grain": "grain",
        "Helix": "helix",
        "Dendrite": "dendrite",
        "Nodes": "nodes",
      })
      .onChange((value) => {
        if (this._settingPattern) return;
        // Field first so the offset table matches this style before 163/164 TX.
        turbulenceField.patternStyle = value;
        this._applyAndEmitPatternOffsets();
        eventBus.emit('uiControlChanged', { paramPath: 'turbulence.patternStyle', value });
        const style = String(value || "").toLowerCase();
        if (style === "spline" && this._lastPatternStyle && this._lastPatternStyle !== "spline") {
          this._patternBeforeSpline = this._lastPatternStyle;
        }
        this._lastPatternStyle = style;
        if (style === "spline") {
          // Preset setData must keep T-Scale / DomWarp; manual open resets them.
          if (this._applyingPreset) this._showSplineFolderForPreset();
          else this._openSplineClosePreviews();
        } else if (!this._applyingPreset) {
          this._openPreviewsCloseSpline();
        }
        this.syncSplinePatternVisibility(style);
        // Keep preview manager update
        if (this.previewManager) {
          this.previewManager.setSelectedPattern(value);
        }
      });
    this.turbulencePatternStyleController.domElement.classList.add("full-width");
    this.turbulencePatternStyleController.setValue("checkerboard");

    this.turbulenceScaleController = patternControlsFolder.add(turbulenceParams, "scale", 0.1, 10, 0.01).name("T-Scale")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.scale', value }));

    this.turbulencePatternFrequencyController = patternControlsFolder.add(turbulenceParams, "patternFrequency", 0, 10).name("T-Freq")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.patternFrequency', value }));

    // Phase controls live with frequency at the top of Pattern Control.
    this.turbulenceStaticPhaseController = patternControlsFolder.add(turbulenceParams, "phase", 0, 1, 0.01)
      .name("T-Phase")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.phase', value }));

    this.turbulencePhaseController = patternControlsFolder.add(turbulenceParams, "phaseSpeed", -1, 1, 0.1)
      .name("T-PhaseSp")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.phaseSpeed', value }));
    this.turbulencePhaseController.domElement.classList.add("controller-section-gap");

    // Bind rotation controls to simParams
    this.turbulenceRotationController = patternControlsFolder.add(turbulenceParams, "rotation", 0, Math.PI * 2).name("T-Rot")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.rotation', value }));

    this.turbulenceRotationSpeedController = patternControlsFolder.add(turbulenceParams, "rotationSpeed", 0, 1).name("T-RotSpd")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.rotationSpeed', value }));
    this.turbulenceRotationSpeedController.domElement.classList.add("controller-section-gap");

    // Restore XY bias controllers
    const biasFolder = this.gui.addFolder("Bias Controls");
    biasFolder.open(false); // Keep it open by default

    // Bind bias direction controls to simParams
    this.turbulenceDirectionBiasXController = biasFolder.add(turbulenceParams, "directionBiasX", -1, 1).name("T-DirX")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.directionBiasX', value }));

    this.turbulenceDirectionBiasYController = biasFolder.add(turbulenceParams, "directionBiasY", -1, 1).name("T-DirY")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.directionBiasY', value }));

    // Bind bias speed/acceleration using the display properties on turbulenceField
    this.turbulenceBiasSpeedXController = biasFolder.add(turbulenceField, "_displayBiasAccelX", -0.5, 0.5).name("T-BiasX Spd");
    this.turbulenceBiasSpeedYController = biasFolder.add(turbulenceField, "_displayBiasAccelY", -0.5, 0.5).name("T-BiasY Spd");

    // Bind bias strength to simParams
    this.turbulenceBiasStrengthController = biasFolder.add(turbulenceParams, "biasStrength", 0, 2).name("T-Bias Amt")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.biasStrength', value }));

    const previewSize = 76;

    // Create preview thumbnails
    Object.entries(patternStyles).forEach(([name, value]) => {
      const previewWrapper = document.createElement('div');
      // Add both classes
      previewWrapper.className = 'pattern-preview noise-preview-element';
      previewWrapper.setAttribute('data-pattern', value);  // Add data-pattern attribute

      const previewImg = document.createElement('img');

      // Add title first
      const title = document.createElement('div');
      title.textContent = name;
      // Add class instead of inline styles
      title.className = 'pattern-title';
      previewWrapper.appendChild(title);

      // Generate initial static preview (now handled by PreviewManager)
      previewWrapper.appendChild(previewImg);

      // Add click handler
      previewWrapper.addEventListener('click', () => {
        if (turbulenceField.patternStyle !== value) {
          // setValue → onChange applies offsets and emits style + 163/164.
          if (this.turbulencePatternStyleController) {
            this.turbulencePatternStyleController.setValue(value);
          }
          if (this.previewManager) {
            this.previewManager.setSelectedPattern(value);
          }
        } else {
          // Clicking on already selected pattern toggles preview refreshing
          if (this.previewManager) {
            const isDisabled = this.previewManager.toggleRefreshingDisabled();
            // Optionally show a temporary status message
            const statusText = isDisabled ?
              'Preview animation disabled' :
              'Preview animation enabled';

            // Create or update status message
            this.showStatusMessage(statusText, 1500);
          }
        }
      });

      previewContainer.appendChild(previewWrapper);
    });

    // Store preview container reference
    this.patternPreviewContainer = previewContainer;

    // Initialize the NoisePreviewManager
    this.previewManager = new NoisePreviewManager(
      this.main,
      previewSize,
      patternStyles,
    );

    // Check if previews folder is open
    const isPreviewsFolderOpen = noiseFolder.domElement.classList.contains('closed') === false;

    // Initialize with container and folder state - forcing animation to start
    this.previewManager.initialize(previewContainer, isPreviewsFolderOpen);

    // Set the selected pattern immediately and force animation
    this.previewManager.setSelectedPattern(turbulenceField.patternStyle, true);

    // Force animation to start for the initial selected pattern
    // Make sure to stagger these calls to avoid race conditions
    // setTimeout(() => {
    if (this.previewManager) {
      // Force refresh the selected pattern
      this.previewManager.refreshSelectedPreview();

      // Make sure visibility is correctly detected
      this.previewManager.checkParentFolderVisibility();
      this.previewManager.ensureRefreshLoopStarted();
    }
    // }, 100);

    // Do another check slightly later in case anything was still initializing
    // setTimeout(() => {
    if (this.previewManager && this.previewManager.selectedPattern) {
      // Force it to refresh one more time
      this.previewManager.refreshSelectedPreview();

      // Force the animation loop to start if needed
      if (!this.previewManager.animationFrameId && this.previewManager.isVisible) {
        this.previewManager.startRefreshLoop();
      }
    }
    // }, 300);

    // Set performance profile based on estimated device capability
    // This is a simple heuristic and could be improved
    const estimateDevicePerformance = () => {
      // Check if we're on a mobile device (generally lower performance)
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      // Use hardware concurrency as a rough estimate of CPU power
      const cpuCores = navigator.hardwareConcurrency || 4;

      if (isMobile && cpuCores <= 4) {
        return 'low';
      } else if (isMobile || cpuCores <= 6) {
        return 'medium';
      } else if (cpuCores >= 12) {
        return 'ultra';
      } else {
        return 'high';
      }
    };

    // Apply the performance profile
    this.previewManager.setPerformanceProfile(estimateDevicePerformance());

    // Create button group container for time influence controls
    const timeInfluenceContainer = document.createElement("div");
    timeInfluenceContainer.className = "time-influence-toggle-buttons";

    // Domain warp control
    this.turbulenceDomainWarpController = patternControlsFolder.add(turbulenceParams, "domainWarp", 0, 1)
      .name("T-DomWarp")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.domainWarp', value }));

    // Add domain warp speed control
    this.turbulenceDomainWarpSpeedController = patternControlsFolder.add(turbulenceParams, "domainWarpSpeed", 0, 2, 0.1)
      .name("T-DomWarpSp")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.domainWarpSpeed', value }));
    this.turbulenceDomainWarpSpeedController.domElement.classList.add("controller-section-gap");

    // Add symmetry amount control
    this.turbulenceSymmetryController = patternControlsFolder.add(turbulenceParams, "symmetryAmount", 0, 1, 0.01)
      .name("T-Symmetry")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.symmetryAmount', value }));

    // Add blur control. Contrast and quantize run only inside the blur sample.
    this.turbulenceBlurController = patternControlsFolder.add(turbulenceParams, "blurAmount", 0, 2, 0.01)
      .name("T-Blur")
      .onChange((value) => {
        this.syncContrastQuantizeVisibility(value);
        eventBus.emit('uiControlChanged', { paramPath: 'turbulence.blurAmount', value });
      });

    this.turbulenceContrastController = patternControlsFolder.add(turbulenceParams, "contrast", 0, 1).name("T-Contrast")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.contrast', value }));

    this.turbulenceSeparationController = patternControlsFolder.add(turbulenceParams, "separation", 0, 1).name("T-Quantize")
      .onChange(value => eventBus.emit('uiControlChanged', { paramPath: 'turbulence.separation', value }));

    const patternOffsetFolder = patternControlsFolder.addFolder("Pattern Offset");
    this.patternOffsetFolder = patternOffsetFolder;
    // Offsets live on the field (not simParams). Emit so boardLink can send 163/164.
    this.turbulenceOffsetXController = patternOffsetFolder.add(turbulenceField, "patternOffsetX", -2, 2, 0.01).name("T-OffsetX")
      .onChange((value) => eventBus.emit("uiControlChanged", { paramPath: "turbulence.patternOffsetX", value }));
    this.turbulenceOffsetYController = patternOffsetFolder.add(turbulenceField, "patternOffsetY", -2, 2, 0.01).name("T-OffsetY")
      .onChange((value) => eventBus.emit("uiControlChanged", { paramPath: "turbulence.patternOffsetY", value }));
    patternOffsetFolder.close();

    this.syncContrastQuantizeVisibility(turbulenceParams.blurAmount);

    // Handle folder open/close events
    noiseFolder.domElement.addEventListener('click', (e) => {
      if (e.target.closest('.title')) {
        // Use setTimeout to let the DOM update before checking state
        setTimeout(() => {
          if (this._folderSwitchGuard) return;
          const isOpen = !noiseFolder.domElement.classList.contains('closed');
          if (this.previewManager) {
            this.previewManager.setFolderOpen(isOpen);
          }
          if (isOpen) this._openPreviewsCloseSpline(true);
          else this._stopSplinePreview();
        }, 0);
      }
    });

    splineFolder.domElement.addEventListener('click', (e) => {
      if (e.target.closest('.title')) {
        setTimeout(() => {
          if (this._folderSwitchGuard) return;
          const isOpen = !splineFolder.domElement.classList.contains('closed');
          if (isOpen) this._openSplineClosePreviews(true);
          else this._stopSplinePreview();
        }, 0);
      }
    });

    // Also observe folder state in case it's changed by other means
    // (like programmatically or by closing parent folders)
    const folderObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === 'class') {
          if (this._folderSwitchGuard) break;
          const isOpen = !noiseFolder.domElement.classList.contains('closed');
          if (this.previewManager) {
            this.previewManager.setFolderOpen(isOpen);
          }
          break;
        }
      }
    });

    folderObserver.observe(noiseFolder.domElement, { attributes: true });

    // Store observer for cleanup
    this.previewFolderObserver = folderObserver;

    // Monitor parent folder (Noise folder) visibility
    if (noiseFolder) {
      noiseFolder.domElement.addEventListener('click', (e) => {
        if (e.target.closest('.title')) {
          // Use setTimeout to let the DOM update before checking state
          setTimeout(() => {
            if (this.previewManager) {
              // Run the full check to detect all parent folders
              this.previewManager.checkParentFolderVisibility();
            }
          }, 0);
        }
      });

      // Observe the parent folder class changes
      const noiseFolderObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.attributeName === 'class') {
            if (this.previewManager) {
              // Run the full check to detect all parent folders
              this.previewManager.checkParentFolderVisibility();
            }
            break;
          }
        }
      });

      noiseFolderObserver.observe(noiseFolder.domElement, { attributes: true });
      this.noiseFolderObserver = noiseFolderObserver;
    }

    // Monitor pattern controls folder visibility
    if (patternControlsFolder) {
      patternControlsFolder.domElement.addEventListener('click', (e) => {
        if (e.target.closest('.title')) {
          setTimeout(() => {
            if (this.previewManager) {
              this.previewManager.checkParentFolderVisibility();
            }
          }, 0);
        }
      });
    }

    // Observe any GUI state changes (expanding/collapsing any folders)
    if (this.gui && this.gui.domElement) {
      const guiStateObserver = new MutationObserver((mutations) => {
        // Check if any relevant folders have changed
        const shouldCheck = mutations.some(mutation => {
          return mutation.target &&
            mutation.target.classList &&
            mutation.target.classList.contains('folder') &&
            mutation.attributeName === 'class';
        });

        if (shouldCheck && this.previewManager) {
          this.previewManager.checkParentFolderVisibility();
        }
      });

      guiStateObserver.observe(this.gui.domElement, {
        attributes: true,
        attributeFilter: ['class'],
        subtree: true
      });

      this.guiStateObserver = guiStateObserver;
    }

    this._bindPreviewRefreshOnRelease();
  }

  _bindPreviewRefreshOnRelease() {
    const bindFolder = (folder) => {
      for (const controller of folder.controllers) {
        controller.onFinishChange(() => {
          this.previewManager?.refreshInactivePreviews();
        });
      }
      for (const child of folder.folders) bindFolder(child);
    };
    bindFolder(this.gui);
  }

  getControlTargets() {
    const targets = {};
    const turbulence = this.main.turbulenceField;
    // Use simParams as the source of truth for button states
    const turbulenceParams = this.main.simParams.turbulence;

    // Add toggle button wrappers that mimic controller interface
    if (turbulence && turbulenceParams) {
      // Position toggle wrapper
      targets["T-AfPosition"] = {
        getValue: () => turbulenceParams.affectPosition, // Read from simParams
        setValue: (value) => {
          this.positionButton.classList.toggle("active", value);
          turbulenceParams.affectPosition = value;
          if (value && turbulenceParams.affectPopulate) {
            turbulenceParams.affectPopulate = false;
            this.populateButton.classList.remove("active");
            eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPopulate', value: false });
          }
          eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPosition', value: value });
          this.syncAffectVisibility();
    this.syncSplinePatternVisibility(String(turbulenceParams.patternStyle || "").toLowerCase());
        }
      };

      targets["T-AfPopulate"] = {
        getValue: () => turbulenceParams.affectPopulate,
        setValue: (value) => {
          this.populateButton.classList.toggle("active", value);
          turbulenceParams.affectPopulate = value;
          if (value && turbulenceParams.affectPosition) {
            turbulenceParams.affectPosition = false;
            this.positionButton.classList.remove("active");
            eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPosition', value: false });
          }
          eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectPopulate', value: value });
          this.syncAffectVisibility();
        }
      };

      targets["T-AfScaleF"] = {
        getValue: () => turbulenceParams.scaleField, // Read from simParams
        setValue: (value) => {
          this.fieldButton.classList.toggle("active", value);
          turbulenceParams.scaleField = value;
          eventBus.emit('uiControlChanged', { paramPath: 'turbulence.scaleField', value: value });
          this.syncAffectVisibility();
        }
      };

      targets["T-AfSwurl"] = {
        getValue: () => turbulenceParams.affectSwurl,
        setValue: (value) => {
          this.swurlButton.classList.toggle("active", value);
          turbulenceParams.affectSwurl = value;
          eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectSwurl', value: value });
          this.syncAffectVisibility();
        }
      };

      // Scale toggle wrapper
      targets["T-AfScale"] = {
        getValue: () => turbulenceParams.affectScale, // Read from simParams
        setValue: (value) => {
          this.scaleButton.classList.toggle("active", value);
          turbulenceParams.affectScale = value;
          eventBus.emit('uiControlChanged', { paramPath: 'turbulence.affectScale', value: value });
          this.syncAffectVisibility();
        }
      };
    }

    if (this.turbulencePositionController) targets["T-Pos B/W"] = this.turbulencePositionController;
    if (this.turbulencePosSensController) targets["T-Pos Sens"] = this.turbulencePosSensController;
    if (this.turbulenceFieldSignController) targets["T-Field B/W"] = this.turbulenceFieldSignController;
    if (this.turbulenceFieldSensController) targets["T-Field Sens"] = this.turbulenceFieldSensController;
    if (this.turbulenceSwurlSignController) targets["T-Swurl B/W"] = this.turbulenceSwurlSignController;
    if (this.turbulenceSwurlController) targets["T-Swurl"] = this.turbulenceSwurlController;
    if (this.turbulenceSwurlSizeController) targets["T-Swurl Size"] = this.turbulenceSwurlSizeController;
    if (this.turbulenceScaleController) targets["T-Scale"] = this.turbulenceScaleController;
    if (this.turbulenceSpeedController) targets["T-Speed"] = this.turbulenceSpeedController;
    if (this.turbulenceMinScaleController) targets["T-Size B"] = this.turbulenceMinScaleController;
    if (this.turbulenceMaxScaleController) targets["T-Size W"] = this.turbulenceMaxScaleController;
    if (this.turbulenceSizeSmoothController) targets["T-Size Smooth"] = this.turbulenceSizeSmoothController;

    if (this.turbulenceRotationController) targets["T-Rot"] = this.turbulenceRotationController;
    if (this.turbulenceRotationSpeedController) targets["T-RotSpd"] = this.turbulenceRotationSpeedController;
    if (this.turbulenceDecaySignController) targets["T-Decay B/W"] = this.turbulenceDecaySignController;
    if (this.turbulenceDecayRateController) targets["T-Decay"] = this.turbulenceDecayRateController;

    if (this.turbulenceDirectionBiasXController) targets["T-DirX"] = this.turbulenceDirectionBiasXController;
    if (this.turbulenceDirectionBiasYController) targets["T-DirY"] = this.turbulenceDirectionBiasYController;
    if (this.turbulenceDomainWarpController) targets["T-DomWarp"] = this.turbulenceDomainWarpController;
    if (this.turbulenceDomainWarpSpeedController) targets["T-DomWarpSp"] = this.turbulenceDomainWarpSpeedController;
    if (this.turbulencePatternStyleController) targets["T-PatternStyle"] = this.turbulencePatternStyleController;
    if (this.splineModeController) targets["T-SplineLook"] = this.splineModeController;
    if (this.turbulencePatternFrequencyController) targets["T-Freq"] = this.turbulencePatternFrequencyController;
    if (this.turbulencePhaseController) targets["T-PhaseSp"] = this.turbulencePhaseController;
    if (this.turbulenceStaticPhaseController) targets["T-Phase"] = this.turbulenceStaticPhaseController;
    if (this.turbulenceSymmetryController) targets["T-Symmetry"] = this.turbulenceSymmetryController;
    if (this.turbulenceBlurController) targets["T-Blur"] = this.turbulenceBlurController;

    if (this.turbulenceOffsetXController) targets["T-OffsetX"] = this.turbulenceOffsetXController;
    if (this.turbulenceOffsetYController) targets["T-OffsetY"] = this.turbulenceOffsetYController;

    if (this.turbulenceBiasSpeedXController) targets["T-BiasX Spd"] = this.turbulenceBiasSpeedXController;
    if (this.turbulenceBiasSpeedYController) targets["T-BiasY Spd"] = this.turbulenceBiasSpeedYController;
    if (this.turbulenceBiasStrengthController) targets["T-Bias Amt"] = this.turbulenceBiasStrengthController;
    if (this.turbulenceContrastController) targets["T-Contrast"] = this.turbulenceContrastController;
    if (this.turbulenceSeparationController) targets["T-Quantize"] = this.turbulenceSeparationController;

    return targets;
  }

  updateControllerDisplays() {
    const turbulence = this.main.turbulenceField; // Keep for other controllers if needed
    const turbulenceParams = this.main.simParams.turbulence; // Use simParams for button states

    if (turbulenceParams) { // Check if simParams.turbulence exists
      // if (this.positionButton) { this.positionButton.classList.toggle("active", turbulenceParams.affectPosition); } // Read from simParams - REMOVED
      // if (this.fieldButton) { this.fieldButton.classList.toggle("active", turbulenceParams.scaleField); } // Read from simParams - REMOVED
      // if (this.scaleButton) { this.scaleButton.classList.toggle("active", turbulenceParams.affectScale); } // Read from simParams - REMOVED
    }

    const safeUpdateDisplay = (controller) => {
      if (!controller) return;

      try {
        controller.updateDisplay();
      } catch (e) {
        console.warn("Error updating controller display:", e);
      }
    };

    safeUpdateDisplay(this.turbulencePositionController);
    safeUpdateDisplay(this.turbulencePosSensController);
    safeUpdateDisplay(this.turbulenceFieldSignController);
    safeUpdateDisplay(this.turbulenceFieldSensController);
    safeUpdateDisplay(this.turbulenceScaleController);
    safeUpdateDisplay(this.turbulenceSpeedController);
    safeUpdateDisplay(this.turbulenceMinScaleController);
    safeUpdateDisplay(this.turbulenceMaxScaleController);
    safeUpdateDisplay(this.turbulenceSizeSmoothController);
    safeUpdateDisplay(this.turbulenceRotationController);
    safeUpdateDisplay(this.turbulenceRotationSpeedController);
    safeUpdateDisplay(this.turbulenceDecayRateController);
    safeUpdateDisplay(this.turbulenceDirectionBiasXController);
    safeUpdateDisplay(this.turbulenceDirectionBiasYController);
    safeUpdateDisplay(this.turbulenceDomainWarpController);
    safeUpdateDisplay(this.turbulenceDomainWarpSpeedController);
    safeUpdateDisplay(this.turbulencePatternStyleController);
    safeUpdateDisplay(this.turbulencePatternFrequencyController);
    safeUpdateDisplay(this.turbulencePhaseController);
    safeUpdateDisplay(this.turbulenceStaticPhaseController);
    safeUpdateDisplay(this.turbulenceSymmetryController);
    safeUpdateDisplay(this.turbulenceOffsetXController);
    safeUpdateDisplay(this.turbulenceOffsetYController);
    safeUpdateDisplay(this.turbulenceBiasSpeedXController);
    safeUpdateDisplay(this.turbulenceBiasSpeedYController);
    safeUpdateDisplay(this.turbulenceBiasStrengthController);
    safeUpdateDisplay(this.turbulenceContrastController);
    safeUpdateDisplay(this.turbulenceSeparationController);
    safeUpdateDisplay(this.turbulenceBlurController);
    if (turbulenceParams) {
      this.syncContrastQuantizeVisibility(turbulenceParams.blurAmount);
      this.syncAffectVisibility();
      this.syncSplinePatternVisibility(String(turbulenceParams.patternStyle || "").toLowerCase());
    }
  }

  syncAffectVisibility() {
    const turbulenceParams = this.main?.simParams?.turbulence;
    if (!turbulenceParams) return;

    const positionOn = !!turbulenceParams.affectPosition || !!turbulenceParams.affectPopulate;
    const fieldOn = !!turbulenceParams.scaleField;
    const swurlOn = !!turbulenceParams.affectSwurl;
    const sizeOn = !!turbulenceParams.affectScale;

    this.turbulencePositionController?.show(positionOn);
    this.turbulencePosSensController?.show(positionOn);
    this.turbulenceFieldSignController?.show(fieldOn);
    this.turbulenceFieldSensController?.show(fieldOn);
    this.turbulenceSwurlSignController?.show(swurlOn);
    this.turbulenceSwurlController?.show(swurlOn);
    this.turbulenceSwurlSizeController?.show(swurlOn);
    this.turbulenceMinScaleController?.show(sizeOn);
    this.turbulenceMaxScaleController?.show(sizeOn);
    this.turbulenceSizeSmoothController?.show(sizeOn);
    if (sizeOn) {
      this.turbulenceMinScaleController?.updateDisplay?.();
      this.turbulenceMaxScaleController?.updateDisplay?.();
    }
  }

  syncSplinePatternVisibility(patternStyle) {
    const isSpline = patternStyle === "spline" || this.isSplineFolderOpen;
    const visible = !isSpline;
    const setVisible = (controller) => {
      if (!controller?.domElement) return;
      controller.domElement.style.display = visible ? "" : "none";
    };
    setVisible(this.turbulenceDomainWarpController);
    setVisible(this.turbulenceDomainWarpSpeedController);
    // Symmetry stays available while authoring a spline.
    if (this.turbulenceSymmetryController?.domElement) {
      this.turbulenceSymmetryController.domElement.style.display = "";
    }
    setVisible(this.turbulencePatternFrequencyController);
    setVisible(this.turbulencePhaseController);
  }

  syncContrastQuantizeVisibility(blurAmount) {
    const visible = blurAmount > 0;
    this.turbulenceContrastController?.show(visible);
    this.turbulenceSeparationController?.show(visible);
  }

  _buildSplineFolder(splineFolder, turbulenceParams, turbulenceField) {
    if (turbulenceParams.splineMode === undefined) turbulenceParams.splineMode = "fill";
    if (turbulenceParams.splineFile === undefined) turbulenceParams.splineFile = "";

    const content = splineFolder.domElement.querySelector(".children");
    const canvas = document.createElement("canvas");
    canvas.className = "spline-preview-canvas";
    canvas.width = 82;
    canvas.height = 82;
    this.splinePreviewCanvas = canvas;

    this.splineModeController = splineFolder
      .add(turbulenceParams, "splineMode", { Bands: "bands", Fill: "fill", Along: "along" })
      .name("Mode")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "turbulence.splineMode", value });
        turbulenceField.setSpline({ mode: value });
        this._rememberSpline(this.main?.simParams?.turbulence?.splineFile || "");
        this._drawSplinePreview();
      });

    const panel = document.createElement("div");
    panel.className = "spline-panel";

    const header = document.createElement("div");
    header.className = "spline-header";

    const controls = document.createElement("div");
    controls.className = "spline-header-controls";

    const strip = document.createElement("div");
    strip.className = "spline-thumb-strip";
    this.splineThumbStrip = strip;

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "preset-control-button";
    openButton.textContent = "Open";
    this.splineOpenButton = openButton;

    const diskLabel = document.createElement("span");
    diskLabel.className = "spline-disk-label";
    diskLabel.style.fontSize = "11px";
    diskLabel.style.opacity = "0.8";
    this.splineDiskLabel = diskLabel;

    const look = this.splineModeController?.domElement;
    if (look) controls.appendChild(look);
    controls.appendChild(openButton);
    header.appendChild(canvas);
    header.appendChild(controls);
    // Preview + Mode/Open pinned; only the thumb strip scrolls.
    panel.appendChild(header);
    panel.appendChild(strip);
    if (content) {
      content.appendChild(panel);
      content.appendChild(diskLabel);
    }

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".svg,image/svg+xml";
    fileInput.style.display = "none";
    this.splineFileInput = fileInput;
    if (content) content.appendChild(fileInput);

    openButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      const loadId = this._beginSplineLoad();
      turbulenceField.setSpline({ file: "", contours: [] });
      try {
        const text = await file.text();
        if (loadId !== this._splineLoadId) return;
        const contours = flattenSvg(text);
        this._applySplineContours(contours, file.name, true);
      } catch (error) {
        if (loadId === this._splineLoadId) console.warn("Failed to open spline file", error);
      }
    });

    const session = this._readSplineSession();
    const storedName = turbulenceParams.splineFile || session.name || session.file || "";
    if (storedName) {
      this._loadNamedSpline(storedName);
    } else {
      this._refreshSplineFileList("");
    }
    this._syncSplinePreviewMask();
    eventBus.on("gridChanged", (change) => {
      const path = change?.paramPath || "";
      if (path === "screen.shape" || path === "screen.width" || path === "screen.height") {
        this._syncSplinePreviewMask();
      }
    });
  }

  _syncSplinePreviewMask() {
    const canvas = this.splinePreviewCanvas;
    const screen = this.main?.gridParams?.screen;
    if (!canvas) return;
    const circular = String(screen?.shape || "circular").toLowerCase() !== "rectangular";
    canvas.classList.toggle("is-circular", circular);
    if (circular) {
      canvas.style.clipPath = "";
      return;
    }
    const width = Number(screen?.width) || 1;
    const height = Math.max(Number(screen?.height) || 1, 1e-6);
    const aspect = width / height;
    if (aspect >= 1) {
      const inset = ((1 - 1 / aspect) / 2) * 100;
      canvas.style.clipPath = `inset(${inset}% 0 round 4px)`;
    } else {
      const inset = ((1 - aspect) / 2) * 100;
      canvas.style.clipPath = `inset(0 ${inset}% round 4px)`;
    }
  }

  _localOn() {
    return presetFlags.useLocalStorage && typeof localStorage !== "undefined";
  }

  _rememberSpline(file) {
    const params = this.main?.simParams?.turbulence;
    if (!params) return;
    params.splineSvg = "";
    params.splineFile = file || "";
    if (!this._localOn()) return;
    try {
      localStorage.setItem("svibeSpline", JSON.stringify({
        file: file || "",
        name: file || "",
        mode: params.splineMode || "fill",
      }));
    } catch (error) {
      console.warn("Could not store spline session", error);
    }
  }

  _readSplineLibrary() {
    if (!this._localOn()) return {};
    try {
      const raw = localStorage.getItem("svibeSplineLibrary");
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...parsed } : {};
    } catch {
      return {};
    }
  }

  _saveSplineToLibrary(name, entry) {
    if (!this._localOn() || !name || !entry) return;
    const library = this._readSplineLibrary();
    library[name] = {
      contours: contourDocument(name, entry.contours).contours,
      thumbnail: entry.thumbnail,
    };
    try {
      localStorage.setItem("svibeSplineLibrary", JSON.stringify(library));
    } catch (error) {
      console.warn("Could not store spline library", error);
    }
  }

  _readSplineSession() {
    if (!this._localOn()) return {};
    try {
      const raw = localStorage.getItem("svibeSpline");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  _applySplineContours(contours, file, disk) {
    const params = this.main?.simParams?.turbulence;
    const field = this.main?.turbulenceField;
    if (!params || !field || !file) return;
    if (disk) {
      let thumbnail = "";
      try {
        thumbnail = thumbnailDataUrl(contours);
      } catch (error) {
        console.warn("Could not draw spline thumbnail", error);
      }
      this._saveSplineToLibrary(file, { contours, thumbnail });
    }
    this._rememberSpline(file);
    field.setSpline({ file, contours });
    this._splineSelected = file;
    this._refreshSplineFileList(file);
    this._drawSplinePreview();
    eventBus.emit("uiControlChanged", { paramPath: "turbulence.splineFile", value: file });
  }

  _setDiskLabel(name) {
    this._splineDiskName = name || "";
    if (this.splineDiskLabel) {
      this.splineDiskLabel.textContent = "";
    }
  }

  _thumbSrc(name) {
    if (this._splineStoreNames && this._splineStoreNames.has(name)) {
      return splineThumbnailUrl(presetFlags.storeOrigin, name);
    }
    const raw = this._readSplineLibrary()[name];
    const entry = coerceSplineEntry(raw, thumbnailDataUrl);
    if (entry && entry.converted) this._saveSplineToLibrary(name, entry);
    return entry ? entry.thumbnail : "";
  }

  async _refreshSplineFileList(selected) {
    if (!this.splineThumbStrip) return;
    const keep = selected || this._splineSelected || "";
    this._splineListId = (this._splineListId || 0) + 1;
    const listId = this._splineListId;
    let names = [];
    try {
      const storeNames = await loadSplineList(presetFlags.storeOrigin);
      if (listId !== this._splineListId) return;
      this._splineStoreUp = true;
      this._splineStoreNames = new Set(storeNames);
      names = storeNames.slice();
    } catch (error) {
      if (listId !== this._splineListId) return;
      this._splineStoreUp = false;
      this._splineStoreNames = new Set();
      console.warn("Spline store list unavailable", error);
      names = Object.keys(this._readSplineLibrary());
    }
    if (keep && !names.includes(keep)) names.push(keep);
    const strip = this.splineThumbStrip;
    strip.replaceChildren();
    for (const name of names) {
      const button = document.createElement("button");
      button.type = "button";
      button.title = name;
      button.className = name === keep ? "is-selected" : "";
      const img = document.createElement("img");
      img.alt = name;
      img.src = this._thumbSrc(name);
      button.appendChild(img);
      button.addEventListener("click", () => {
        this._loadNamedSpline(name);
      });
      strip.appendChild(button);
    }
  }

  _beginSplineLoad() {
    this._splineLoadId = (this._splineLoadId || 0) + 1;
    return this._splineLoadId;
  }

  async _loadNamedSpline(name) {
    if (!name || !this.main?.turbulenceField) return;
    const loadId = this._beginSplineLoad();
    this.main.turbulenceField.setSpline({ file: name, contours: [] });
    try {
      const contours = await loadSplineContours(presetFlags.storeOrigin, name);
      if (loadId !== this._splineLoadId) return;
      this._applySplineContours(contours, name, false);
      return;
    } catch (error) {
      if (loadId !== this._splineLoadId) return;
    }
    const entry = coerceSplineEntry(this._readSplineLibrary()[name], thumbnailDataUrl);
    if (loadId !== this._splineLoadId) return;
    if (!entry) {
      console.warn("Failed to load spline", name);
      this.main.turbulenceField.setSpline({ contours: [] });
      return;
    }
    if (entry.converted) this._saveSplineToLibrary(name, entry);
    this._applySplineContours(entry.contours, name, false);
  }

  _patternChoices() {
    const select = this.turbulencePatternStyleController?.domElement?.querySelector("select");
    const listed = [];
    if (select) {
      for (const opt of select.options) {
        if (opt.value && opt.value !== "spline") listed.push(opt.value);
      }
    }
    return listed.length ? listed : ["checkerboard"];
  }

  // Lab pattern table → field offsets, then emit so boardLink sends 163/164.
  // updateDisplay alone does not fire onChange, so serial never saw pattern loads.
  _applyAndEmitPatternOffsets() {
    const field = this.main?.turbulenceField;
    if (!field?.applyPatternSpecificOffset) return;
    field.applyPatternSpecificOffset();
    this.turbulenceOffsetXController?.updateDisplay();
    this.turbulenceOffsetYController?.updateDisplay();
    eventBus.emit("uiControlChanged", {
      paramPath: "turbulence.patternOffsetX",
      value: field.patternOffsetX,
    });
    eventBus.emit("uiControlChanged", {
      paramPath: "turbulence.patternOffsetY",
      value: field.patternOffsetY,
    });
  }

  _setPatternStyle(style) {
    const params = this.main?.simParams?.turbulence;
    const field = this.main?.turbulenceField;
    if (!params || !field || !style) return;
    this._settingPattern = true;
    try {
      params.patternStyle = style;
      field.patternStyle = style;
      this.turbulencePatternStyleController?.setValue(style);
      this.turbulencePatternStyleController?.updateDisplay();
      this._applyAndEmitPatternOffsets();
      eventBus.emit("uiControlChanged", { paramPath: "turbulence.patternStyle", value: style });
    } finally {
      this._settingPattern = false;
    }
  }

  _openSplineClosePreviews(fromClick = false) {
    if (this._folderSwitchGuard) return;
    this._folderSwitchGuard = true;
    try {
      // Spline authoring starts from neutral scale / no domain warp each open.
      this.turbulenceScaleController?.setValue(1);
      this.turbulenceDomainWarpController?.setValue(0);
      const current = String(this.main?.simParams?.turbulence?.patternStyle || "").toLowerCase();
      if (current && current !== "spline") this._patternBeforeSpline = current;
      this._setPatternStyle("spline");
      this._lastPatternStyle = "spline";
      this._revealSplineFolderUi();
    } finally {
      setTimeout(() => { this._folderSwitchGuard = false; }, 0);
    }
  }

  // Preset load: show the spline UI without resetting T-Scale / DomWarp.
  _showSplineFolderForPreset() {
    if (this._folderSwitchGuard) return;
    this._folderSwitchGuard = true;
    try {
      this._lastPatternStyle = "spline";
      this._revealSplineFolderUi();
    } finally {
      setTimeout(() => { this._folderSwitchGuard = false; }, 0);
    }
  }

  _revealSplineFolderUi() {
    if (this.previewsFolder && !this.previewsFolder.domElement.classList.contains("closed")) {
      this.previewsFolder.close();
    }
    this.previewManager?.setFolderOpen(false);
    if (this.splineFolder && this.splineFolder.domElement.classList.contains("closed")) {
      this.splineFolder.open();
    }
    this.isSplineFolderOpen = true;
    this.syncSplinePatternVisibility(String(this.main?.simParams?.turbulence?.patternStyle || "").toLowerCase());
    this.isPreviewsFolderOpen = false;
    this._startSplinePreview();
  }

  _openPreviewsCloseSpline(fromClick = false) {
    if (this._folderSwitchGuard) return;
    this._folderSwitchGuard = true;
    try {
      const current = String(this.main?.simParams?.turbulence?.patternStyle || "").toLowerCase();
      if (current === "spline") {
        const choices = this._patternChoices();
        const previous = this._patternBeforeSpline;
        const next = previous && previous !== "spline" && choices.includes(previous)
          ? previous
          : choices[Math.floor(Math.random() * choices.length)];
        this._patternBeforeSpline = "";
        this._setPatternStyle(next);
      }
      if (this.splineFolder && !this.splineFolder.domElement.classList.contains("closed")) {
        this.splineFolder.close();
      }
      this._stopSplinePreview();
      if (!fromClick && this.previewsFolder && this.previewsFolder.domElement.classList.contains("closed")) {
        this.previewsFolder.open();
      }
      const open = this.previewsFolder && !this.previewsFolder.domElement.classList.contains("closed");
      this.previewManager?.setFolderOpen(!!open);
      this.isSplineFolderOpen = false;
      this.syncSplinePatternVisibility(String(this.main?.simParams?.turbulence?.patternStyle || "").toLowerCase());
      this.isPreviewsFolderOpen = !!open;
    } finally {
      setTimeout(() => { this._folderSwitchGuard = false; }, 0);
    }
  }

  _startSplinePreview() {
    if (this._splinePreviewRaf) return;
    let last = 0;
    const tick = (now) => {
      if (now - last >= 66) {
        last = now;
        this._drawSplinePreview();
      }
      this._splinePreviewRaf = requestAnimationFrame(tick);
    };
    this._splinePreviewRaf = requestAnimationFrame(tick);
  }

  _stopSplinePreview() {
    if (this._splinePreviewRaf) {
      cancelAnimationFrame(this._splinePreviewRaf);
      this._splinePreviewRaf = null;
    }
  }

  _drawSplinePreview() {
    const canvas = this.splinePreviewCanvas;
    const field = this.main?.turbulenceField;
    if (!canvas || !field?.noise2D) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    this._syncSplinePreviewMask();
    const width = 76;
    const height = 76;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const image = ctx.createImageData(width, height);
    const data = image.data;
    for (let y = 0; y < height; y++) {
      const ny = 1 - y / height;
      for (let x = 0; x < width; x++) {
        const nx = x / width;
        const v = field.noise2D(nx, ny, field.time, false);
        const tone = Math.max(0, Math.min(255, Math.floor(((v + 1) * 0.5) * 255)));
        const i = (y * width + x) * 4;
        data[i] = tone;
        data[i + 1] = tone;
        data[i + 2] = tone;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  getData() {
    const controllers = {};
    const targets = this.getControlTargets();

    // Extract values from controllers to create a serializable object
    for (const [key, controller] of Object.entries(targets)) {
      if (!controller) continue;

      try {
        controllers[key] = controller.getValue();
      } catch (e) {
        console.warn(`Error getting value from controller ${key}:`, e);
      }
    }

    if (this.splineModeController) {
      controllers["T-SplineLook"] = this.splineModeController.getValue();
    }
    const splineFile = this.main?.simParams?.turbulence?.splineFile || "";
    controllers["T-SplineFile"] = splineFile;

    return { controllers, splineFile, splineSvg: "" };
  }

  setData(data) {
    if (!data || data === "None") {
      if (this.db) console.log("Resetting turbulence to None preset");
      const targets = this.getControlTargets();

      // Reset all numerical values
      targets["T-Pos B/W"].setValue(0);
      targets["T-Pos Sens"].setValue(0);
      targets["T-Field B/W"].setValue(0);
      targets["T-Field Sens"].setValue(0);
      if (targets["T-Swurl B/W"]) targets["T-Swurl B/W"].setValue(0);
      if (targets["T-Swurl"]) targets["T-Swurl"].setValue(0);
      if (targets["T-Swurl Size"]) targets["T-Swurl Size"].setValue(0.2);
      targets["T-Decay B/W"].setValue(0);
      targets["T-Decay"].setValue(0);
      targets["T-DirX"].setValue(0);
      targets["T-DirY"].setValue(0);

      // Reset toggle buttons
      targets["T-AfPosition"].setValue(false);
      targets["T-AfPopulate"].setValue(false);
      targets["T-AfScaleF"].setValue(false);
      if (targets["T-AfSwurl"]) targets["T-AfSwurl"].setValue(false);
      targets["T-AfScale"].setValue(false);

      this.updateControllerDisplays();
      // Reset bias when loading "None" preset
      this.resetBias();
      this.previewManager?.refreshInactivePreviews();
      return true;
    }

    // Regular preset handling
    if (!data || !data.controllers) {
      console.warn("Invalid turbulence preset data");
      return false;
    }

    this._applyingPreset = true;
    try {
      const targets = this.getControlTargets();
      const controllers = { ...data.controllers };

      if (!("T-Pos Sens" in controllers) && !("T-Pos B/W" in controllers)) {
        const oldPos = controllers["T-Position"];
        const oldStrength = controllers["T-Strength"];
        if (typeof oldPos === "number") {
          controllers["T-Pos Sens"] = oldPos;
        } else if (typeof oldStrength === "number") {
          controllers["T-Pos Sens"] = oldStrength;
        }
        if (typeof controllers["T-Pull Mode"] === "number") {
          controllers["T-Pos B/W"] = controllers["T-Pull Mode"];
        } else {
          controllers["T-Pos B/W"] = 1;
        }
        delete controllers["T-Pull Mode"];
        delete controllers["T-Strength"];
      }
      if (!("T-Pos B/W" in controllers) && "T-Position" in controllers) {
        controllers["T-Pos B/W"] = controllers["T-Position"];
      }
      if (!("T-Field Sens" in controllers) && typeof controllers["T-Field"] === "number" && !("T-Field B/W" in controllers)) {
        controllers["T-Field Sens"] = controllers["T-Field"];
        controllers["T-Field B/W"] = 1;
      } else if (!("T-Field B/W" in controllers) && "T-Field" in controllers) {
        controllers["T-Field B/W"] = controllers["T-Field"];
      }
      if (!("T-Size B" in controllers)) {
        if ("T-Black Size" in controllers) {
          controllers["T-Size B"] = controllers["T-Black Size"];
        } else if (typeof controllers["T-Min Size"] === "number") {
          controllers["T-Size B"] = controllers["T-Min Size"];
        }
      }
      if (!("T-Size W" in controllers)) {
        if ("T-White Size" in controllers) {
          controllers["T-Size W"] = controllers["T-White Size"];
        } else if (typeof controllers["T-Max Size"] === "number") {
          controllers["T-Size W"] = controllers["T-Max Size"];
        }
      }
      if (!("T-AfSwurl" in controllers)) controllers["T-AfSwurl"] = false;
      if (!("T-Swurl B/W" in controllers)) controllers["T-Swurl B/W"] = 0;
      if (!("T-Swurl" in controllers)) controllers["T-Swurl"] = 0;
      if (!("T-Swurl Size" in controllers)) controllers["T-Swurl Size"] = 0.2;

      if (!("T-Decay B/W" in controllers)) {
        controllers["T-Decay B/W"] = 0;
        const oldDecay = controllers["T-Decay"];
        // Old multiplier 0.9..1 → tick half-life amount (N_min=2).
        if (typeof oldDecay === "number" && oldDecay >= 0.9 && oldDecay <= 1) {
          if (oldDecay >= 1) {
            controllers["T-Decay"] = 0;
          } else {
            const a = Math.log(oldDecay) / Math.log(0.5) * 2;
            controllers["T-Decay"] = Math.max(0, Math.min(1, a));
          }
        }
      }

      // Apply values from preset to controllers
      for (const [key, value] of Object.entries(controllers)) {
        if (!targets[key]) continue;

        try {
          targets[key].setValue(value);
        } catch (e) {
          console.warn(`Error setting value for controller ${key}:`, e);
        }
      }

      const look = controllers["T-SplineLook"];
      const file = data.splineFile || controllers["T-SplineFile"] || "";
      if (this.main?.simParams?.turbulence) {
        if (look === "bands" || look === "fill" || look === "along") {
          this.main.simParams.turbulence.splineMode = look;
          this.splineModeController?.setValue(look);
        }
      }
      if (file) {
        // Remember the stem synchronously so boardLink.presetLoaded can SELECT
        // before the async contour fetch finishes (field-only was too late when
        // setParameters/other paths cleared it).
        this._rememberSpline(file);
        this.main?.turbulenceField?.setSpline({ file, contours: [] });
        this._loadNamedSpline(file);
      } else {
        this._rememberSpline("");
        this._splineSelected = "";
        this.main?.turbulenceField?.setSpline({ file: "", contours: [] });
        this._setDiskLabel("");
      }

      this.updateControllerDisplays();

      if (this.main && this.main.turbulenceField) {
        this.main.turbulenceField.setParameters(targets);
      }

      // Always reset bias when loading any preset
      this.resetBias();
      this.previewManager?.refreshInactivePreviews();
      const style = String(this.main?.simParams?.turbulence?.patternStyle || "").toLowerCase();
      // Open the spline folder without clobbering preset T-Scale / DomWarp
      // (_openSplineClosePreviews forces scale=1, warp=0 for manual authoring).
      // Non-spline presets must open Noise and stop the spline RAF — onChange
      // skips that while `_applyingPreset` so an open Spline folder would keep
      // driving the animated preview after a noise preset load.
      if (style === "spline") this._showSplineFolderForPreset();
      else this._openPreviewsCloseSpline();

      return true;
    } catch (error) {
      console.error("Error applying turbulence preset:", error);
      return false;
    } finally {
      this._applyingPreset = false;
    }
  }

  // Update method to allow external code to update specific controllers
  updateBiasControllers() {
    const turbulence = this.main.turbulenceField;
    if (!turbulence) return;


    this.turbulenceBiasSpeedXController.setValue(turbulence._displayBiasAccelX);
    this.turbulenceBiasSpeedYController.setValue(turbulence._displayBiasAccelY);
    this.turbulenceBiasStrengthController.setValue(turbulence.biasStrength);
  }

  resetBias() {
    if (!this.main || !this.main.turbulenceField) {
      throw new Error("TurbulenceField is required for resetBias");
    }

    const turbulence = this.main.turbulenceField;

    // Reset the bias position, velocity and acceleration
    turbulence.resetBias();

    // Reset direction bias
    turbulence.directionBias[0] = 0;
    turbulence.directionBias[1] = 0;

    // Update the UI
    this.updateControllerDisplays();
  }

  dispose() {
    this._stopSplinePreview();
    if (this.previewFolderObserver) {
      this.previewFolderObserver.disconnect();
      this.previewFolderObserver = null;
    }

    if (this.noiseFolderObserver) {
      this.noiseFolderObserver.disconnect();
      this.noiseFolderObserver = null;
    }

    if (this.guiStateObserver) {
      this.guiStateObserver.disconnect();
      this.guiStateObserver = null;
    }

    if (this.previewManager) {
      this.previewManager.dispose();
      this.previewManager = null;
    }

    if (super.dispose) {
      super.dispose();
    }
  }

  showStatusMessage(message, duration = 2000) {
    // Remove any existing message
    const existingMessage = document.querySelector('.turbulence-status-message');
    if (existingMessage) {
      document.body.removeChild(existingMessage);
    }

    // Create and show new message
    const statusElement = document.createElement('div');
    statusElement.className = 'turbulence-status-message';
    statusElement.textContent = message;

    document.body.appendChild(statusElement);

    // Fade out and remove after duration
    setTimeout(() => {
      statusElement.classList.add('fade-out');
      // Remove the element after the transition completes
      setTimeout(() => {
        if (statusElement.parentNode) {
          document.body.removeChild(statusElement);
        }
      }, 300); // Match CSS transition duration
    }, duration);
  }

  setupFolderStateObservers() {
    // Initialize observers array
    this.folderObservers = [];

    // Observe the main turbulence folder
    const turbulenceObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === 'class') {
          const isOpen = !this.gui.domElement.classList.contains('closed');
          this.isTurbulenceFolderOpen = isOpen;
          if (this.previewManager) {
            // Update parent folder visibility since turbulence is a parent
            this.previewManager.checkParentFolderVisibility();
          }
          break;
        }
      }
    });

    turbulenceObserver.observe(this.gui.domElement, { attributes: true });
    this.folderObservers.push(turbulenceObserver);

    // Find and observe the noise folder
    const noiseFolder = this.gui.domElement.querySelector('.folder[data-name="Noise"]');
    if (noiseFolder) {
      const noiseObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.attributeName === 'class') {
            const isOpen = !noiseFolder.classList.contains('closed');
            this.isNoiseFolderOpen = isOpen;
            if (this.previewManager) {
              // Update parent folder visibility since noise is a parent
              this.previewManager.checkParentFolderVisibility();
            }
            break;
          }
        }
      });

      noiseObserver.observe(noiseFolder, { attributes: true });
      this.folderObservers.push(noiseObserver);
    }

    const noisePreviewFolder = this.gui.domElement.querySelector('.folder[data-name="Noise"]');
    if (noisePreviewFolder) {
      const previewsObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.attributeName === 'class') {
            const isOpen = !noisePreviewFolder.classList.contains('closed');
            this.isPreviewsFolderOpen = isOpen;
            if (this.previewManager) {
              this.previewManager.setFolderOpen(isOpen);
            }
            break;
          }
        }
      });

      previewsObserver.observe(noisePreviewFolder, { attributes: true });
      this.folderObservers.push(previewsObserver);
    }
  }

  destroy() {
    // Call super.dispose if it exists from BaseUi
    super.dispose && super.dispose();
  }

  get db() {
    return debugManager.get('turbulence');
  }
}
