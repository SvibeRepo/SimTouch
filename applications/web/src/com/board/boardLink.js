// Connect button for the 3.4C serial build. The page does not open a serial port on load.
// Opening the Board group connects the local bridge and fills the port list.
// After hello, controls with no cpp index or a clear mask bit go grey.
// Organic and the Voronoi force follow their feature bits. Disconnect restores them.

import { eventBus } from "../../util/eventManager.js";
import { presetFlags } from "../../presets/presetFlags.js";
import { helloNameToBoard } from "../../presets/boardPresetMap.js";
import { loadSplineContoursLowres, splineStem } from "../../splines/spline_loader.js";
import {
  FEAT_IMU,
  FEAT_MIC,
  FEAT_ORGANIC,
  FEAT_PULSE,
  FEAT_SPLINE,
  FEAT_VORONOI,
  OP_HELLO_REPLY,
  OP_LOAD,
  OP_PERF,
  OP_SPLINE_ACK,
  OP_SPLINE_CATALOG,
  OP_VALUES,
  SPLINE_ACK_MISSING,
  SPLINE_ACK_OK,
  chunkSplinePut,
  createParser,
  encodeEntries,
  encodeHelloRequest,
  encodeSpectrum,
  encodeSplineSelect,
  feed,
  maskHas,
  packSplineContours,
  take,
  readEntries,
  readHello,
  readLoad,
  readPerf,
  readSplineAck,
  readSplineCatalog,
  stemHash,
} from "./boardCodec.js";
import {
  BOARD_PERF_DEFAULTS,
  BOARD_PERF_INDEX_BY_KEY,
  BOARD_PERF_KEY_BY_INDEX,
  cppByPath,
  decodeControl,
  encodeControl,
} from "./boardFields.js";

const SPLINE_MODE = { bands: 0, fill: 1, along: 2 };

const BRIDGE = "ws://127.0.0.1:8091";

const style = document.createElement("style");
style.textContent = ".board-locked{opacity:.45;pointer-events:none}";
document.head.appendChild(style);

function eachController(gui, fn) {
  if (!gui) return;
  for (const controller of gui.controllers || []) fn(controller);
  for (const folder of gui.folders || []) eachController(folder, fn);
}

function indexTree(root, prefix, map) {
  if (!root || typeof root !== "object" || map.has(root)) return;
  map.set(root, prefix);
  for (const key of Object.keys(root)) {
    const value = root[key];
    if (value && typeof value === "object") {
      indexTree(value, prefix ? `${prefix}.${key}` : key, map);
    }
  }
}

function dig(root, path) {
  if (!root) return undefined;
  let cursor = root;
  for (const key of path.split(".")) {
    if (!cursor || typeof cursor !== "object" || !(key in cursor)) return undefined;
    cursor = cursor[key];
  }
  return cursor;
}

class BoardLink {
  constructor() {
    this.ui = null;
    this.folder = null;
    this.ws = null;
    this.parser = createParser();
    this.linked = false;
    this.mask = null;
    this.features = 0;
    this.maxParticles = 2048;
    this.maxPoints = 1900;
    this.suppress = false;
    // Mute per-control TX while a preset's setData fires dozens of uiControlChanged.
    this.bulkSilent = false;
    this.locked = [];
    this.snapshotTimer = null;
    this.pendingOpen = false;
    this.splineHashes = new Set();
    this.splineBusy = false;
    // Latest stem requested while a PUT is in flight. ACK flushes this.
    this.splinePending = null;
    this.splineBusyTimer = null;
    // True while hello/preset SET drip owns the UART — SELECT waits for the end.
    this.splineEnsureAfterSnapshot = false;
    this.splineFailTries = 0;
    this.spectrumOn = false;
    this.spectrumHudOn = false;
    this.imuDriving = false;
    this.state = { port: "", status: "Idle", load: "", connect: () => this.onConnect() };
    this.listening = false;
  }

  install(gui) {
    this.folder = gui.addFolder("Board");
    this.folder.open();
    this.portCtrl = this.folder.add(this.state, "port", { "Pick a port": "" }).name("Port");
    this.connectCtrl = this.folder.add(this.state, "connect").name("Connect");
    this.statusCtrl = this.folder.add(this.state, "status").name("Link");
    this.statusCtrl.disable();
    this.loadCtrl = this.folder.add(this.state, "load").name("Load");
    this.loadCtrl.disable();
    this.folder.onOpenClose(() => {
      if (!this.folder._closed) this.ensureBridge();
    });
    gui.onOpenClose(() => {
      if (!gui._closed && !this.folder._closed) this.ensureBridge();
    });
    this.ensureBridge();
  }

