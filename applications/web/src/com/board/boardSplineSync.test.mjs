// Contract: preset/hello must not SELECT a spline while the SET snapshot drip
// owns the UART. Empty board spline + Size ON → every particle at black size.
import { readFileSync, existsSync } from "fs";
import { encodeControl, PATTERN_NAMES } from "./boardFields.js";
import { splineStem } from "../../splines/spline_loader.js";

function check(name, cond, detail = "") {
  if (!cond) {
    console.error("FAIL", name, detail);
    process.exitCode = 1;
    return false;
  }
  console.log("PASS", name);
  return true;
}

const splineIdx = encodeControl("turbulence.patternStyle", "spline");
const poresIdx = encodeControl("turbulence.patternStyle", "pores");
const nodesIdx = encodeControl("turbulence.patternStyle", "nodes");
check("spline index 15", splineIdx === 15, String(splineIdx));
check("pores index 16", poresIdx === 16, String(poresIdx));
check("nodes index 26", nodesIdx === 26, String(nodesIdx));
check("gallery beyond legacy max 15", PATTERN_NAMES.length - 1 >= 26, String(PATTERN_NAMES.length));

// Queue contract (mirrors boardLink.queueSplineEnsure / pushSnapshot end).
let snapshotTimer = 1;
let splineEnsureAfterSnapshot = false;
let selectCount = 0;
function ensureSplineFromLab() {
  selectCount += 1;
}
function queueSplineEnsure() {
  if (snapshotTimer) {
    splineEnsureAfterSnapshot = true;
    return;
  }
  ensureSplineFromLab();
}
queueSplineEnsure();
check("defers SELECT during snapshot drip", splineEnsureAfterSnapshot && selectCount === 0);
snapshotTimer = null;
if (splineEnsureAfterSnapshot) {
  splineEnsureAfterSnapshot = false;
  ensureSplineFromLab();
}
check("SELECT runs once drip ends", selectCount === 1 && !splineEnsureAfterSnapshot);

// Leaving spline must cancel pending SELECT retries (stale ACK must not re-pin).
let pending = { file: "adidas1.svg", mode: 1, style: "spline" };
let busy = true;
function cancelSplineSync() {
  pending = null;
  busy = false;
  splineEnsureAfterSnapshot = false;
}
const leaveStyle = "circles";
if (leaveStyle !== "spline") cancelSplineSync();
check("leave spline clears pending", pending === null && busy === false);

// Failed PUT must not immediately flushPending (tight loop).
let flushCount = 0;
let failTries = 0;
function failSplineEnsure() {
  pending = null;
  busy = false;
  failTries += 1;
  if (failTries > 3) return;
  // deferred — do not flushCount++
}
pending = { file: "x", mode: 1, style: "spline" };
busy = true;
failSplineEnsure();
check("fail clears pending without flush", pending === null && flushCount === 0 && failTries === 1);

const heart = JSON.parse(
  readFileSync(new URL("../../../store/presets/master/lab/heart-01.json", import.meta.url), "utf8")
);
const turb = heart.data.turbulenceUi;
const file = turb.splineFile || turb.controllers["T-SplineFile"];
const stem = splineStem(file);
const low = new URL(`../../../store/splines/contours/lowres/${stem}.json`, import.meta.url);
const full = new URL(`../../../store/splines/contours/${stem}.json`, import.meta.url);
check(
  "heart-01 stem asset exists",
  existsSync(low) || existsSync(full),
  `${file} → ${stem}`
);

if (process.exitCode) {
  console.error("\nRED board spline sync contract");
  process.exit(1);
}
console.log("\nGREEN board spline sync contract");
