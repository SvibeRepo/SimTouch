import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contourDocument, flattenSvg, splineStem } from "../src/splines/spline_loader.js";
import { pngFromGray } from "../src/splines/spline_png.js";
import { rasterSilhouette, THUMB_SIZE } from "../src/splines/spline_raster.js";

const LOWRES_MAX_POINTS = 256;
const LOWRES_MAX_CONTOURS = 16;

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../store/splines");
const cppLowres = join(here, "../../../engines/cpp/data/splines/lowres");

function pointCount(contours) {
  return contours.reduce((n, c) => n + (c.points?.length || 0), 0);
}

function distPointSeg(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const ab2 = abx * abx + aby * aby;
  if (ab2 <= 1e-12) {
    const dx = p[0] - a[0];
    const dy = p[1] - a[1];
    return Math.hypot(dx, dy);
  }
  let t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / ab2;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t));
}

function douglasPeucker(points, eps) {
  if (points.length <= 2) return points.slice();
  let maxD = 0;
  let maxI = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = distPointSeg(points[i], first, last);
    if (d > maxD) {
      maxD = d;
      maxI = i;
    }
  }
  if (maxD <= eps) return [first, last];
  const left = douglasPeucker(points.slice(0, maxI + 1), eps);
  const right = douglasPeucker(points.slice(maxI), eps);
  return left.slice(0, -1).concat(right);
}

function stridePoints(points, keep) {
  if (points.length <= keep) return points.slice();
  if (keep < 2) return [points[0], points[points.length - 1]];
  const out = [];
  for (let i = 0; i < keep; i++) {
    const idx = Math.round((i * (points.length - 1)) / (keep - 1));
    out.push(points[idx]);
  }
  return out;
}

function decimateContour(contour, budget) {
  let pts = contour.points.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]));
  if (pts.length <= budget) {
    return { ...contour, points: pts };
  }
  let eps = 0.001;
  for (let pass = 0; pass < 12 && pts.length > budget; pass++) {
    pts = douglasPeucker(pts, eps);
    eps *= 1.6;
  }
  if (pts.length > budget) pts = stridePoints(pts, budget);
  if (pts.length < 2) pts = contour.points.slice(0, 2).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]));
  return { closed: !!contour.closed, evenodd: !!contour.evenodd, points: pts };
}

export function decimateContours(contours, maxPoints = LOWRES_MAX_POINTS, maxContours = LOWRES_MAX_CONTOURS) {
  let list = contours.slice(0, maxContours).map((c) => ({
    closed: !!c.closed,
    evenodd: !!c.evenodd,
    points: (c.points || []).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y])),
  }));
  list = list.filter((c) => c.points.length >= 2);
  if (!list.length) return [];

  let total = pointCount(list);
  if (total <= maxPoints) return list;

  // Proportional budgets, at least 2 points per contour.
  const weights = list.map((c) => c.points.length);
  const sum = weights.reduce((a, b) => a + b, 0);
  const budgets = weights.map((w) => Math.max(2, Math.floor((maxPoints * w) / sum)));
  let used = budgets.reduce((a, b) => a + b, 0);
  while (used > maxPoints) {
    let i = budgets.findIndex((b, idx) => b > 2 && budgets[idx] === Math.max(...budgets));
    if (i < 0) break;
    budgets[i]--;
    used--;
  }
  while (used < maxPoints) {
    let i = 0;
    for (let j = 1; j < budgets.length; j++) {
      if (budgets[j] < list[j].points.length && budgets[j] >= budgets[i]) i = j;
    }
    if (budgets[i] >= list[i].points.length) break;
    budgets[i]++;
    used++;
  }

  return list.map((c, i) => decimateContour(c, budgets[i]));
}

function main() {
  const names = readdirSync(root).filter((name) => name.toLowerCase().endsWith(".svg")).sort();
  mkdirSync(join(root, "contours"), { recursive: true });
  mkdirSync(join(root, "contours", "lowres"), { recursive: true });
  mkdirSync(join(root, "thumbnails"), { recursive: true });
  mkdirSync(cppLowres, { recursive: true });

  // Refresh the library copy so removed stems do not linger.
  for (const name of readdirSync(cppLowres)) {
    if (name.toLowerCase().endsWith(".json")) rmSync(join(cppLowres, name));
  }

  let failed = false;
  for (const name of names) {
    const svg = readFileSync(join(root, name), "utf8");
    const contours = flattenSvg(svg);
    if (!contours.length) {
      console.error(`no contours in ${name}`);
      failed = true;
      continue;
    }
    const stem = splineStem(name);
    const doc = contourDocument(name, contours);
    writeFileSync(join(root, "contours", `${stem}.json`), JSON.stringify(doc));

    const low = decimateContours(doc.contours, LOWRES_MAX_POINTS, LOWRES_MAX_CONTOURS);
    const lowDoc = { source: name, contours: low };
    const lowJson = JSON.stringify(lowDoc);
    writeFileSync(join(root, "contours", "lowres", `${stem}.json`), lowJson);
    writeFileSync(join(cppLowres, `${stem}.json`), lowJson);

    const png = pngFromGray(rasterSilhouette(contours, THUMB_SIZE), THUMB_SIZE);
    writeFileSync(join(root, "thumbnails", `${stem}.png`), png);
    const pts = pointCount(low);
    console.log(`${name}  ${contours.length} contours  lowres ${pts} pts`);
  }

  if (failed) process.exit(1);
  console.log(`copied lowres -> ${cppLowres}`);
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