  bind(ui) {
    this.ui = ui;
    if (this.listening) return;
    this.listening = true;
    eventBus.on("uiControlChanged", ({ paramPath, value }) => this.onControl(paramPath, value));
    eventBus.on("gridChanged", ({ paramPath, value }) => this.onControl(paramPath, value));
    // Preset apply updates lab via setData (many control events). Send one
    // full snapshot afterward instead of a flood of single-index frames.
    eventBus.on("presetSelected", () => {
      this.bulkSilent = true;
    });
    eventBus.on("presetLoaded", () => {
      this.bulkSilent = false;
      if (this.linked) {
        // IMU first: a missing preset IMU turns drive off, then the snapshot
        // can send that preset's G-X/G-Y. Snapshot-before-sync skipped gravity
        // while the previous look was still driving.
        this.syncImu({ keepGravity: true });
        // Snapshot SET drip and SPLINE_SELECT/PUT share one UART. Queue the
        // stem until the drip finishes so SELECT ACKs are not lost mid-flood
        // (empty spline + Size ON → every particle stuck at black size).
        this.pushSnapshot();
        this.queueSplineEnsure();
        this.pushMicFromUi();
        this.pushSpectrum();
        if (this.imuDriving) {
          const g = this.ui?.main?.simParams?.gravity;
          this.sendIndex(80, Number(g?.directionX) || 0);
          this.sendIndex(81, Number(g?.directionY) || 0);
        }
      }
    });
    eventBus.on("presetApplyFailed", () => {
      this.bulkSilent = false;
    });
  }

  applyMasterBoardFromHello(helloName) {
    const board = helloNameToBoard(helloName);
    if (!board) return;
    const manager = this.ui?.presetManager;
    if (!manager?.setMasterBoardFromHello) return;
    // Refresh folder list so a board created on disk after boot is visible.
    const apply = () => manager.setMasterBoardFromHello(board);
    if (typeof manager.refreshMasterBoards === "function") {
      manager.refreshMasterBoards().then(apply).catch(apply);
    } else {
      apply();
    }
  }

  setStatus(text) {
    this.state.status = text;
    this.statusCtrl?.updateDisplay();
  }

  setLoad(text) {
    this.state.load = text;
    this.loadCtrl?.updateDisplay();
  }

  setPorts(ports) {
    const select = this.portCtrl?.$select;
    if (!select) return;
    const names = ["Pick a port"];
    const values = [""];
    for (const port of ports) {
      if (!port?.path) continue;
      names.push(port.label || port.path);
      values.push(port.path);
    }
    // lil-gui options() destroys this controller and appends a new one.
    // A later list (reconnect) then leaves the old dropdown on screen.
    this.portCtrl._names = names;
    this.portCtrl._values = values;
    select.replaceChildren();
    for (const name of names) {
      const option = document.createElement("option");
      option.textContent = name;
      select.appendChild(option);
    }
    const paths = values.filter(Boolean);
    if (!values.includes(this.state.port)) this.state.port = "";
    // One COM port: select it so Connect works without an extra click.
    if (!this.state.port && paths.length === 1) this.state.port = paths[0];
    this.portCtrl.updateDisplay();
  }

  onConnect() {
    if (this.linked) {
      this.disconnect();
      return;
    }
    if (!this.state.port) {
      this.pendingOpen = false;
      this.ensureBridge();
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.pendingOpen = false;
      this.ws.send(JSON.stringify({ type: "open", path: this.state.port }));
      this.setStatus("Opening");
      return;
    }
    this.pendingOpen = true;
    this.ensureBridge();
  }

