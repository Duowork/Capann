/**
 * number-mark.ts
 *
 * The Number tool's marks: a filled circle with the next number in it, for
 * walking someone through steps.
 */

import type { AnnotationObject, NumberAnnotation } from "../shared/types";
import { contrastColor } from "./text-bubble";

/** The tool's own default, whatever color the other tools use. */
export const NUMBER_COLOR = "#EF4444";

const RADIUS = { min: 13, max: 43 } as const;
const BASE_WIDTH = 4;
const PER_WIDTH = 0.3;

const clampRadius = (radius: number) =>
  Math.min(RADIUS.max, Math.max(RADIUS.min, radius));

/** Map the toolbar size slider to a circle: 28px across at the default size. */
export function numberRadius(strokeWidth: number): number {
  return clampRadius(14 + (strokeWidth - BASE_WIDTH) * PER_WIDTH);
}

/** A number resized by hand; the slider follows it. */
export function resizeNumber(ann: NumberAnnotation, radius: number): NumberAnnotation {
  const next = clampRadius(radius);
  return {
    ...ann,
    radius: next,
    strokeWidth: Math.max(1, Math.round(BASE_WIDTH + (next - 14) / PER_WIDTH)),
  };
}

/** One more than the highest number there, so removing the last reuses it. */
export function nextNumber(objects: AnnotationObject[]): number {
  return objects.reduce(
    (highest, object) =>
      object.type === "number" ? Math.max(highest, object.value) : highest,
    0,
  ) + 1;
}

export function drawNumber(ctx: CanvasRenderingContext2D, ann: NumberAnnotation): void {
  const { position, radius, color } = ann;
  const label = String(ann.value);
  const dark = contrastColor(color) !== "#F5F5F7";
  ctx.save();
  ctx.beginPath();
  ctx.arc(position.x, position.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  // The ring separates it from what is underneath: white, or a dark hairline
  // around a light circle, which a white one would lose.
  ctx.lineWidth = dark ? 1 : 2;
  ctx.strokeStyle = dark ? "rgba(10,10,12,0.28)" : "#FFFFFF";
  ctx.stroke();

  const size = radius * (label.length < 2 ? 1.1 : label.length === 2 ? 0.95 : 0.7);
  ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.fillStyle = dark ? "#17131F" : "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  // Center the digits themselves, not the font's line box.
  const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(label);
  ctx.fillText(
    label,
    position.x,
    position.y + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2,
  );
  ctx.restore();
}
