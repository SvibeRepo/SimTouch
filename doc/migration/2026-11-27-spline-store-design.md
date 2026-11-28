# Spline store and distance field

Date: 2026-11-27

The lab freezes when a spline is selected. SVG files in `applications/web/store/splines/` are a few kilobytes. The freeze is the first sample of the pattern: JavaScript (`engines/javascript/particles/turbulences/patterns/spline.js`) and Rust (`engines/rust/src/particles/turbulences/patterns/spline.rs`) each walk every outline segment at every cell of a 576×576 distance grid (domain −4..5, 64 cells per unit, 331,776 cells, two full scans per cell). Presets also embed the SVG text in `splineSvg`, so opening a preset flattens that text again.

This change stores the flattened outline and a 76×76 preview next to each SVG, loads those files instead of re-parsing, and replaces the full scan with a linear distance transform. The grid size, the Bands / Fill / Along formulas, and the exact segment query used by tests stay as they are.

## Paths

| Job | JavaScript | Rust | C++ |
| --- | --- | --- | --- |
| Flatten SVG, write contour JSON and thumbnail, serve them | `applications/web` (host) | absent | absent |
| Build and sample the signed-distance and arc grids | `engines/javascript/particles/turbulences/patterns/spline.js` | `engines/rust/src/particles/turbulences/patterns/spline.rs` | later, not this change |

The store, the bake script, and the Spline folder are host-only. No empty Rust or C++ twin for them. The field build stays inside the existing `spline` pattern file on both engines.

## Store layout

Originals stay where they are. Derived files use the SVG stem (`heart.svg` → `heart`).

```
applications/web/store/splines/
  heart.svg
  circle.svg
  contours/heart.json
  contours/circle.json
  thumbnails/heart.png
  thumbnails/circle.png
```

`GET /splines/` keeps listing only `*.svg`. The two subfolders do not appear as splines.

### Contour file

`contours/<stem>.json`:

```json
{
  "source": "heart.svg",
  "contours": [
    {
      "closed": true,
      "evenodd": false,
      "points": [[0.12, 0.84], [0.56, 0.20]]
    }
  ]
}
```

Points are the same normalized coordinates `flattenSvg` already produces (viewBox mapped to 0..1, y flipped). `evenodd` is false when the SVG has no even-odd fill rule. Each contour has at least two points. Order is the flatten order. Mode and frequency are not stored. Bands, Fill, and Along all read this one outline.

### Thumbnail file

`thumbnails/<stem>.png` is 76×76, the noise-preview tile size (`previewSize = 76` in the turbulence panel). White silhouette on black. Closed contours are filled with the contour’s rule (even-odd or nonzero). Open contours are a one-pixel stroke. The thumbnail does not depend on frequency, time, or Look. The live Look stays on the small canvas described below.

PNG, written by the bake script with no new package. The noise tiles are JPEG only because the browser encodes them at runtime.

## Bake

`applications/web/scripts/bake-splines.mjs`, npm script `bake:splines`.

For each `store/splines/*.svg`:

1. Flatten with `flattenSvg`.
2. Write `contours/<stem>.json`.
3. Rasterize the contours into a 76×76 buffer and write `thumbnails/<stem>.png`.

The script exits non-zero and names the file if flatten returns no contour. It is run when an SVG is added or edited, and the JSON and PNG are committed with the SVG. The store server stays read-only. Opening an SVG from disk does not write the store.

`circle.svg` and `ellipse` marks never reach the line parser today (`lineContoursFromSvg` returns null when it sees them, and Node has no `DOMParser`). The loader grows a circle and ellipse branch that emits a closed polyline of 48 points, so the bake and the Node tests flatten every store SVG without a browser. Path, polygon, polyline, rect, and line behavior stays as the current tests describe.

## Store server

`applications/web/src/com/store/storeServer.js` gains two reads, with the same root check as the SVG route:

- `GET /splines/contours/<stem>.json` → `application/json`
- `GET /splines/thumbnails/<stem>.png` → `image/png`

`<stem>` is a single path segment, the SVG basename without `.svg`. Anything else under `/splines/` is 404.

