/**
 * lens-layer.ts
 *
 * A canvas just big enough for one lens, moved with a CSS transform. Drawing a
 * moving lens on the live canvas instead means clearing and showing the whole
 * screen's bitmap again on every frame, which cost far more than the lens
 * itself. Used by the lens that follows the cursor and by a placed lens while
 * it is dragged.
 */

import type { Point } from "../shared/types";

/** Room around the circle: its shadow (blur 22, offset 6) and the handles. */
const LAYER_MARGIN = 40;

/** A canvas in viewport CSS px: `left`/`top` is where its corner sits. */
export interface LensLayerPlace {
  left: number;
  top: number;
}

/**
 * Show the layer centered on `center`, for a lens of `radius` (both viewport
 * CSS px). Moving it keeps what it shows; a new radius or pixel ratio wipes it.
 */
export function moveLensLayer(
  canvas: HTMLCanvasElement,
  center: Point,
  radius: number,
): LensLayerPlace {
  const dpr = window.devicePixelRatio || 1;
  const pixels = Math.ceil((radius + LAYER_MARGIN) * 2 * dpr);
  const side = pixels / dpr;
  if (canvas.width !== pixels) canvas.width = pixels;
  if (canvas.height !== pixels) canvas.height = pixels;
  // Whole device pixels, or the picture is blurred.
  const left = Math.round((center.x - side / 2) * dpr) / dpr;
  const top = Math.round((center.y - side / 2) * dpr) / dpr;
  const { style } = canvas;
  style.width = `${side}px`;
  style.height = `${side}px`;
  style.transform = `translate3d(${left}px, ${top}px, 0)`;
  style.visibility = "";
  return { left, top };
}

/** `hidden` rather than emptied: it comes back on the next frame in a scroll. */
export function hideLensLayer(canvas: HTMLCanvasElement): void {
  canvas.style.visibility = "hidden";
}

/** Give the bitmap back. */
export function freeLensLayer(canvas: HTMLCanvasElement): void {
  hideLensLayer(canvas);
  if (canvas.width !== 0) canvas.width = 0;
  if (canvas.height !== 0) canvas.height = 0;
}
