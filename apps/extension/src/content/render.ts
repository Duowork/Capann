/**
 * render.ts
 *
 * Canvas rendering engine for all annotation types.
 * Handles drawing strokes, arrows, shapes, and text to the HTML5 canvas.
 *
 * Key functions:
 * - drawAnnotation: Renders a single annotation object
 * - redrawAll: Clears and redraws the entire annotation layer
 * - drawTextHover: Subtle affordance shown when the text tool hovers a note
 * - Specialized renderers for each annotation type (stroke, arrow, shape, text)
 * - Arrow head rendering with multiple style options (triangle, chevron, stick)
 */

import type {
  AnnotationObject,
  ArrowAnnotation,
  ArrowHeadStyle,
  Point,
  SectionAnnotation,
  ShapeAnnotation,
  StrokeAnnotation,
  TextAnnotation,
} from "../shared/types";
import {
  bubbleFont,
  bubbleOutlinePath,
  commentDot,
  dotInset,
  dotRadius,
  localTail,
  textBubbleLayout,
} from "./text-bubble";
import { activeImageSpace, clearCanvas } from "./page-space";
import { drawFreeText } from "./free-text";
import { drawLensMark } from "./lens-mark";
import { drawNumber } from "./number-mark";
import { boundsIntersect, cachedBounds, shapeRotation } from "./geometry";
import type { Bounds } from "./geometry";

// A stroke's path is built once; marks never change in place.
const strokePaths = new WeakMap<StrokeAnnotation, Path2D>();

