import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contourDocument, flattenSvg, splineStem } from "../src/splines/spline_loader.js";
import { pngFromGray } from "../src/splines/spline_png.js";
import { rasterSilhouette, THUMB_SIZE } from "../src/splines/spline_raster.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../store/splines");

const names = readdirSync(root).filter((name) => name.toLowerCase().endsWith(".svg")).sort();
mkdirSync(join(root, "contours"), { recursive: true });
mkdirSync(join(root, "thumbnails"), { recursive: true });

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
  const png = pngFromGray(rasterSilhouette(contours, THUMB_SIZE), THUMB_SIZE);
  writeFileSync(join(root, "thumbnails", `${stem}.png`), png);
  console.log(`${name}  ${contours.length} contours`);
}

if (failed) process.exit(1);
