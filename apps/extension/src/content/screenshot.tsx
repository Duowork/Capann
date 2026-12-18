/**
 * screenshot.tsx
 *
 * The Screenshot workflow's own pieces. OverlayApp owns the flow (and the
 * annotation document); this file holds what it draws:
 *
 *   select  -> `ScreenshotSelector`: draw a box, adjust it, then Capture
 *              (or take the whole screen)
 *   edit    -> `ScreenshotStage`: the framed screenshot, scaled to fit,
 *              under the normal annotation canvases
 *   export  -> `renderScreenshot`: the same frame at full resolution
 *
 * The preview and the export both draw through `drawFrame`
 * (shared/screenshot-style.ts), so what you see is what you save.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import type { AnnotationObject, Point } from "../shared/types";
import {
  backgroundFill,
  drawFrame,
  frameLayout,
  type FrameLayout,
  type ScreenshotStyle,
} from "../shared/screenshot-style";
import { drawAnnotation } from "./render";

/** A rectangle in viewport CSS pixels. */
export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A captured, cropped screenshot. */
export interface Screenshot {
  /** The whole visible-tab capture. */
  image: HTMLImageElement;
  /** The selected area, in capture pixels. */
  source: ViewportRect;
  /** The selected area's size in CSS pixels (the annotation space). */
  width: number;
  height: number;
  /** Capture pixels per CSS pixel (the device pixel ratio at capture). */
  ratio: number;
}

/** How the framed screenshot sits on screen while it is being edited. */
export interface ScreenshotFit {
  layout: FrameLayout;
  /** Screen pixels per image pixel. */
  scale: number;
  /** Viewport position of the frame's top-left. */
  frameX: number;
  frameY: number;
}

const STAGE_MARGIN = 28;
/**
 * The panel docks top-right (280px wide, 56px from the edge; shell.tsx); keep
 * the image clear of it, with a gap, on screens wide enough to afford it.
 */
const PANEL_RESERVE = 56 + 280 + 24;
/** Small selections are enlarged to be easy to annotate, but not blown up. */
const MAX_FIT_SCALE = 2;

export function fitScreenshot(
  viewportWidth: number,
  viewportHeight: number,
  shot: Pick<Screenshot, "width" | "height">,
  style: ScreenshotStyle,
): ScreenshotFit {
  const layout = frameLayout(shot.width, shot.height, style);
  const reserve = viewportWidth >= 900 ? PANEL_RESERVE : STAGE_MARGIN;
  const areaWidth = Math.max(120, viewportWidth - STAGE_MARGIN - reserve);
  const areaHeight = Math.max(120, viewportHeight - STAGE_MARGIN * 2);
  const scale = Math.min(
    areaWidth / layout.width,
    areaHeight / layout.height,
    MAX_FIT_SCALE,
  );
  return {
    layout,
    scale,
    frameX: STAGE_MARGIN + (areaWidth - layout.width * scale) / 2,
    frameY: STAGE_MARGIN + (areaHeight - layout.height * scale) / 2,
  };
}

const MIN_SELECTION = 8;
/** Handle hit size and drawn size, in CSS pixels. */
const HANDLE_HIT = 14;
const HANDLE_SIZE = 10;

/** Which edges a handle moves: n/s/e/w, or two of them at a corner. */
type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_CURSOR: Record<Handle, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
};

type Gesture =
  | { kind: "draw"; start: Point }
  | { kind: "move"; origin: Point; from: ViewportRect }
  | { kind: "resize"; handle: Handle; origin: Point; from: ViewportRect };

function clampPoint(x: number, y: number): Point {
  return {
    x: Math.min(window.innerWidth, Math.max(0, x)),
    y: Math.min(window.innerHeight, Math.max(0, y)),
  };
}

function rectFrom(a: Point, b: Point): ViewportRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/** Moves a box by `dx, dy`, kept inside the window. */
function moved(from: ViewportRect, dx: number, dy: number): ViewportRect {
  return {
    ...from,
    x: Math.min(window.innerWidth - from.width, Math.max(0, from.x + dx)),
    y: Math.min(window.innerHeight - from.height, Math.max(0, from.y + dy)),
  };
}

/** Drags one handle's edges to `point`; dragging past the opposite edge flips. */
function resized(from: ViewportRect, handle: Handle, point: Point): ViewportRect {
  let left = from.x;
  let top = from.y;
  let right = from.x + from.width;
  let bottom = from.y + from.height;
  if (handle.includes("w")) left = point.x;
  if (handle.includes("e")) right = point.x;
  if (handle.includes("n")) top = point.y;
  if (handle.includes("s")) bottom = point.y;
  return rectFrom({ x: left, y: top }, { x: right, y: bottom });
}

function handlePoint(rect: ViewportRect, handle: Handle): Point {
  const x = handle.includes("w") ? rect.x : handle.includes("e") ? rect.x + rect.width : rect.x + rect.width / 2;
  const y = handle.includes("n") ? rect.y : handle.includes("s") ? rect.y + rect.height : rect.y + rect.height / 2;
  return { x, y };
}