function strokePath(ann: StrokeAnnotation): Path2D {
  let path = strokePaths.get(ann);
  if (!path) {
    path = new Path2D();
    const [first, ...rest] = ann.points;
    path.moveTo(first!.x, first!.y);
    for (const p of rest) path.lineTo(p.x, p.y);
    strokePaths.set(ann, path);
  }
  return path;
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  ann: StrokeAnnotation,
): void {
  if (ann.points.length < 2) return;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.globalAlpha = ann.type === "highlighter" ? 0.35 : 1;
  ctx.stroke(strokePath(ann));
  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  size: number,
  style: ArrowHeadStyle,
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const headLength = Math.max(10, size * 4);
  const spread = Math.PI / 7;

  ctx.beginPath();
  if (style === "triangle" || style === "bender") {
    const left: Point = {
      x: to.x - headLength * Math.cos(angle - spread),
      y: to.y - headLength * Math.sin(angle - spread),
    };
    const right: Point = {
      x: to.x - headLength * Math.cos(angle + spread),
      y: to.y - headLength * Math.sin(angle + spread),
    };
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fill();
  } else if (style === "chevron") {
    const left: Point = {
      x: to.x - headLength * Math.cos(angle - spread),
      y: to.y - headLength * Math.sin(angle - spread),
    };
    const right: Point = {
      x: to.x - headLength * Math.cos(angle + spread),
      y: to.y - headLength * Math.sin(angle + spread),
    };
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(to.x, to.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  } else {
    const left: Point = {
      x: to.x - headLength * 0.7 * Math.cos(angle - spread * 1.4),
      y: to.y - headLength * 0.7 * Math.sin(angle - spread * 1.4),
    };
    const right: Point = {
      x: to.x - headLength * 0.7 * Math.cos(angle + spread * 1.4),
      y: to.y - headLength * 0.7 * Math.sin(angle + spread * 1.4),
    };
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(to.x, to.y);
    ctx.moveTo(right.x, right.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
}

function drawArrow(ctx: CanvasRenderingContext2D, ann: ArrowAnnotation): void {
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineCap = "round";
  const bend = ann.bend ?? 0;
  if (ann.headStyle === "bender" || bend !== 0) {
    const c = arrowControlPoint(ann.start, ann.end, bend);
    ctx.beginPath();
    ctx.moveTo(ann.start.x, ann.start.y);
    ctx.quadraticCurveTo(c.x, c.y, ann.end.x, ann.end.y);
    ctx.stroke();
    // Head follows the end tangent of the curve, not the straight chord.
    const angle = Math.atan2(ann.end.y - c.y, ann.end.x - c.x);
    drawArrowHeadAt(ctx, ann.end, angle, ann.strokeWidth, "triangle");
  } else {
    ctx.beginPath();
    ctx.moveTo(ann.start.x, ann.start.y);
    ctx.lineTo(ann.end.x, ann.end.y);
    ctx.stroke();
    drawArrowHead(ctx, ann.start, ann.end, ann.strokeWidth, ann.headStyle);
  }
  ctx.restore();
}

/** Shared control-point math (mirrors geometry.ts, render-local copy). */
function arrowControlPoint(start: Point, end: Point, bend: number): Point {
  if (!bend) return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: (start.x + end.x) / 2 + (-dy / len) * bend,
    y: (start.y + end.y) / 2 + (dx / len) * bend,
  };
}

function drawArrowHeadAt(
  ctx: CanvasRenderingContext2D,
  to: Point,
  angle: number,
  size: number,
  style: ArrowHeadStyle,
): void {
  // Straight-shaft entry point: project back along the head angle.
  const from = { x: to.x - Math.cos(angle), y: to.y - Math.sin(angle) };
  drawArrowHead(ctx, from, to, size, style);
}

function drawShape(ctx: CanvasRenderingContext2D, ann: ShapeAnnotation): void {
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  const left = Math.min(ann.start.x, ann.end.x);
  const top = Math.min(ann.start.y, ann.end.y);
  const width = Math.abs(ann.end.x - ann.start.x);
  const height = Math.abs(ann.end.y - ann.start.y);
  if (ann.rotation) {
    // Rotate about the shape's center; line width is unaffected.
    ctx.translate(left + width / 2, top + height / 2);
    ctx.rotate(ann.rotation);
    ctx.translate(-(left + width / 2), -(top + height / 2));
  }

  ctx.beginPath();
  if (ann.type === "rectangle") {
    ctx.rect(left, top, width, height);
  } else {
    ctx.ellipse(
      left + width / 2,
      top + height / 2,
      width / 2,
      height / 2,
      0,
      0,
      Math.PI * 2,
    );
  }
  if (ann.filled) {
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
  } else {
    ctx.stroke();
  }
  ctx.restore();
}

/** Comment body and tail share the panel surface (--surface-base at 96%). */
const COMMENT_SURFACE = "rgba(28,28,32,0.96)";

function drawText(ctx: CanvasRenderingContext2D, ann: TextAnnotation): void {
  const layout = textBubbleLayout(ann);
  const {
    body,
    tail,
    width,
    height,
    lines,
    fontSize,
    lineHeight,
    padding,
  } = layout;
  ctx.save();
  ctx.translate(body.left, body.top);

  // Body and tail are one outline: a single fill (with the shadow) and a
  // single hairline stroke, so nothing is drawn across the tail base.
  const bodyPath = new Path2D(
    bubbleOutlinePath(width, height, tail ? localTail(tail, body) : null),
  );
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = COMMENT_SURFACE;
  ctx.fill(bodyPath);
  ctx.restore();

  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.stroke(bodyPath);

  if (ann.text.trim()) {
    ctx.save();
    ctx.clip(bodyPath);
    // The comment's own dot, on the first line.
    const dot = dotRadius(fontSize);
    ctx.beginPath();
    ctx.arc(padding + dot, padding + lineHeight / 2, dot, 0, Math.PI * 2);
    ctx.fillStyle = commentDot(ann);
    ctx.fill();
    ctx.fillStyle = "#F5F5F7";
    ctx.font = bubbleFont(fontSize);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    lines.forEach((line, index) => {
      ctx.fillText(
        line,
        padding + dotInset(fontSize),
        padding + lineHeight * index + lineHeight / 2,
      );
    });
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Subtle violet halo shown while the text tool hovers a committed note.
 * Deliberately no scale or size change — just enough to signal "click to
 * edit" without moving the annotation.
 */
export function drawTextHover(
  ctx: CanvasRenderingContext2D,
  ann: TextAnnotation,
): void {
  const layout = textBubbleLayout(ann);
  const { body, tail, width, height } = layout;
  ctx.save();
  ctx.translate(body.left, body.top);
  ctx.strokeStyle = "rgba(167,139,250,0.8)";
  ctx.lineWidth = 1.5;
  ctx.shadowColor = "rgba(167,139,250,0.5)";
  ctx.shadowBlur = 12;
  ctx.stroke(
    new Path2D(
      bubbleOutlinePath(width, height, tail ? localTail(tail, body) : null),
    ),
  );
  ctx.restore();
}

type SectionBox = Pick<SectionAnnotation, "start" | "end" | "radius">;

function sectionPath(path: Path2D, { start, end, radius }: SectionBox): void {
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  path.roundRect(
    Math.min(start.x, end.x),
    Math.min(start.y, end.y),
    width,
    height,
    Math.min(radius, width / 2, height / 2),
  );
}

/** The block a click would light, or a section being moved or resized. */
export function drawSectionOutline(ctx: CanvasRenderingContext2D, box: SectionBox): void {
  const path = new Path2D();
  sectionPath(path, box);
  ctx.save();
  ctx.strokeStyle = "rgba(10,10,12,0.28)";
  ctx.lineWidth = 4;
  ctx.stroke(path);
  ctx.strokeStyle = "#A78BFA";
  ctx.lineWidth = 2;
  ctx.stroke(path);
  ctx.restore();
}

/**
 * Dim everything in `area` but the sections. One layer for all of them:
 * dimming once per section would darken the page twice and put out the
 * others. On a screenshot it stays inside the image and its round corners.
 */
function drawDimLayer(
  ctx: CanvasRenderingContext2D,
  sections: SectionAnnotation[],
  area: Bounds,
): void {
  const { left, top } = area;
  const width = area.right - left;
  const height = area.bottom - top;
  ctx.save();
  const image = activeImageSpace();
  if (image) {
    ctx.beginPath();
    ctx.roundRect(
      0,
      0,
      image.width,
      image.height,
      Math.min(image.radius, image.width / 2, image.height / 2),
    );
    ctx.clip();
  }
  // Each clip keeps what is outside one section; together, outside them all,
  // so sections that overlap both stay lit.
  for (const section of sections) {
    const outside = new Path2D();
    outside.rect(left, top, width, height);
    sectionPath(outside, section);
    ctx.clip(outside, "evenodd");
  }
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(left, top, width, height);
  ctx.restore();
}

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: AnnotationObject,
): void {
  switch (ann.type) {
    case "pencil":
    case "highlighter":
      drawStroke(ctx, ann);
      break;
    case "arrow":
      drawArrow(ctx, ann);
      break;
    case "rectangle":
    case "ellipse":
      drawShape(ctx, ann);
      break;
    case "text":
      drawText(ctx, ann);
      break;
    case "freetext":
      drawFreeText(ctx, ann);
      break;
    case "number":
      drawNumber(ctx, ann);
      break;
    case "lens":
      drawLensMark(ctx, ann);
      break;
    case "section":
      // Only while it is dragged: the dimming is one layer for all sections.
      drawSectionOutline(ctx, ann);
      break;
  }
}

/**
 * Everything a mark paints, with room for its line width, arrow head, and a
 * comment's tail and shadow. Rotated shapes get the circle around them.
 */
function paintedBounds(ann: AnnotationObject): Bounds {
  let { left, top, right, bottom } = cachedBounds(ann);
  if (ann.type === "text") {
    left = Math.min(left, ann.position.x);
    top = Math.min(top, ann.position.y);
    right = Math.max(right, ann.position.x);
    bottom = Math.max(bottom, ann.position.y);
  }
  if (shapeRotation(ann)) {
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const r = Math.hypot(right - left, bottom - top) / 2;
    left = cx - r;
    right = cx + r;
    top = cy - r;
    bottom = cy + r;
  }
  const pad = 40 + ann.strokeWidth * 4;
  return { left: left - pad, top: top - pad, right: right + pad, bottom: bottom + pad };
}

/** The part of the drawing space a context's canvas shows. */
function visibleArea(ctx: CanvasRenderingContext2D): Bounds | null {
  const matrix = ctx.getTransform();
  if (!matrix.is2D || matrix.a * matrix.d - matrix.b * matrix.c === 0) return null;
  const inverse = matrix.inverse();
  const { width, height } = ctx.canvas;
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ].map(([x, y]) => inverse.transformPoint(new DOMPoint(x, y)));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * Draw the marks that reach `area` (by default, what the canvas shows), in
 * order. Marks off screen are skipped, so a redraw costs what is visible.
 */
export function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  objects: readonly AnnotationObject[],
  area: Bounds | null = visibleArea(ctx),
): void {
  const draw = (obj: AnnotationObject) => {
    if (!area || boundsIntersect(paintedBounds(obj), area)) drawAnnotation(ctx, obj);
  };
  const sections = objects.filter((obj) => obj.type === "section");
  if (sections.length === 0 || !area) {
    for (const obj of objects) if (obj.type !== "section") draw(obj);
    return;
  }
  // Marks outside the lit sections are dimmed with the page, except lenses:
  // one is placed to be looked at.
  for (const obj of objects) if (obj.type !== "section" && obj.type !== "lens") draw(obj);
  drawDimLayer(ctx, sections, area);
  for (const obj of objects) if (obj.type === "lens") draw(obj);
}

export function redrawAll(
  ctx: CanvasRenderingContext2D,
  objects: AnnotationObject[],
): void {
  // The context carries a scroll offset (page-space.ts), so clear the whole
  // bitmap rather than a rectangle in the current transform.
  clearCanvas(ctx);
  drawAnnotations(ctx, objects);
}
