import { flattenSvg, normalizeContours } from "./spline_loader.js";

/** Turn a stored library value into contours plus a thumbnail data URL. */
export function coerceSplineEntry(value, thumbnailFor) {
  if (typeof value === "string") {
    const contours = flattenSvg(value);
    return { contours, thumbnail: thumbnailFor(contours), converted: true };
  }
  if (!value || !Array.isArray(value.contours) || typeof value.thumbnail !== "string") return null;
  return { contours: normalizeContours(value.contours), thumbnail: value.thumbnail, converted: false };
}