## Lab load

Processed contours and the 76×76 thumbnail live in one of two places.

- Store server up: fetch `contours/<stem>.json` and `thumbnails/<stem>.png`. Do not write `localStorage`.
- Public server (that fetch fails): use `localStorage` key `svibeSplineLibrary`.

A library entry is `{ contours, thumbnail }`. `contours` matches the contour file. `thumbnail` is the PNG as a data URL. The raw SVG is not kept.

Open from disk flattens once, draws the thumbnail, shows the spline, and saves that entry. The next load reads it and does not flatten. An entry that is still a raw SVG string is replaced with this pair the first time it is read. If `setItem` throws, the contours stay in memory for the session.

`presetFlags.useLocalStorage` false skips the `localStorage` read and write. `svibeSpline` remembers the file name and the Look. Preset files keep `splineFile` and have `splineSvg` cleared to `""`, so opening a preset does not flatten an embedded SVG.

## Live preview

The Spline folder’s canvas is 76×76, down from 160×160. It keeps sampling `noise2D` on the existing ~15 Hz timer so Bands, Fill, and Along still move with the pattern. The file dropdown is replaced by a strip of 76×76 thumbnails from whichever source the load section chose (store PNG or `localStorage` data URL). Clicking a tile loads that contour. The Open button stays for a file that is not already in the list.

## Distance field

Constants stay: `GRID_MIN = -4`, `GRID_MAX = 5`, `CELLS_PER_UNIT = 64`, so `GRID_N = 576` and `GRID_STEP = 9/576`. Samples outside that domain still use the exact segment query, as they do now.

The rebuild in both pattern files:

1. Walk each polyline in steps of `GRID_STEP / 2`. Each sample stores its position and arc length and is a seed.
2. Splat each seed into the field cell that contains it. A cell keeps the seed closest to its center.
3. Run a separable Euclidean distance transform (Felzenszwalb & Huttenlocher) that propagates the nearest seed id. Each cell then has the distance to that seed and the seed’s arc length.
4. Sign the distance with a scanline fill of the closed contours at `GRID_N` resolution, using the same even-odd or nonzero rule as `filled()`. Cells the outline crosses take their sign from the analytic winding at the cell center, so a cell center agrees with `exact()` on which side it is on.

Straight seeds lie on the segments, so the distance error against the true segment is at most half a seed step (`GRID_STEP / 4`, about 0.0039). At frequency 2 that is under the 0.02 pattern tolerance the sampled outside-square test already uses. Arc length is the nearest seed’s arc. Along only reads arc inside the 0.015 stroke.

`exact()` is unchanged and remains the test oracle. The sampled path is the grids.

A Node test builds the field for the heaviest store outline (`batman.svg`) through the JavaScript rebuild and requires the build to finish in under 100 ms. The previous full scan of that outline takes seconds, so a regression back to a per-cell walk fails the test. Rust keeps the same steps and the same sign and distance checks on the unit-square fixture. No timing assert on Rust.

## Tests

- Existing `spline.test.js` exact cases stay, including the sampled bands check at (1.7, 0.5) within 0.02 of `exact()` at frequency 2.
- New probes on the square fixture: the sampled field is negative at the center and positive just outside. Every cell center’s sign matches `filled()`, including cells the outline crosses, because those take the analytic winding at the center.
- `spline_loader` test: `circle.svg` flattens to one closed contour without a DOM.
- Bake test: a tiny in-memory SVG writes a contour JSON with the normalized points and a PNG whose IHDR is 76×76.
- A library value that is still an SVG string becomes `{ contours, thumbnail }` after one load, and a second load does not call `flattenSvg`.
- Rust spline tests mirror the sign and the outside-square sample.

## Out of scope

- C++ spline pattern.
- Changing grid extent, cells per unit, or the Bands / Fill / Along formulas.
- Saving a disk-opened SVG into `store/splines/`. On a public server the processed pair goes to `localStorage`.
- Drawing Bands into the stored thumbnail. The thumbnail is the silhouette. The 76×76 canvas is the Look.
