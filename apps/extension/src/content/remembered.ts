/**
 * remembered.ts — the choices Capann's panel keeps between pages and browser
 * restarts, so it opens the way it was left: Mark screen's tool, color, size,
 * arrow head, fill, font, and zoom lens; which inputs the Record view records;
 * and the camera bubble's size and corner.
 *
 * These are not settings (shared/settings.ts): nothing edits them except the
 * controls themselves. They live in one `chrome.storage.local` key, merged
 * field by field, so the overlay and the recording chip each write only their
 * own fields. A stored value that isn't valid any more is dropped, and the
 * control's own default stands.
 */

import { useEffect, useRef } from "react";
import { TOOL_LABELS } from "../shared/types";
import type { ArrowHeadStyle, SpotlightMode, TextFont, ToolId, ZoomMode } from "../shared/types";
import { SIZE_MAX, SIZE_MIN } from "./annotate-controls";
import { TEXT_FONTS } from "./free-text";
import { LENS_RADII, ZOOM_LEVELS } from "./zoom-lens";
import type { LensSize, ZoomLevel } from "./zoom-lens";

export const REMEMBERED_KEY = "capann_remembered";

export type CameraBubbleSize = "S" | "M" | "L";
export type CameraCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface RememberedChoices {
  /** Never "screenshot": that tool is a step, not a way of drawing. */
  tool: ToolId;
  color: string;
  strokeWidth: number;
  headStyle: ArrowHeadStyle;
  filled: boolean;
  textFont: TextFont;
  zoomLevel: ZoomLevel;
  lensSize: LensSize;
  spotlightMode: SpotlightMode;
  zoomMode: ZoomMode;
  /** The Number tool keeps a color of its own. */
  numberColor: string;
  camera: boolean;
  microphone: boolean;
  tabAudio: boolean;
  cameraSize: CameraBubbleSize;
  cameraCorner: CameraCorner;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const HEAD_STYLES: readonly string[] = ["triangle", "chevron", "stick", "bender"];
const CAMERA_SIZES: readonly string[] = ["S", "M", "L"];
const CAMERA_CORNERS: readonly string[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
const FLAGS = ["filled", "camera", "microphone", "tabAudio"] as const;

/** The valid fields of whatever was stored; anything else is left out. */
function validChoices(value: unknown): Partial<RememberedChoices> {
  if (typeof value !== "object" || value === null) return {};
  const stored = value as Record<string, unknown>;
  const valid: Partial<RememberedChoices> = {};
  const {
    tool,
    color,
    strokeWidth,
    headStyle,
    textFont,
    zoomLevel,
    lensSize,
    spotlightMode,
    zoomMode,
    numberColor,
    cameraSize,
    cameraCorner,
  } = stored;
  if (typeof tool === "string" && tool !== "screenshot" && tool in TOOL_LABELS)
    valid.tool = tool as ToolId;
  if (typeof color === "string" && HEX_COLOR.test(color)) valid.color = color;
  if (typeof numberColor === "string" && HEX_COLOR.test(numberColor))
    valid.numberColor = numberColor;
  if (spotlightMode === "cursor" || spotlightMode === "section")
    valid.spotlightMode = spotlightMode;
  if (zoomMode === "follow" || zoomMode === "fixed") valid.zoomMode = zoomMode;
  if (
    typeof strokeWidth === "number" &&
    Number.isFinite(strokeWidth) &&
    strokeWidth >= SIZE_MIN &&
    strokeWidth <= SIZE_MAX
  )
    valid.strokeWidth = strokeWidth;
  if (typeof headStyle === "string" && HEAD_STYLES.includes(headStyle))
    valid.headStyle = headStyle as ArrowHeadStyle;
  if (TEXT_FONTS.some((font) => font.id === textFont)) valid.textFont = textFont as TextFont;
  if (ZOOM_LEVELS.some((level) => level === zoomLevel)) valid.zoomLevel = zoomLevel as ZoomLevel;
  if (typeof lensSize === "string" && lensSize in LENS_RADII)
    valid.lensSize = lensSize as LensSize;
  if (typeof cameraSize === "string" && CAMERA_SIZES.includes(cameraSize))
    valid.cameraSize = cameraSize as CameraBubbleSize;
  if (typeof cameraCorner === "string" && CAMERA_CORNERS.includes(cameraCorner))
    valid.cameraCorner = cameraCorner as CameraCorner;
  for (const flag of FLAGS) {
    const on = stored[flag];
    if (typeof on === "boolean") valid[flag] = on;
  }
  return valid;
}

export async function loadRemembered(): Promise<Partial<RememberedChoices>> {
  try {
    const stored = await chrome.storage.local.get(REMEMBERED_KEY);
    return validChoices(stored[REMEMBERED_KEY]);
  } catch {
    // The extension was reloaded under this page: its storage is gone for us.
    return {};
  }
}

// Writes from this page go through one queue, so the overlay's and the chip's
// read-merge-writes can't undo each other.
let queue: Promise<void> = Promise.resolve();

export function remember(patch: Partial<RememberedChoices>): Promise<void> {
  const write = async () => {
    try {
      const current = await loadRemembered();
      await chrome.storage.local.set({
        [REMEMBERED_KEY]: { ...current, ...validChoices(patch) },
      });
    } catch {
      // Not remembering a choice is never worth an error.
    }
  };
  queue = queue.then(write);
  return queue;
}

/** Only the fields `current` has, so one owner never applies another's. */
function ownFields<T extends Partial<RememberedChoices>>(
  current: T,
  loaded: Partial<RememberedChoices>,
): T {
  const own: Partial<RememberedChoices> = { ...current };
  for (const key of Object.keys(current) as (keyof RememberedChoices)[]) {
    const value = loaded[key];
    if (value !== undefined) Object.assign(own, { [key]: value });
  }
  return own as T;
}

/** Changes arrive in runs (the size slider, the custom color picker). */
const WRITE_DELAY_MS = 400;

/**
 * Keeps a component's choices remembered. `current` is what its controls show
 * now; `apply` sets them from what was remembered. Remembered choices are
 * applied on mount and again whenever `refresh` turns true (the panel
 * opening), so a choice made in another tab carries over. Nothing is written
 * until the first load has been applied, so the defaults a page starts with
 * never overwrite what was remembered.
 */
export function useRememberedChoices<T extends Partial<RememberedChoices>>(
  current: T,
  apply: (choices: T) => void,
  refresh: boolean,
): void {
  const json = JSON.stringify(current);
  // What storage holds for these fields as far as this page knows; null
  // until the first load, which is what holds writes back.
  const savedRef = useRef<string | null>(null);
  const pendingRef = useRef<{ timer: number; json: string } | null>(null);
  const currentRef = useRef(current);
  const applyRef = useRef(apply);
  useEffect(() => {
    currentRef.current = current;
    applyRef.current = apply;
  });

  useEffect(() => {
    // Load on mount and whenever `refresh` turns true, except while a write
    // of this page's is still waiting: what it holds is newer.
    if ((!refresh && savedRef.current !== null) || pendingRef.current) return;
    let active = true;
    void loadRemembered().then((loaded) => {
      if (!active || pendingRef.current) return;
      const next = ownFields(currentRef.current, loaded);
      savedRef.current = JSON.stringify(next);
      applyRef.current(next);
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    if (savedRef.current === null || json === savedRef.current) return;
    const timer = window.setTimeout(() => {
      pendingRef.current = null;
      savedRef.current = json;
      void remember(JSON.parse(json) as T);
    }, WRITE_DELAY_MS);
    pendingRef.current = { timer, json };
  }, [json]);

  // Leaving the page (or unmounting) writes a waiting change at once.
  useEffect(() => {
    const flush = () => {
      const pending = pendingRef.current;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pendingRef.current = null;
      savedRef.current = pending.json;
      void remember(JSON.parse(pending.json) as T);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
}