  ensureBridge() {
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "list" }));
      return;
    }
    if (ws && ws.readyState === WebSocket.CONNECTING) return;
    this.openSocket();
  }

  openSocket() {
    this.ws = new WebSocket(BRIDGE);
    this.ws.binaryType = "arraybuffer";
    this.parser = createParser();
    this.ws.onopen = () => {
      if (!this.linked && !this.state.port && !this.pendingOpen) this.setStatus("Pick a port");
    };
    this.ws.onerror = () => this.setStatus("Bridge down");
    this.ws.onclose = () => {
      this.ws = null;
      this.pendingOpen = false;
      if (this.linked) this.finishDisconnect("Bridge down");
      else if (this.state.status !== "Bridge down") this.setStatus("Idle");
    };
    this.ws.onmessage = (ev) => this.onMessage(ev.data);
  }

  onMessage(data) {
    if (typeof data === "string") {
      this.onJson(JSON.parse(data));
      return;
    }
    const bytes = new Uint8Array(data);
    for (let i = 0; i < bytes.length; i++) {
      const frame = feed(this.parser, bytes[i]);
      if (frame) this.onFrame(frame);
    }
    for (let frame = take(this.parser); frame; frame = take(this.parser)) this.onFrame(frame);
  }

  onJson(msg) {
    if (msg.type === "ports") {
      this.setPorts(msg.ports || []);
      if (this.pendingOpen && this.state.port && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.pendingOpen = false;
        this.ws.send(JSON.stringify({ type: "open", path: this.state.port }));
        this.setStatus("Opening");
        return;
      }
      this.pendingOpen = false;
      if (!this.linked) this.setStatus(msg.ports?.length ? (this.state.port ? "Idle" : "Pick a port") : "No port");
    } else if (msg.type === "opened") {
      this.parser = createParser();
      this.ws?.send(encodeHelloRequest());
      this.setStatus("Hello");
    } else if (msg.type === "closed") {
      this.finishDisconnect("Idle");
    } else if (msg.type === "error") {
      this.setStatus(msg.message || "Link error");
    }
  }

  onFrame(frame) {
    if (frame.opcode === OP_HELLO_REPLY) {
      const hello = readHello(frame.payload);
      if (!hello) return;
      this.mask = hello.mask;
      this.features = hello.features;
      this.maxParticles = hello.maxParticles;
      this.maxPoints = hello.maxPoints;
      this.linked = true;
      this.splineHashes = new Set();
      this.connectCtrl.name("Disconnect");
      this.setStatus(`${hello.name} ${hello.width}×${hello.height}`);
      this.applyHardwareScreen(hello);
      this.applyMasterBoardFromHello(hello.name);
      eventBus.emit("boardLinkChanged", { linked: true });
      this.applyMask();
      // Class/Mode/theme sit late in Object.entries order (~240ms). Catalog, mic,
      // and ACKs already share the UART by then — push them first.
      if (!maskHas(this.mask, 167) || !maskHas(this.mask, 140)) {
        console.warn(
          `[board] hello mask missing Class(167)=${maskHas(this.mask, 167)} Mode(140)=${maskHas(this.mask, 140)} — reflash?`
        );
      }
      this.pushPriorityParams();
      this.pushSnapshot();
      // Always try the lab stem after the first SET drip. Catalog may have been
      // processed before linked=true (hashes kept, ensure skipped) or land mid-drip.
      this.splineEnsureAfterSnapshot = true;
      this.pushMicFromUi();
      this.pushSpectrum();
      this.syncImu();
    } else if (frame.opcode === OP_SPLINE_CATALOG) {
      // Board may send several catalog frames (79 hashes each). Merge them.
      const hashes = readSplineCatalog(frame.payload) || [];
      for (const h of hashes) this.splineHashes.add(h >>> 0);
      this.queueSplineEnsure();
    } else if (frame.opcode === OP_SPLINE_ACK) {
      const ack = readSplineAck(frame.payload);
      if (ack?.status === SPLINE_ACK_OK && ack.stemHash) {
        this.splineHashes.add(ack.stemHash >>> 0);
        this.splineFailTries = 0;
        // Drop the retry copy only when it matches this ACK. A newer stem may
        // already be queued in splinePending while this SELECT/PUT finishes.
        if (this.splinePending) {
          const pendingStem = splineStem(
            String(this.splinePending.file || "").replace(/^.*[\\/]/, "")
          );
          if (pendingStem && (stemHash(pendingStem) >>> 0) === (ack.stemHash >>> 0)) {
            this.splinePending = null;
          }
        }
      } else if (ack?.status === SPLINE_ACK_MISSING && ack.stemHash) {
        // Hash was in the catalog set but the stem is not on the board — PUT.
        this.splineHashes.delete(ack.stemHash >>> 0);
        const turb = this.ui?.main?.simParams?.turbulence;
        if (turb && !this.splinePending) {
          this.splinePending = {
            file: turb.splineFile || this.ui?.main?.turbulenceField?.splineFile || "",
            mode: this.splineModeCode(turb.splineMode),
            style: String(turb.patternStyle || "").toLowerCase(),
          };
        }
      }
      this.clearSplineBusy();
      this.flushSplinePending();
    } else if (frame.opcode === OP_VALUES) {
      const entries = readEntries(frame.payload) || [];
      // Board-perf gates are not lab simParams. Always mirror the echo into the
      // Com buttons — including during the hello snapshot drip, which otherwise
      // swallows the connect push ACK and leaves the labels on stale defaults.
      this.applyBoardPerfAck(entries);
      // Board echoes every SET. Writing those back mid-snapshot used to race
      // the drip and could pin boot Class/Mode (cell/Proximity) into the lab.
      if (!this.snapshotTimer) this.applyAck(entries);
    } else if (frame.opcode === OP_LOAD) {
      const load = readLoad(frame.payload);
      if (load)
        this.setLoad(
          `${load.fps} fps  ${load.cpu0}% | ${load.cpu1}% || ${load.total}%`
        );
    } else if (frame.opcode === OP_PERF) {
      const perf = readPerf(frame.payload);
      if (perf) eventBus.emit("boardPerfStats", perf);
    }
  }

  pushMicFromUi() {
    const mods = this.ui?.inputModUi?.micModulators?.();
    this.pushMicSlots(mods || []);
  }

  boardOwnsMicTarget(paramPath) {
    if (!this.linked || (this.features & FEAT_MIC) === 0 || !paramPath) return false;
    const index = cppByPath[paramPath];
    if (index === undefined) return false;
    const mods = this.ui?.inputModUi?.micModulators?.() || [];
    return mods.some((mod) => this.micTargetIndex(mod) === index);
  }

  // Spectrum overlay on the panel. Lab Mic Modulation owns the toggles.
  sendSpectrum(on, hud = this.spectrumHudOn) {
    this.spectrumOn = !!on;
    this.spectrumHudOn = !!hud;
    this.pushSpectrum();
  }

  pushSpectrum() {
    if (!this.linked || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if ((this.features & FEAT_MIC) === 0) return;
    const frame = encodeSpectrum(this.spectrumOn, this.spectrumHudOn);
    if (frame) this.ws.send(frame);
  }

  micBandIndex(mod) {
    const bands = { none: 0, sub: 1, bass: 2, lowmid: 3, mid: 4, highmid: 5, presence: 6, brilliance: 7, custom: 8 };
    const key = String(mod?.frequencyBand || "none").toLowerCase();
    return bands[key] ?? 0;
  }

  micTargetIndex(mod) {
    const controller = mod?.target?.controller;
    if (!controller?.object || !controller.property) return 0;
    const objects = new Map();
    indexTree(this.ui?.main?.simParams, "", objects);
    indexTree(this.ui?.gridUi?.uiGridParams, "", objects);
    const prefix = objects.get(controller.object);
    if (prefix === undefined) return 0;
    const path = prefix ? `${prefix}.${controller.property}` : controller.property;
    const index = cppByPath[path];
    return index === undefined ? 0 : index;
  }

  // Lab IM-Sensitivity (0.1–10) times the modulator's own 0–5 slider.
  // The board slot stores that product so micApply and capture gain share
  // bands. Spectrum paint uses IM-Sensitivity only, not this product.
  micSlotSensitivity(mod) {
    const master = Number(this.ui?.main?.externalInput?.micForces?.sensitivity);
    const masterGain = master > 0 ? master : 1;
    const local = Number(mod?.sensitivity) || 0;
    const product = local * masterGain;
    if (product < 0) return 0;
    if (product > 50) return 50;
    return product;
  }

  // Two board slots. On when a modulator is present with sensitivity above
  // zero. A target is optional — capture / spectrum can run without one.
  pushMicSlots(modulators) {
    if (!this.linked || !this.mask || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const list = Array.isArray(modulators) ? modulators : [];
    const entries = [];
    for (let slot = 0; slot < 2; slot++) {
      const mod = list[slot];
      const base = 191 + slot * 9;
      const sens = mod ? this.micSlotSensitivity(mod) : 0;
      const on = !!mod && sens > 0;
      const fields = on
        ? [1, this.micTargetIndex(mod), this.micBandIndex(mod), sens, Number(mod.attack) || 0, Number(mod.release) || 0, Number(mod.threshold) || 0, Number(mod.min) || 0, Number(mod.max) || 1]
        : [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let field = 0; field < fields.length; field++) {
        const index = base + field;
        if (!maskHas(this.mask, index)) continue;
        entries.push({ index, value: fields[field] });
      }
      const centerIndex = 210 + slot * 2;
      const widthIndex = centerIndex + 1;
      if (on && maskHas(this.mask, centerIndex))
        entries.push({ index: centerIndex, value: Number(mod.customFreq) || 1000 });
      if (on && maskHas(this.mask, widthIndex))
        entries.push({ index: widthIndex, value: Number(mod.customWidth) || 100 });
      const envelopes = { follow: 0, pulse: 1 };
      const hits = { rise: 0, "peak-hold": 1, lock: 2 };
      const envelopeIndex = 215 + slot * 2;
      const hitIndex = envelopeIndex + 1;
      if (on && maskHas(this.mask, envelopeIndex)) {
        const key = String(mod.envelope || "Follow").toLowerCase();
        entries.push({ index: envelopeIndex, value: envelopes[key] ?? 0 });
      }
      if (on && maskHas(this.mask, hitIndex)) {
        const key = String(mod.hit || "Rise").toLowerCase();
        entries.push({ index: hitIndex, value: hits[key] ?? 0 });
      }
      const fallIndex = 236 + slot;
      if (on && maskHas(this.mask, fallIndex))
        entries.push({ index: fallIndex, value: Number(mod.fallThreshold) || 0 });
      const steps = { forward: 0, backward: 1, loop: 2, random: 3 };
      const stepIndex = 240 + slot;
      if (on && maskHas(this.mask, stepIndex)) {
        const key = String(mod.step || "forward").toLowerCase();
        entries.push({ index: stepIndex, value: steps[key] ?? 0 });
      }
    }
    const imSens = Number(this.ui?.main?.externalInput?.micForces?.sensitivity);
    const imSmooth = Number(this.ui?.main?.externalInput?.micForces?.smoothing);
    if (maskHas(this.mask, 238))
      entries.push({ index: 238, value: imSens > 0 ? imSens : 1 });
    if (maskHas(this.mask, 239))
      entries.push({ index: 239, value: Number.isFinite(imSmooth) ? imSmooth : 0.8 });
    const frame = entries.length ? encodeEntries(0x01, entries) : null;
    if (frame) this.ws.send(frame);
  }

  onControl(paramPath, value) {
    if (!this.linked || this.suppress || this.bulkSilent || !paramPath) return;
    // R Size is a one-shot pulse. The board owns the radius buffer.
    if (paramPath === "gravity.rSize") {
      this.sendIndex(83, 1);
      return;
    }
    if (
      paramPath === "turbulence.patternStyle" ||
      paramPath === "turbulence.splineFile" ||
      paramPath === "turbulence.splineMode"
    ) {
      const style = String(
        paramPath === "turbulence.patternStyle"
          ? value
          : this.ui?.main?.simParams?.turbulence?.patternStyle || ""
      ).toLowerCase();
      if (style !== "spline") {
        // Drop in-flight SELECT/PUT retries so a stale spline ACK cannot pin the
        // board after the lab already moved to a noise pattern.
        this.cancelSplineSync();
      } else {
        this.queueSplineEnsure();
      }
    }
    // Live IMU gravity is streamed back. Do not SET 80/81 over the board reading.
    if (
      this.imuDriving &&
      (paramPath === "gravity.directionX" || paramPath === "gravity.directionY")
    ) {
      return;
    }
    // Board mic writes these targets from the onboard capture. Lab PC audio
    // must not SET them over serial.
    if (this.boardOwnsMicTarget(paramPath)) return;
    const index = cppByPath[paramPath];
    if (index === undefined || !maskHas(this.mask, index)) return;
    const encoded = this.clamp(paramPath, encodeControl(paramPath, value));
    if (encoded === undefined) {
      console.warn(`[board] skip ${paramPath} (encode failed)`, value);
      return;
    }
    // Do not cancel the hello snapshot here. Batches re-read live values, so a
    // late pack cannot pin an old turbPatternStyle, and aborting left Rot /
    // blur / phase / style at boot defaults whenever any slider moved early.
    const frame = encodeEntries(0x01, [{ index, value: encoded }]);
    if (frame && this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(frame);
  }

  // Board-perf buttons send by registry index. Not lab simParams.
  sendIndex(index, value) {
    if (!this.linked || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (!this.mask || !maskHas(this.mask, index)) {
      console.warn(`[board] perf index ${index} not in hello mask (reflash board?)`);
      return;
    }
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    const frame = encodeEntries(0x01, [{ index, value: n }]);
    if (frame) this.ws.send(frame);
  }

  // High-N connect defaults — same table as Com → Board perf button labels.
  pushBoardPerfDefaults() {
    const entries = Object.entries(BOARD_PERF_INDEX_BY_KEY)
      .map(([key, index]) => ({ index, value: BOARD_PERF_DEFAULTS[key] }))
      .filter((e) => this.mask && maskHas(this.mask, e.index) && Number.isFinite(e.value));
    if (!entries.length || !this.linked || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Optimistic label sync so the folder matches the SET even if VALUES is
    // delayed behind the hello snapshot drip.
    eventBus.emit("boardPerfGates", Object.fromEntries(entries.map((e) => [BOARD_PERF_KEY_BY_INDEX[e.index], e.value])));
    const frame = encodeEntries(0x01, entries);
    if (frame) this.ws.send(frame);
  }

  applyBoardPerfAck(entries) {
    if (!entries?.length) return;
    const patch = {};
    for (const entry of entries) {
      const key = BOARD_PERF_KEY_BY_INDEX[entry.index];
      if (!key) continue;
      const n = Number(entry.value);
      if (!Number.isFinite(n)) continue;
      patch[key] = n;
    }
    if (Object.keys(patch).length) eventBus.emit("boardPerfGates", patch);
  }

  splineModeCode(mode) {
    const key = String(mode || "fill").toLowerCase();
    return SPLINE_MODE[key] ?? 1;
  }

  clearSplineBusy() {
    this.splineBusy = false;
    if (this.splineBusyTimer) {
      clearTimeout(this.splineBusyTimer);
      this.splineBusyTimer = null;
    }
  }

  cancelSplineSync() {
    this.splinePending = null;
    this.splineEnsureAfterSnapshot = false;
    this.splineFailTries = 0;
    this.clearSplineBusy();
  }

  armSplineBusy() {
    this.splineBusy = true;
    if (this.splineBusyTimer) clearTimeout(this.splineBusyTimer);
    // ACK can be lost when [perf] text / snapshot SETs share the UART.
    // One delayed retry against the *live* lab stem (not a stale pending style).
    this.splineBusyTimer = setTimeout(() => {
      this.splineBusyTimer = null;
      this.splineBusy = false;
      this.splinePending = null;
      this.queueSplineEnsure();
    }, 2500);
  }

  flushSplinePending() {
    const pending = this.splinePending;
    if (!pending || this.splineBusy) return;
    this.splinePending = null;
    // Always re-read the lab — pending.style can be stale after a pattern change.
    this.ensureSplineFromLab();
  }

  // Hello snapshot and preset dump drip SETs every 40ms. SELECT/PUT must wait.
  queueSplineEnsure() {
    if (!this.linked) return;
    const style = String(this.ui?.main?.simParams?.turbulence?.patternStyle || "").toLowerCase();
    if (style !== "spline") {
      this.cancelSplineSync();
      return;
    }
    if (this.snapshotTimer) {
      this.splineEnsureAfterSnapshot = true;
      return;
    }
    this.ensureSplineFromLab();
  }

  ensureSplineFromLab() {
    const turb = this.ui?.main?.simParams?.turbulence;
    if (!turb) return;
    const style = String(turb.patternStyle || "").toLowerCase();
    if (style !== "spline") {
      this.cancelSplineSync();
      return;
    }
    const file = turb.splineFile || this.ui?.main?.turbulenceField?.splineFile || "";
    this.ensureSpline(file, this.splineModeCode(turb.splineMode), style);
  }

  failSplineEnsure(reason) {
    if (reason) console.warn("[board] ensureSpline failed", reason);
    this.splinePending = null;
    this.clearSplineBusy();
    this.splineFailTries = (this.splineFailTries || 0) + 1;
    if (this.splineFailTries > 3) return;
    // Deferred live retry — never flushPending here (that tight-looped on PUT errors).
    setTimeout(() => this.queueSplineEnsure(), 500);
  }

  async ensureSpline(fileOrStem, mode, patternStyle) {
    if (!this.linked) return;
    if ((this.features & FEAT_SPLINE) === 0) return;
    const style = String(patternStyle || "").toLowerCase();
    if (style !== "spline") {
      this.cancelSplineSync();
      return;
    }
    const stem = splineStem(String(fileOrStem || "").replace(/^.*[\\/]/, ""));
    if (!stem) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    if (this.snapshotTimer) {
      this.splineEnsureAfterSnapshot = true;
      this.splinePending = { file: fileOrStem, mode, style };
      return;
    }

    if (this.splineBusy) {
      this.splinePending = { file: fileOrStem, mode, style };
      return;
    }

    const hash = stemHash(stem);
    if (this.splineHashes.has(hash)) {
      // Keep a retry copy: SELECT used to fire-and-forget, so a lost ACK left
      // the board on an empty buffer (flat Size) with no follow-up PUT.
      this.splinePending = { file: fileOrStem, mode, style };
      this.armSplineBusy();
      const frame = encodeSplineSelect(stem, mode);
      if (frame) this.ws.send(frame);
      return;
    }

    this.armSplineBusy();
    try {
      const contours = await loadSplineContoursLowres(presetFlags.storeOrigin, stem);
      // Lab may have left spline while contours were fetching.
      const liveStyle = String(this.ui?.main?.simParams?.turbulence?.patternStyle || "").toLowerCase();
      if (liveStyle !== "spline") {
        this.cancelSplineSync();
        return;
      }
      // packSplineContours wants array points; normalizeContours uses {x,y}.
      const asArrays = contours.map((c) => ({
        closed: c.closed,
        evenodd: c.evenodd,
        points: c.points.map((p) => (Array.isArray(p) ? p : [p.x, p.y])),
      }));
      const built = packSplineContours(asArrays, mode, 256);
      if (!built) {
        this.failSplineEnsure("pack failed");
        return;
      }
      const frames = chunkSplinePut(stem, mode, built.pack);
      if (!frames) {
        this.failSplineEnsure("chunk failed");
        return;
      }
      // Same retry copy as SELECT — multi-chunk PUT is easy to lose mid-drip.
      this.splinePending = { file: fileOrStem, mode, style };
      for (const frame of frames) this.ws.send(frame);
      // SELECT after PUT so mode/stem stick even if PUT already applied.
      const select = encodeSplineSelect(stem, mode);
      if (select) this.ws.send(select);
    } catch (err) {
      this.failSplineEnsure(err);
    }
  }

  readPath(path) {
    if (path === "turbulence.patternStyle") {
      const fromParams = dig(this.ui?.main?.simParams, path);
      const live = this.ui?.main?.turbulenceField?.patternStyle;
      // Prefer simParams (panel binding). Fall back to the live field when the
      // param is missing; field alone used to stay on Checkerboard after waves.
      return fromParams ?? live;
    }
    // T-Offset lives on the field only; simParams.turbulence has no copy.
    if (path === "turbulence.patternOffsetX") {
      return this.ui?.main?.turbulenceField?.patternOffsetX;
    }
    if (path === "turbulence.patternOffsetY") {
      return this.ui?.main?.turbulenceField?.patternOffsetY;
    }
    return dig(this.ui?.main?.simParams, path) ?? dig(this.ui?.gridUi?.uiGridParams, path);
  }

  stopSnapshot() {
    this.snapshotGen = (this.snapshotGen || 0) + 1;
    if (!this.snapshotTimer) return;
    clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
  }

  // Rows that must match the lab on connect before the drip finishes.
  // Class/Mode/theme were late in Object.entries; P-Count sat behind boundary/
  // collision/gravity/gridSpecs after the priority sort. Size + T-Size B/W
  // paint the disks — same early push so a late drip cannot leave boot radii.
  priorityPaths() {
    return [
      "rendering.outputClass",
      "rendering.cellMode",
      "rendering.liquid",
      "rendering.melt",
      "rendering.liquidDiv",
      "rendering.liquidExpand",
      "simulation.particleCount",
      "simulation.particleRadius",
      "turbulence.affectScale",
      "turbulence.scaleField",
      "turbulence.minScale",
      "turbulence.maxScale",
      "turbulence.sizeSmooth",
      "turbulence.patternStyle",
      "colors.gradientPreset",
      "colors.gradientInvert",
      "colors.gridBackgroundColor",
      "rendering.maxDensity",
      "particleRenderer.opacity",
    ];
  }

  pushPriorityParams() {
    if (!this.linked || !this.mask || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const entries = [];
    for (const path of this.priorityPaths()) {
      const index = cppByPath[path];
      if (index === undefined || !maskHas(this.mask, index)) continue;
      const encoded = this.clamp(path, encodeControl(path, this.readPath(path)));
      if (encoded === undefined) {
        console.warn(`[board] priority skip ${path} (encode failed)`, this.readPath(path));
        continue;
      }
      entries.push({ index, value: encoded });
    }
    if (!entries.length) return;
    const frame = encodeEntries(0x01, entries);
    if (frame) this.ws.send(frame);
  }

  pushSnapshot() {
    this.stopSnapshot();
    const priorityIndex = new Set(
      this.priorityPaths()
        .map((path) => cppByPath[path])
        .filter((index) => index !== undefined)
    );
    const paths = Object.entries(cppByPath)
      .filter(([path, index]) => maskHas(this.mask, index) && !path.startsWith("boardPerf."))
      .filter(([path]) => !(this.imuDriving && (path === "gravity.directionX" || path === "gravity.directionY")))
      // Same values as pushPriorityParams — send those rows first in the drip too.
      .sort(([pathA, indexA], [pathB, indexB]) => {
        const a = priorityIndex.has(indexA) ? 0 : 1;
        const b = priorityIndex.has(indexB) ? 0 : 1;
        if (a !== b) return a - b;
        return pathA.localeCompare(pathB);
      });
    // Generation so a replaced snapshot cannot keep sending.
    const gen = (this.snapshotGen = (this.snapshotGen || 0) + 1);
    const sendAt = (offset) => {
      if (!this.linked || gen !== this.snapshotGen) {
        this.snapshotTimer = null;
        return;
      }
      if (offset >= paths.length) {
        this.snapshotTimer = null;
        // One more Class/Mode push after the drip — catalog/spline may have
        // contended for the wire while the early priority frame was in flight.
        this.pushPriorityParams();
        this.pushMicFromUi();
        this.pushSpectrum();
        if (this.splineEnsureAfterSnapshot) {
          this.splineEnsureAfterSnapshot = false;
          this.ensureSplineFromLab();
        }
        return;
      }
      // Re-read at send time. Pre-baking let a late 109=0 overwrite waves.
      const entries = [];
      for (let i = offset; i < Math.min(offset + 8, paths.length); i++) {
        const [path, index] = paths[i];
        const encoded = this.clamp(path, encodeControl(path, this.readPath(path)));
        if (encoded === undefined) continue;
        entries.push({ index, value: encoded });
      }
      const frame = encodeEntries(0x01, entries);
      if (frame && this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(frame);
      this.snapshotTimer = setTimeout(() => sendAt(offset + 8), 40);
    };
    sendAt(0);
  }

  applyHardwareScreen(hello) {
    const w = hello.width | 0;
    const h = hello.height | 0;
    if (w < 1 || h < 1 || !this.ui) return;
    const screen = this.ui.gridUi?.uiGridParams?.screen;
    if (screen) {
      screen.width = w;
      screen.height = h;
    }
    eventBus.emit("gridChanged", { paramPath: "screen.width", value: w });
    eventBus.emit("gridChanged", { paramPath: "screen.height", value: h });
    this.ui.gridUi?.screenRezControllerWidth?.updateDisplay();
    this.ui.gridUi?.screenRezControllerHeight?.updateDisplay();
  }

  clamp(path, value) {
    if (value === undefined) return undefined;
    if (path === "simulation.particleCount") return Math.min(value, this.maxParticles);
    if (path === "gridSpecs.targetCellCount") return Math.min(value, this.maxPoints);
    return value;
  }

  applyAck(entries) {
    if (!this.ui) return;
    const byIndex = new Map(Object.entries(cppByPath).map(([path, index]) => [index, path]));
    this.suppress = true;
    try {
      for (const entry of entries) {
        const path = byIndex.get(entry.index);
        // Board-perf rows are mirrored via applyBoardPerfAck, not simParams.
        if (!path || path.startsWith("boardPerf.")) continue;
        this.writeBack(path, entry.value);
      }
      if (entries.some((entry) => entry.index === 80 || entry.index === 81)) {
        const simParams = this.ui.main?.simParams;
        if (simParams) eventBus.emit("simParamsUpdated", { simParams });
        if (this.imuDriving) this.showBoardAccel();
      }
    } finally {
      this.suppress = false;
    }
  }

  writeBack(path, value) {
    const decoded = decodeControl(path, value);
    if (path === "turbulence.patternStyle" && typeof decoded === "string") {
      if (this.ui.main?.simParams?.turbulence) {
        this.ui.main.simParams.turbulence.patternStyle = decoded;
      }
      if (this.ui.main?.turbulenceField) {
        this.ui.main.turbulenceField.patternStyle = decoded;
      }
    }
    const roots = [this.ui.main?.simParams, this.ui.gridUi?.uiGridParams];
    for (const root of roots) {
      if (!root) continue;
      const keys = path.split(".");
      let cursor = root;
      for (let i = 0; i < keys.length - 1; i++) {
        cursor = cursor?.[keys[i]];
      }
      if (cursor && typeof cursor === "object" && keys[keys.length - 1] in cursor) {
        const key = keys[keys.length - 1];
        const current = cursor[key];
        if (typeof current === "boolean") cursor[key] = value !== 0;
        else if (typeof current === "number") cursor[key] = value;
        else if (typeof current === "string" && decoded !== undefined) cursor[key] = decoded;
      }
    }
    if (
      path === "turbulence.affectPosition" ||
      path === "turbulence.affectPopulate" ||
      path === "turbulence.affectScale" ||
      path === "turbulence.scaleField"
    ) {
      const turb = this.ui.main?.simParams?.turbulence;
      const turbUi = this.ui.turbulenceUi;
      if (turb && turbUi) {
        turbUi.positionButton?.classList.toggle("active", !!turb.affectPosition);
        turbUi.populateButton?.classList.toggle("active", !!turb.affectPopulate);
        turbUi.scaleButton?.classList.toggle("active", !!turb.affectScale);
        turbUi.fieldButton?.classList.toggle("active", !!turb.scaleField);
        turbUi.syncAffectVisibility?.();
      }
    }
    if (
      path === "collision.contactDampEnabled" ||
      path === "collision.corrCapEnabled" ||
      path === "collision.gravitySinkEnabled"
    ) {
      this.ui.collisionUi?.updateControllerDisplays?.();
    }
    if (path === "gravity.mode" && this.ui.main?.ps?.gravity) {
      this.ui.main.ps.gravity.setMode?.(this.ui.main.simParams?.gravity?.mode);
    }
    if (path === "organic.behavior") {
      this.ui.organicUi?.updateOrganicFolders?.(decoded);
    }
    const objects = new Map();
    indexTree(this.ui.main?.simParams, "", objects);
    indexTree(this.ui.gridUi?.uiGridParams, "", objects);
    const panels = this.panels();
    for (const panel of panels) {
      eachController(panel.gui, (controller) => {
        const prefix = objects.get(controller.object);
        if (prefix === undefined) return;
        const controllerPath = prefix ? `${prefix}.${controller.property}` : controller.property;
        if (controllerPath === path) controller.updateDisplay();
      });
    }
  }

  panels() {
    const ui = this.ui;
    if (!ui) return [];
    return [
      { gui: ui.paramUi?.gui },
      { gui: ui.particleUi?.gui },
      { gui: ui.collisionUi?.gui },
      { gui: ui.gravityUi?.gui },
      { gui: ui.boundaryUi?.gui },
      { gui: ui.turbulenceUi?.gui },
      { gui: ui.gridUi?.gui },
      { gui: ui.pulseModUi?.gui, feature: FEAT_PULSE },
      { gui: ui.inputModUi?.gui, feature: FEAT_MIC },
      { gui: ui.organicUi?.gui, feature: FEAT_ORGANIC },
      { gui: ui.voronoiUi?.gui, feature: FEAT_VORONOI },
    ];
  }

  applyMask() {
    this.restore();
    const objects = new Map();
    indexTree(this.ui?.main?.simParams, "", objects);
    indexTree(this.ui?.gridUi?.uiGridParams, "", objects);
    for (const panel of this.panels()) {
      const featureOff = panel.feature !== undefined && (this.features & panel.feature) === 0;
      eachController(panel.gui, (controller) => {
        if (controller.object === this.state) return;
        if (featureOff) {
          this.lock(controller);
          return;
        }
        const prefix = objects.get(controller.object);
        if (prefix === undefined) return;
        const path = prefix ? `${prefix}.${controller.property}` : controller.property;
        const index = cppByPath[path];
        if (index === undefined) {
          // Mode rides SPLINE_SELECT/PUT, not a SET index.
          if (path === "turbulence.splineMode" && (this.features & FEAT_SPLINE) !== 0) return;
          if (panel.feature !== undefined) return;
          this.lock(controller);
          return;
        }
        if (!maskHas(this.mask, index)) this.lock(controller);
      });
    }
  }

  lock(controller) {
    controller.disable?.();
    controller.domElement?.classList.add("board-locked");
    this.locked.push(controller);
  }

  restore() {
    for (const controller of this.locked) {
      controller.enable?.();
      controller.domElement?.classList.remove("board-locked");
    }
    this.locked = [];
  }

  boardImuLinked() {
    return this.linked && (this.features & FEAT_IMU) !== 0;
  }

  calibrateImu() {
    if (!this.boardImuLinked()) return;
    // Board averages the current pose and treats that X/Y as flat zero.
    this.sendIndex(133, 1);
  }

  syncImu({ keepGravity = false } = {}) {
    const imu = this.ui?.main?.imuForces;
    const want = this.boardImuLinked() && !!imu?.enabled;
    const wasDriving = this.imuDriving;
    this.imuDriving = want;
    if (imu) imu.boardDrive = want;
    if (!this.boardImuLinked()) {
      return;
    }
    const sens = Number(this.ui?.inputsUi?.accelSensitivity);
    this.sendIndex(130, Number.isFinite(sens) ? sens : 1);
    this.sendIndex(132, want ? 1 : 0);
    // User IMU-off zeros gravity. Preset apply already wrote the preset G-X/G-Y.
    if (!want && wasDriving && !keepGravity && !this.bulkSilent) this.zeroImuGravity();
  }

  zeroImuGravity() {
    const g = this.ui?.main?.simParams?.gravity;
    if (g) {
      g.directionX = 0;
      g.directionY = 0;
    }
    const gravityUi = this.ui?.gravityUi;
    gravityUi?.gravityXController?.setValue?.(0);
    gravityUi?.gravityYController?.setValue?.(0);
    if (this.ui?.main?.simParams) {
      eventBus.emit("simParamsUpdated", { simParams: this.ui.main.simParams });
    }
    if (this.linked && this.mask) {
      if (maskHas(this.mask, 80)) this.sendIndex(80, 0);
      if (maskHas(this.mask, 81)) this.sendIndex(81, 0);
    }
  }

  showBoardAccel() {
    const imu = this.ui?.main?.imuForces?.imuData;
    const g = this.ui?.main?.simParams?.gravity;
    if (!imu || !g) return;
    const sens = Number(this.ui?.inputsUi?.accelSensitivity) || 1;
    imu.accelX = (Number(g.directionX) || 0) / sens;
    imu.accelY = (Number(g.directionY) || 0) / sens;
  }

  disconnect() {
    if (this.snapshotTimer) {
      clearTimeout(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    this.pendingOpen = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "close" }));
    }
    this.finishDisconnect("Idle");
  }

  finishDisconnect(status) {
    const wasLinked = this.linked;
    this.linked = false;
    this.mask = null;
    this.splineHashes = new Set();
    this.cancelSplineSync();
    if (this.imuDriving) {
      this.imuDriving = false;
      if (this.ui?.main?.imuForces) this.ui.main.imuForces.boardDrive = false;
      this.zeroImuGravity();
    }
    this.restore();
    this.connectCtrl?.name("Connect");
    this.setLoad("");
    this.setStatus(status);
    if (wasLinked) eventBus.emit("boardLinkChanged", { linked: false });
  }
}

export const boardLink = new BoardLink();
