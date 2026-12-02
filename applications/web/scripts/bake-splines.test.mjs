import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decimateContours } from "./bake-splines.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../store/splines/contours");
const doc = JSON.parse(readFileSync(join(root, "brain.json"), "utf8"));
const low = decimateContours(doc.contours, 256, 16);
const pts = low.reduce((n, c) => n + c.points.length, 0);
if (low.length > 16) throw new Error(`too many contours ${low.length}`);
if (pts > 256) throw new Error(`too many points ${pts}`);
if (pts < 2) throw new Error("empty lowres");
console.log(`bake-splines decimate ok (${pts} pts)`);
