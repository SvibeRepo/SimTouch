import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { contourDocument, flattenSvg, normalizeContours, packSpline } from "./spline_loader.js";
import { coerceSplineEntry } from "./spline_library.js";
import { pngDataUrl, pngFromGray } from "./spline_png.js";
import { rasterSilhouette } from "./spline_raster.js";

test("packSpline writes mode, count, and points", () => {
  const packed = packSpline("along", [{
    closed: true,
    points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }],
  }]);
  assert.deepEqual(packed, [2, 1, 2, 1, 0.2, 0.2, 0.8, 0.2]);
});

test("adidas stripes are separate closed shapes with no span across the logo", () => {
  const stripes = flattenSvg(readFileSync(new URL("../../store/splines/adidas1.svg", import.meta.url), "utf8"));
  const bars = flattenSvg(readFileSync(new URL("../../store/splines/adidas2.svg", import.meta.url), "utf8"));
  assert.equal(stripes.length, 3);
  assert.equal(bars.length, 8);
  for (const contour of [...stripes, ...bars]) {
    assert.equal(contour.closed, true);
    assert.equal(contour.evenodd, true);
    assert.ok(contour.points.length >= 3);
  }
});

test("circle.svg flattens to one closed contour without a DOM", () => {
  const contours = flattenSvg(readFileSync(new URL("../../store/splines/circle.svg", import.meta.url), "utf8"));
  assert.equal(contours.length, 1);
  assert.equal(contours[0].closed, true);
  assert.equal(contours[0].points.length, 48);
  const right = contours[0].points[0];
  assert.ok(Math.abs(right.x - 1) < 1e-4);
  assert.ok(Math.abs(right.y - 0.5) < 1e-4);
});

test("bake writes contour points and a 76px PNG", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="20,20 80,20 80,80 20,80"/></svg>`;
  const doc = contourDocument("box.svg", flattenSvg(svg));
  assert.equal(doc.source, "box.svg");
  assert.equal(doc.contours.length, 1);
  assert.ok(Math.abs(doc.contours[0].points[0][0] - 0.2) < 1e-4);
  assert.ok(Math.abs(doc.contours[0].points[0][1] - 0.8) < 1e-4);
  const png = pngFromGray(rasterSilhouette(normalizeContours(doc.contours)), 76);
  assert.equal(png.readUInt32BE(16), 76);
  assert.equal(png.readUInt32BE(20), 76);
});

test("an SVG library string becomes contours and a thumbnail once", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="20,20 80,20 80,80 20,80"/></svg>`;
  let built = 0;
  const thumbnailFor = (contours) => {
    built += 1;
    return pngDataUrl(pngFromGray(rasterSilhouette(contours), 76));
  };
  const first = coerceSplineEntry(svg, thumbnailFor);
  assert.equal(built, 1);
  assert.equal(first.converted, true);
  assert.equal(first.contours.length, 1);
  assert.ok(first.thumbnail.startsWith("data:image/png;base64,"));
  const stored = {
    contours: first.contours.map((contour) => ({
      closed: contour.closed,
      evenodd: contour.evenodd,
      points: contour.points.map((point) => [point.x, point.y]),
    })),
    thumbnail: first.thumbnail,
  };
  const second = coerceSplineEntry(stored, () => {
    throw new Error("flattened");
  });
  assert.equal(second.converted, false);
  assert.equal(second.thumbnail, first.thumbnail);
  assert.equal(second.contours[0].points.length, 4);
});

test("a clip rect inside defs is not the drawn contour", () => {
  const triforce = flattenSvg(readFileSync(new URL("../../store/splines/zelda.svg", import.meta.url), "utf8"));
  const eye = flattenSvg(readFileSync(new URL("../../store/splines/zelda_eye.svg", import.meta.url), "utf8"));
  assert.equal(triforce.length, 3);
  assert.ok(eye.length >= 4);
  const coversFrame = (contour) => {
    const xs = contour.points.map((point) => point.x);
    const ys = contour.points.map((point) => point.y);
    return Math.max(...xs) - Math.min(...xs) > 0.95 && Math.max(...ys) - Math.min(...ys) > 0.95;
  };
  for (const contour of [...triforce, ...eye]) {
    assert.equal(contour.closed, true);
    assert.equal(coversFrame(contour), false);
  }
});

test("flattenSvg flips y inside the viewBox", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="20,20 80,20 80,80 20,80"/></svg>`;
  const contours = flattenSvg(svg);
  assert.equal(contours.length, 1);
  assert.equal(contours[0].closed, true);
  const top = contours[0].points[0];
  assert.ok(Math.abs(top.x - 0.2) < 1e-4);
  assert.ok(Math.abs(top.y - 0.8) < 1e-4, "svg y 20 of 100 becomes pattern y 0.8");
});