function rounded(rect: ViewportRect): ViewportRect {
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

const CHIP: CSSProperties = {
  position: "absolute",
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "6px 6px 6px 14px",
  borderRadius: 999,
  background: "rgba(28,28,32,0.86)",
  backdropFilter: "blur(20px)",
  WebkitBackdropFilter: "blur(20px)",
  border: "1px solid rgba(255,255,255,0.08)",
  color: "#F5F5F7",
  font: "500 13px/1.2 Manrope,system-ui,sans-serif",
  cursor: "default",
  whiteSpace: "nowrap",
  animation: "rowIn 180ms cubic-bezier(0.2,0.8,0.2,1) both",
};

const PRIMARY_BUTTON: CSSProperties = {
  height: 28,
  padding: "0 12px",
  borderRadius: 999,
  border: "none",
  background: "#A78BFA",
  color: "#17131F",
  font: "600 12px/1 Manrope,system-ui,sans-serif",
  cursor: "pointer",
};

const GHOST_BUTTON: CSSProperties = {
  height: 28,
  padding: "0 12px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "transparent",
  color: "#F5F5F7",
  font: "500 12px/1 Manrope,system-ui,sans-serif",
  cursor: "pointer",
};

/** Height of the action chip plus its gap, for placing it below or above the box. */
const CHIP_SPACE = 52;

/**
 * Select an area, then adjust it before capturing: drag to draw a box, drag
 * inside it to move it, drag a handle to resize it, or drag outside it to
 * draw a new one. Capture (or Enter) takes it; before there is a box, Enter
 * or Whole screen takes the visible area. Esc cancels. Sits under the
 * annotation canvases, so marks already on the page stay visible while
 * choosing (they are carried into the screenshot).
 */
export function ScreenshotSelector({
  onSelect,
  onCancel,
}: {
  onSelect: (rect: ViewportRect) => void;
  onCancel: () => void;
}) {
  const [box, setBox] = useState<ViewportRect | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [draft, setDraft] = useState<ViewportRect | null>(null);
  const whole = () =>
    onSelect({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
  const capture = () => (box ? onSelect(rounded(box)) : whole());

  // Latest callbacks for the long-lived key listener.
  const callbacks = useRef({ onCancel, capture });
  useEffect(() => {
    callbacks.current = { onCancel, capture };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        callbacks.current.onCancel();
      } else if (event.key === "Enter") {
        event.preventDefault();
        callbacks.current.capture();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // What's on screen: the box being drawn or adjusted, else the settled one.
  const rect = draft ?? box;

  const begin = (event: ReactPointerEvent, next: Gesture) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    // Captured on the backdrop, so the drag carries on over the chip and
    // handles, and past the window's edge.
    (event.currentTarget.closest("[data-capann-selector]") as HTMLElement | null)?.setPointerCapture(
      event.pointerId,
    );
    setGesture(next);
  };

  const onMove = (event: ReactPointerEvent) => {
    if (!gesture) return;
    const point = clampPoint(event.clientX, event.clientY);
    if (gesture.kind === "draw") setDraft(rectFrom(gesture.start, point));
    else if (gesture.kind === "move")
      setDraft(moved(gesture.from, point.x - gesture.origin.x, point.y - gesture.origin.y));
    else setDraft(resized(gesture.from, gesture.handle, point));
  };

  const onUp = () => {
    if (!gesture) return;
    setGesture(null);
    if (draft) {
      // A click or a tiny drag keeps the box there was (none, or the old one).
      if (draft.width >= MIN_SELECTION && draft.height >= MIN_SELECTION) setBox(draft);
    }
    setDraft(null);
  };

  // The action chip sits under the box, or above it near the bottom edge, or
  // inside it when the box fills the window.
  const chipTop = rect
    ? rect.y + rect.height + CHIP_SPACE <= window.innerHeight
      ? rect.y + rect.height + 10
      : rect.y >= CHIP_SPACE
        ? rect.y - CHIP_SPACE + 6
        : rect.y + rect.height - CHIP_SPACE + 4
    : 20;
  const chipCenter = rect
    ? Math.min(window.innerWidth - 150, Math.max(150, rect.x + rect.width / 2))
    : window.innerWidth / 2;

  return (
    <div
      data-capann-selector=""
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const point = clampPoint(e.clientX, e.clientY);
        begin(e, { kind: "draw", start: point });
        setDraft(rectFrom(point, point));
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        setGesture(null);
        setDraft(null);
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483645,
        cursor: "crosshair",
        pointerEvents: "auto",
        background: rect ? "transparent" : "rgba(10,10,12,0.38)",
        touchAction: "none",
      }}
    >
      {rect && (
        <div
          aria-hidden="true"
          onPointerDown={(e) => {
            if (!box || draft) return;
            begin(e, { kind: "move", origin: clampPoint(e.clientX, e.clientY), from: box });
          }}
          style={{
            position: "absolute",
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
            boxShadow: "0 0 0 100vmax rgba(10,10,12,0.38)",
            // Neutral, like the selection frame: white over a faint dark halo.
            outline: "1.5px solid rgba(255,255,255,0.92)",
            filter: "drop-shadow(0 0 1px rgba(10,10,12,0.45))",
            cursor: box && !gesture ? "move" : "crosshair",
          }}
        >
          {box &&
            !gesture &&
            HANDLES.map((handle) => {
              const at = handlePoint(rect, handle);
              return (
                <span
                  key={handle}
                  onPointerDown={(e) =>
                    begin(e, {
                      kind: "resize",
                      handle,
                      origin: clampPoint(e.clientX, e.clientY),
                      from: box,
                    })
                  }
                  style={{
                    position: "absolute",
                    left: at.x - rect.x - HANDLE_HIT / 2,
                    top: at.y - rect.y - HANDLE_HIT / 2,
                    width: HANDLE_HIT,
                    height: HANDLE_HIT,
                    display: "grid",
                    placeItems: "center",
                    cursor: HANDLE_CURSOR[handle],
                  }}
                >
                  <span
                    style={{
                      width: HANDLE_SIZE,
                      height: HANDLE_SIZE,
                      borderRadius: "50%",
                      background: "#FFFFFF",
                      border: "1.25px solid #8B8B93",
                      boxShadow: "0 0 0 1px rgba(10,10,12,0.28)",
                    }}
                  />
                </span>
              );
            })}
        </div>
      )}

      {!rect && (
        <div
          role="dialog"
          aria-label="Take a screenshot"
          // The chip is clickable; don't start a selection from it.
          onPointerDown={(e) => e.stopPropagation()}
          style={{ ...CHIP, top: 20, left: "50%", transform: "translateX(-50%)" }}
        >
          <span>Drag to select an area</span>
          <button onClick={whole} title="Enter" style={PRIMARY_BUTTON}>
            Whole screen
          </button>
          <button onClick={onCancel} title="Esc" style={GHOST_BUTTON}>
            Cancel
          </button>
        </div>
      )}

      {rect && (
        <div
          role="dialog"
          aria-label="Screenshot area"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            ...CHIP,
            top: chipTop,
            left: chipCenter,
            transform: "translateX(-50%)",
            // Out of the way while the box is being drawn or adjusted.
            opacity: gesture ? 0 : 1,
            pointerEvents: gesture ? "none" : "auto",
            transition: "opacity 180ms cubic-bezier(0.2,0.8,0.2,1)",
          }}
        >
          <span style={{ fontVariantNumeric: "tabular-nums", color: "#8B8B93" }}>
            {Math.round(rect.width)} × {Math.round(rect.height)}
          </span>
          <button onClick={capture} title="Enter" style={PRIMARY_BUTTON} disabled={!box}>
            Capture
          </button>
          <button onClick={onCancel} title="Esc" style={GHOST_BUTTON}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The framed screenshot behind the annotation canvases. Covers the page so
 * clicks can't reach it, and redraws whenever the frame or fit changes.
 */
export function ScreenshotStage({
  shot,
  style,
  fit,
}: {
  shot: Screenshot;
  style: ScreenshotStyle;
  fit: ScreenshotFit;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const s = dpr * fit.scale;
    ctx.setTransform(s, 0, 0, s, fit.frameX * dpr, fit.frameY * dpr);
    const { width, height } = fit.layout;
    // Preview only: a transparent ("None") background shows as a checkerboard,
    // so its padding is visible against the backdrop.
    if (backgroundFill(style) === null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      const cell = 10 / fit.scale;
      for (let y = 0; y < height; y += cell)
        for (let x = 0; x < width; x += cell) {
          ctx.fillStyle = (Math.round(x / cell) + Math.round(y / cell)) % 2 ? "#2A2A30" : "#202025";
          ctx.fillRect(x, y, cell, cell);
        }
      ctx.restore();
    }
    drawFrame(ctx, shot.image, shot.source, fit.layout, style, s);
    // Preview only: a hairline at the export's edge, so a dark frame still
    // reads against the dark backdrop.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(fit.frameX * dpr) - 0.5,
      Math.round(fit.frameY * dpr) - 0.5,
      Math.round(width * fit.scale * dpr) + 1,
      Math.round(height * fit.scale * dpr) + 1,
    );
  }, [shot, style, fit]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483645,
        pointerEvents: "auto",
        background: "rgba(18,18,20,0.96)",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
    </div>
  );
}

/** The framed, annotated screenshot at full capture resolution. */
export function renderScreenshot(
  shot: Screenshot,
  style: ScreenshotStyle,
  objects: AnnotationObject[],
): HTMLCanvasElement {
  const layout = frameLayout(shot.width, shot.height, style);
  const r = shot.ratio;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * r);
  canvas.height = Math.round(layout.height * r);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(r, 0, 0, r, 0, 0);
  drawFrame(ctx, shot.image, shot.source, layout, style, r);
  // Annotations live in the screenshot's own space, offset by the frame.
  ctx.setTransform(r, 0, 0, r, layout.image.x * r, layout.image.y * r);
  for (const object of objects) drawAnnotation(ctx, object);
  return canvas;
}
