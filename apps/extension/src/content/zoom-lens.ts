/**
 * zoom-lens.ts
 *
 * The Zoom tool: a round magnifier that follows the cursor, like the
 * spotlight, or that a click leaves on the page as a mark (`cropLens`). A content script cannot re-render the page at a larger scale, so
 * the lens shows a SNAPSHOT of the tab (`captureVisibleTab`, taken with
 * Capann's overlay hidden, per the capture invariant) and draws the
 * annotations on top of it as vectors, so they stay sharp at any zoom.
 *
 * The snapshot is retaken after scrolling, resizing, and clicking (see
 * OverlayApp). Between retakes, scrolling is compensated from the scroll
 * offset the snapshot was taken at.
 */

import type { AnnotationObject, Point } from "../shared/types";
import { drawLensFrame, keepLensPicture } from "./lens-mark";
import { pagePoint, setScreenTransform } from "./page-space";
import { drawAnnotations } from "./render";

export const ZOOM_LEVELS = [1.5, 2, 3] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

export const LENS_RADII = { S: 70, M: 100, L: 140 } as const;
export type LensSize = keyof typeof LENS_RADII;

export interface LensSnapshot {
  /** Decoded pixels only; closed as soon as the lens is done with them. */
  image: ImageBitmap;
  /** Window scroll when the snapshot was taken. */
  scrollX: number;
  scrollY: number;
  /** Snapshot pixels per viewport CSS pixel. */
  ratio: number;
  /** Where Capann's own panel is in the picture (viewport CSS px, with its shadow). */
  covered: CoveredArea[];
}

export type CoveredArea = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

/** Whether a lens at `cursor` would show some of Capann's panel. */
export function lensShowsPanel(
  cursor: Point,
  zoom: number,
  radius: number,
  snapshot: LensSnapshot,
): boolean {
  const reach = radius / zoom;
  return snapshot.covered.some(
    (area) =>
      cursor.x + reach > area.left &&
      cursor.x - reach < area.right &&
      cursor.y + reach > area.top &&
      cursor.y - reach < area.bottom,
  );
}

/**
 * Draw what the lens shows around `at`: the snapshot, then the marks as
 * vectors, magnified about `cursor` (both in viewport CSS px). `ctx` must be
 * in screen transform (`setScreenTransform`).
 */
function drawMagnified(
  ctx: CanvasRenderingContext2D,
  at: Point,
  cursor: Point,
  zoom: number,
  radius: number,
  snapshot: LensSnapshot | null,
  objects: AnnotationObject[],
): void {
  const dpr = window.devicePixelRatio || 1;
  // Annotation point under the cursor: the lens's fixed point for the marks.
  const { x: px, y: py } = pagePoint(cursor.x, cursor.y);
  ctx.save();
  if (snapshot) {
    // The snapshot is of the page, so it follows the real window scroll
    // whichever space the marks are in.
    const { ratio } = snapshot;
    const sx = (cursor.x + window.scrollX - snapshot.scrollX) * ratio;
    const sy = (cursor.y + window.scrollY - snapshot.scrollY) * ratio;
    const half = (radius / zoom) * ratio;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      snapshot.image,
      sx - half,
      sy - half,
      half * 2,
      half * 2,
      at.x - radius,
      at.y - radius,
      radius * 2,
      radius * 2,
    );
  }
  const s = dpr * zoom;
  ctx.setTransform(s, 0, 0, s, dpr * (at.x - zoom * px), dpr * (at.y - zoom * py));
  // Only the marks under the lens, and never the dimming: a lens is there to
  // be read, also on a dimmed page.
  const reach = radius / zoom;
  const marks = objects.filter((object) => object.type !== "section");
  drawAnnotations(ctx, marks, {
    left: px - reach,
    top: py - reach,
    right: px + reach,
    bottom: py + reach,
  });
  ctx.restore();
}

/**
 * Draw the lens for `cursor` (viewport CSS px), centered on `at` in the
 * canvas's own CSS px. `ctx` must be in screen transform
 * (`setScreenTransform`). Annotations are in page coordinates.
 */
export function drawLens(
  ctx: CanvasRenderingContext2D,
  at: Point,
  cursor: Point,
  zoom: number,
  radius: number,
  snapshot: LensSnapshot | null,
  objects: AnnotationObject[],
): void {
  drawLensFrame(ctx, at, radius, () =>
    drawMagnified(ctx, at, cursor, zoom, radius, snapshot, objects),
  );
}

/**
 * What the lens shows at `cursor`, as the picture a placed lens keeps (a
 * square data URL; the mark cuts the circle). Null if it can't be drawn.
 */
export function cropLens(
  cursor: Point,
  zoom: number,
  radius: number,
  snapshot: LensSnapshot,
  objects: AnnotationObject[],
): string | null {
  const canvas = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.height = Math.round(radius * 2 * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // Where the snapshot doesn't reach (past the page's edge): the lens's glass.
  ctx.fillStyle = "#1C1C20";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  setScreenTransform(ctx);
  drawMagnified(ctx, { x: radius, y: radius }, cursor, zoom, radius, snapshot, objects);
  const src = canvas.toDataURL("image/webp", 0.92);
  keepLensPicture(src, canvas);
  return src;
}
