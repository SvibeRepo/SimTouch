/** 76×76 silhouette. White shape on black. Pattern y grows upward. */

const THUMB = 76;

function plot(gray, size, x, y) {
  const col = Math.round(x * (size - 1));
  const row = Math.round((1 - y) * (size - 1));
  if (col < 0 || row < 0 || col >= size || row >= size) return;
  gray[row * size + col] = 255;
}

function stroke(gray, size, a, b) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * size));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    plot(gray, size, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  }
}

export function rasterSilhouette(contours, size = THUMB) {
  const gray = new Uint8Array(size * size);
  const list = Array.isArray(contours) ? contours : [];
  const evenodd = list.some((contour) => contour.evenodd);
  for (let row = 0; row < size; row++) {
    const y = 1 - (row + 0.5) / size;
    const hits = [];
    for (const contour of list) {
      if (!contour.closed) continue;
      const points = contour.points || [];
      for (let i = 0, count = points.length; i < count; i++) {
        const a = points[i];
        const b = points[(i + 1) % count];
        if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
          const t = (y - a.y) / (b.y - a.y);
          hits.push({ x: a.x + t * (b.x - a.x), dir: a.y <= y ? 1 : -1 });
        }
      }
    }
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) / size;
      let winding = 0;
      for (const hit of hits) {
        if (x < hit.x) winding += hit.dir;
      }
      const inside = evenodd ? Math.abs(winding) % 2 === 1 : winding !== 0;
      if (inside) gray[row * size + col] = 255;
    }
  }
  for (const contour of list) {
    if (contour.closed) continue;
    const points = contour.points || [];
    for (let i = 1; i < points.length; i++) stroke(gray, size, points[i - 1], points[i]);
  }
  return gray;
}

export function thumbnailDataUrl(contours, size = THUMB) {
  const gray = rasterSilhouette(contours, size);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  const data = image.data;
  for (let i = 0; i < gray.length; i++) {
    const tone = gray[i];
    const pixel = i * 4;
    data[pixel] = tone;
    data[pixel + 1] = tone;
    data[pixel + 2] = tone;
    data[pixel + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

export const THUMB_SIZE = THUMB;
