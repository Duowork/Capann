/**
 * OverlayApp.tsx
 *
 * Main application component for the Capann overlay.
 *
 * ── FUSION POINT: read this before changing anything here ──────────────────
 *
 * This file is where Capann's two independent halves meet:
 *
 *   annotation  (tools, canvases, history, per-tab persistence)
 *   recording   (tab capture, media permission, recorder lifecycle)
 *
 * The halves themselves stay apart on purpose. `render.ts` and `geometry.ts`
 * know nothing about capture; `offscreen/recorder.ts` knows nothing about
 * annotations. This component owns both state trees and both message streams,
 * which makes it the one place where a change to one half can silently break
 * the other.
 *
 * The overlap is small and specific. Keep it that way:
 *
 * - `captureHidden` belongs to the recorder. It means "a capture may be
 *   running, keep the annotation overlay out of the frames," and only
 *   recording status writes it.
 * - Every other pixel capture needs the SAME effect (the overlay must be off
 *   screen first) but must NOT reuse `captureHidden`: those are one-shot hides
 *   that have to restore to whatever the recorder currently wants. They all go
 *   through `captureTab`, which hides the shadow host directly, captures, and
 *   restores to `overlayVisible`. Its callers: Save PNG, the Screenshot tool,
 *   and the zoom lens snapshot. Captures are chained so two never overlap.
 * - "Annotate screen" is the one case where annotations are WANTED in a
 *   capture. `overlayVisible = !captureHidden || annotateWhileRecording` keeps
 *   the host on screen, but the panel (`shellView`) stays unmounted unless the
 *   chip's pencil bubble opens it (via `annotate-bridge.ts`). With the option
 *   off, nothing changes: the whole host is hidden for the capture. PNG export
 *   still restores to `overlayVisible`, never blindly to "visible".
 * - The recording chip is the one deliberate exception. `recording-chip.tsx`
 *   mounts in a sibling host (`#capann-recording-host`) and is intentionally
 *   visible in the capture: the presenter needs its timer, pause/stop/discard
 *   controls, and the bottom-right camera bubble. Never route it through
 *   `captureHidden`.
 * - The Screenshot tool edits a frozen image with the annotation tools. While
 *   it is open, `objects`/`past`/`future` belong to the SCREENSHOT and the
 *   page's are parked in `parkedDocRef`; `page-space.ts` maps every tool into
 *   the image (`setImageSpace`). Persistence skips a parked state, and leaving
 *   the screenshot (Back/Close) puts the page's document back. Recording never
 *   meets it: the Screenshot view is only reachable from the chooser.
 * - Marks that scroll with the page are Premium. The page's document carries
 *   its space (`docSpace`: "page" or "screen", saved with it) and
 *   `page-space.ts` follows it (`setScrollWithPage`), so every tool, the
 *   composers, Save PNG, the zoom lens, and the Screenshot tool's carried
 *   marks convert through the same functions. Upgrading moves a screen-space
 *   document into page space at once; losing Premium only switches back once
 *   the document is empty. Anything that maps annotations to the screen must
 *   use `pageScroll()`, never `window.scrollX/Y` directly.
 * - Start counts down on screen first (`countdown`, 3/5/10 s from Settings),
 *   THEN runs the unchanged capture sequence (`startRecording`: hide, mint the
 *   stream ID, record). During the count, `record-arm` has the recorder get
 *   the camera, microphone, and encoder ready (nothing touching the tab), so
 *   the capture starts at zero; a countdown that ends without a start sends
 *   `record-disarm`. The countdown overlay lives in #capann-host, so the
 *   synchronous host hide removes it; with "Annotate screen" it unmounts in
 *   the same render as `captureHidden`, and `startRecording` already waits two
 *   frames before minting. Never mint the stream ID before the countdown
 *   ends: Chrome's IDs expire within seconds.
 * - For the annotation overlay, the shadow host is the only sanctioned way to
 *   make Capann invisible to a capture. Hiding it hides everything: canvases,
 *   shell, timer/mask chips, and any open text composer.
 *
 * If a change removes the hide step from ANY capture path, that path starts
 * screenshotting its own annotations and the PNG gains a doubled copy of every
 * object. That regression already shipped once: commit 3eaa296 replaced the
 * export's `isCapturing` flag with the recording-only `captureHidden` and never
 * rewired the export. See "Fusion code" in AGENTS.md before deleting or
 * repurposing a flag, effect, or effect-like step in this file.
 *
 * Key responsibilities:
 * - Canvas lifecycle (creation, resizing, rendering)
 * - Annotation drawing logic for all tool types (pencil, highlighter, arrow, shapes, text)
 * - Undo/redo history management, laser pointer, spotlight, and zoom lens
 * - Free text (the Text tool) and comments, each with its own DOM composer
 * - The Screenshot workflow (select, edit on a frame, Copy/Save)
 * - Chrome storage integration for per-tab persistence
 * - Screenshot capture and PNG export, all through `captureTab`
 * - Record view, recorder pre-warm, and recording status handling
 * - Premium share UI in the Record view (`premium-panel.tsx`). Recording-only:
 *   a share job starts after the capture has ended and the overlay is visible
 *   again, so it never interacts with `captureHidden` or PNG export.
 * - Premium gates on the annotation side (`premiumOn`): the document space
 *   above, and screenshot styling (`frameStyle` is the plain, frameless
 *   style without Premium).
 */

import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type {
  AnnotationObject,
  AnnotationSpace,
  ArrowHeadStyle,
  BackgroundToContentMessage,
  CaptureVisibleTabResponse,
  ContentToBackgroundMessage,
  FreeTextAnnotation,
  GetTabIdResponse,
  MediaPermissionResponse,
  MediaPermissionState,
  Point,
  RecordOptions,
  RecordingStatus,
  ScreenshotEditingResponse,
  ScreenshotShareResult,
  SectionAnnotation,
  SidePanelSection,
  SpotlightMode,
  TabAnnotationState,
  TextAnnotation,
  TextFont,
  ToolId,
  ZoomMode,
} from "../shared/types";
import { STORAGE_KEY_PREFIX, TOOL_CAPTIONS, TOOL_LABELS } from "../shared/types";
import {
  annotationBounds,
  boundsIntersect,
  benderHandle,
  findTopmostHit,
  handleAtPoint,
  handlesForAnnotation,
  isCommentTip,
  isRotateHandle,
  moveCommentTip,
  rotateAnnotation,
  rotateHandlePoint,
  annotationCenter,
  shapeRotation,
  hitTest,
  isBenderHandle,
  resizeAnnotation,
  shapeContains,
  simplifyStroke,
  translateAnnotation,
} from "./geometry";
import {
  drawAnnotation,
  drawAnnotations,
  drawSectionOutline,
  drawTextHover,
  redrawAll,
} from "./render";
import { lensesReady, onLensDecoded } from "./lens-mark";
import { nextNumber, NUMBER_COLOR, numberRadius } from "./number-mark";
import { freeLensLayer, hideLensLayer, moveLensLayer } from "./lens-layer";
import { sectionAt } from "./page-sections";
import {
  clampFontSize,
  clampWidth,
  commentDot,
  composerMaxHeight,
  bubbleOutlinePath,
  dotInset,
  dotRadius,
  localTail,
  nextDotColor,
  pageViewport,
  placeComment,
  textBubbleLayout,
  textFontSize,
  TEXT_BUBBLE,
  visibleViewport,
} from "./text-bubble";
import type { BubbleViewport } from "./text-bubble";
import {
  clearCanvas,
  pagePoint,
  pageScroll,
  screenPoint,
  scrollsWithPage,
  setImageSpace,
  setPageTransform,
  setScreenTransform,
  setScrollWithPage,
  spaceScale,
} from "./page-space";
import {
  createFreeTextComposer,
  freeFontSizeForWidth,
  freeTextOrigin,
  widthForFreeFontSize,
} from "./free-text";
import type { FreeTextComposer } from "./free-text";
import { cropLens, drawLens, LENS_RADII, lensShowsPanel } from "./zoom-lens";
import type { CoveredArea, LensSize, LensSnapshot, ZoomLevel } from "./zoom-lens";
import {
  fitScreenshot,
  renderScreenshot,
  ScreenshotSelector,
  ScreenshotStage,
} from "./screenshot";
import type { Screenshot, ViewportRect } from "./screenshot";
import {
  DEFAULT_SCREENSHOT_STYLE,
  PLAIN_SCREENSHOT_STYLE,
  loadScreenshotStyle,
  normalizeStyle,
  SCREENSHOT_STYLE_KEY,
} from "../shared/screenshot-style";
import type { ScreenshotStyle } from "../shared/screenshot-style";
import { CapannShell, PANEL_FADE_MS, SHELL_BUTTON } from "./shell";
import { RecordingCountdown } from "./countdown";
import { useCapannSettings } from "../shared/settings";
import type { ShellPosition } from "./shell";
import { AnnotateControls } from "./annotate-controls";
import { useRememberedChoices } from "./remembered";
import type { RememberedChoices } from "./remembered";
import { ShadowRootContext } from "./overlay";
import { annotateBridge } from "./annotate-bridge";
import {
  eraserCursor,
  selectCursor,
  setCanvasCursor,
  toolCursor,
} from "./cursors";
import { PencilSimpleIcon, RecordIcon } from "@phosphor-icons/react";
import { FREE_RECORDING_LIMIT_LABEL, PREMIUM_ENABLED, premiumActive } from "../shared/features";
import {
  AccountSection,
  CopyDialog,
  FreeTeaser,
  PremiumStyles,
  ScrollNudge,
  ShareCard,
  usePremiumAccount,
  useShareJob,
} from "./premium-panel";

const CAPTURING_TOOLS: ReadonlySet<ToolId> = new Set([
  "pencil",
  "highlighter",
  "arrow",
  "rectangle",
  "ellipse",
  "text",
  "write",
  "number",
  "eraser",
  "select",
]);

const TOOL_CYCLE_ORDER: ToolId[] = [
  "pencil",
  "highlighter",
  "arrow",
  "rectangle",
  "ellipse",
  "write",
  "number",
  "text",
  "laser",
  "spotlight",
  "zoom",
  "eraser",
  "select",
  "screenshot",
];

/**
 * Tools that only make sense on the live page: the presenting tools, and
 * Screenshot itself. Not offered inside the screenshot editor.
 */
const LIVE_ONLY_TOOLS: ReadonlySet<ToolId> = new Set([
  "laser",
  "spotlight",
  "zoom",
  "screenshot",
]);
/** During an annotated recording a screenshot can't open; hide its tool. */
const NO_SCREENSHOT_TOOLS: ReadonlySet<ToolId> = new Set(["screenshot"]);

/**
 * Whether the page is covered while a tool is active. Spotlight and Zoom are
 * click-through while they follow the cursor; lighting a section or leaving a
 * lens on the page takes the click.
 */
function capturesPointer(
  tool: ToolId,
  spotlightMode: SpotlightMode,
  zoomMode: ZoomMode,
): boolean {
  return (
    CAPTURING_TOOLS.has(tool) ||
    (tool === "spotlight" && spotlightMode === "section") ||
    (tool === "zoom" && zoomMode === "fixed")
  );
}

/** Chrome allows about two captureVisibleTab calls per second. */
const LENS_RETAKE_GAP_MS = 650;

/** The selection frame and its handles (drawSelection): neutral, never violet. */
const SELECTION_LINE = "#8B8B93";
const SELECTION_HALO = "rgba(10, 10, 12, 0.28)";
const SELECTION_HANDLE = "#FFFFFF";

/**
 * The Screenshot workflow after an area is chosen with the Screenshot tool:
 * `capturing` while the tab is captured, then `edit` shows the framed
 * screenshot with the normal tools drawing on it (uiView "screenshot").
 */
type ScreenshotPhase =
  | { phase: "capturing" }
  | { phase: "edit"; shot: Screenshot };

/** The page's annotation document, parked while a screenshot is edited. */
interface ParkedDocument {
  objects: AnnotationObject[];
  past: AnnotationObject[][];
  future: AnnotationObject[][];
  selectedId: string | null;
}

/** The lit section under `point`, the last one added first. */
function findLitSection(
  point: Point,
  objects: AnnotationObject[],
): SectionAnnotation | undefined {
  for (let i = objects.length - 1; i >= 0; i--) {
    const object = objects[i]!;
    if (object.type !== "section") continue;
    const b = annotationBounds(object);
    if (point.x >= b.left && point.x <= b.right && point.y >= b.top && point.y <= b.bottom)
      return object;
  }
  return undefined;
}

/** Waits until the browser has painted twice, so a style change is on screen. */
function twoFrames(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

/**
 * How long a capture waits after the hidden overlay's frames. Two frames mean
 * the hide was drawn, not that it reached the surface Chrome captures: without
 * this, the overlay was still in some captures.
 */
const HIDE_SETTLE_MS = 100;

/** How far the panel's shadow reaches around it (shell.tsx), in a capture that keeps it. */
const PANEL_SHADOW_REACH = 70;

const LASER_TRAIL_MS = 450;

/** Screen-mask modes and presentation. */
const MASK_LABELS = ["Screen", "Blackout", "Whiteout"];
const MASK_COLORS = ["#0A0A0C", "#0A0A0C", "#FFFFFF"];
const MASK_OPACITIES = [0, 0.94, 0.94];
const MASK_SWATCHES = ["transparent", "#0A0A0C", "#FFFFFF"];

const UNDO_ICON = "M9 7L5 11l4 4M5 11h8a5 5 0 010 10h-3";
const REDO_ICON = "M15 7l4 4-4 4M19 11h-8a5 5 0 000 10h3";
const DUPLICATE_ICON = "M9 9h10v10H9zM5 15V5h10";
/** Trash can, drawn at the same stroke weight as the other header icons. */
const DELETE_ICON =
  "M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9L17.5 7M10 11v5M14 11v5";

/** Cap on retained undo states, so long sessions don't grow memory unbounded. */
const HISTORY_LIMIT = 50;

/**
 * Object rotated by however far the pointer has swung around its center since
 * the drag began. Always derived from the original object, so frames do not
 * accumulate error.
 */
function rotationFromDrag(
  original: AnnotationObject,
  start: Point,
  point: Point,
  snap: boolean,
): AnnotationObject {
  const c = annotationCenter(original);
  const delta =
    Math.atan2(point.y - c.y, point.x - c.x) -
    Math.atan2(start.y - c.y, start.x - c.x);
  return rotateAnnotation(original, delta, snap);
}

/**
 * Compact icon button for the shell header. One component keeps undo, redo,
 * duplicate, and delete visually identical — they previously repeated the same
 * thirty lines of inline styling, which made every new header action a
 * copy-paste operation.
 *
 * `disabled` mutes the stroke and drops the hover fill, matching how undo/redo
 * used to behave when their history stacks were empty.
 */
function HeaderIcon({
  title,
  path,
  onClick,
  disabled = false,
}: {
  title: string;
  path: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      style={{
        width: "26px",
        height: "26px",
        borderRadius: "12px",
        background: "transparent",
        border: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: disabled ? "default" : "pointer",
      }}
      onMouseEnter={(e) => {
        if (!disabled) e.currentTarget.style.background = "#26262B";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d={path}
          stroke={disabled ? "rgba(139,139,147,0.45)" : "#F5F5F7"}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * Record-view option switch. The native checkbox rendered a checkmark and
 * looked out of place beside the shell's pill controls, so the row itself is
 * the switch: clicking anywhere on it flips the option, while `role="switch"`
 * keeps the checked state announced to assistive technology.
 */
function RecordOptionToggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  // Keep the shared design-token motion values here rather than inventing a
  // slower toggle animation: 180ms / cubic-bezier(0.2, 0.8, 0.2, 1).
  const motion = "180ms cubic-bezier(0.2, 0.8, 0.2, 1)";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="record-option-toggle"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        padding: 0,
        background: "transparent",
        border: "none",
        color: disabled ? "#66666F" : "#F5F5F7",
        font: "inherit",
        fontSize: 13,
        textAlign: "left",
        cursor: disabled ? "default" : "pointer",
      }}
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        data-record-toggle-track
        style={{
          position: "relative",
          flex: "0 0 auto",
          boxSizing: "border-box",
          width: 34,
          height: 20,
          border: `1px solid ${
            checked ? "#A78BFA" : "rgba(255,255,255,0.18)"
          }`,
          borderRadius: 999,
          background: checked ? "#A78BFA" : "rgba(255,255,255,0.14)",
          opacity: disabled ? 0.5 : 1,
          transition: `background-color ${motion}, border-color ${motion}, opacity ${motion}`,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: 2,
            width: 14,
            height: 14,
            borderRadius: 999,
            background: checked ? "#17131F" : "#F5F5F7",
            boxShadow: "0 1px 2px rgba(0,0,0,0.3)",
            transform: `translateX(${checked ? 14 : 0}px)`,
            transition: `transform ${motion}, background-color ${motion}`,
          }}
        />
      </span>
    </button>
  );
}

interface TextEditor {
  container: HTMLDivElement;
  svg: SVGSVGElement;
  bodyPath: SVGPathElement;
  input: HTMLTextAreaElement;
  send: HTMLButtonElement;
  anchor: Point;
  /** Pinned bubble position of the note being edited (see TextAnnotation). */
  bubble?: Point;
  /**
   * Placement area, frozen when the composer opens so scrolling moves the
   * composer with the page instead of re-flipping it. New notes use the
   * visible area; existing notes use the page, matching their committed layout.
   */
  viewport: BubbleViewport;
  existingId: string | null;
  color: string;
  width: number;
  fontSize: number;
  strokeWidth: number;
  onResize: () => void;
}

/**
 * Size and place the DOM composer from the textarea's measured height. The
 * tail always points at the original click point, so the bubble appears to
 * grow out of the page rather than drifting away from the anchor.
 */
function positionTextEditor(editor: TextEditor): void {
  const lineHeight = Math.round(editor.fontSize * TEXT_BUBBLE.lineHeightRatio);
  const maxHeight = composerMaxHeight(editor.fontSize);

  editor.container.style.width = `${editor.width}px`;
  editor.input.style.height = "auto";
  const scrollHeight = editor.input.scrollHeight;
  const bodyHeight = Math.min(
    Math.max(scrollHeight, lineHeight + TEXT_BUBBLE.padding * 2),
    maxHeight,
  );
  editor.input.style.height = `${bodyHeight}px`;
  editor.input.style.overflowY = scrollHeight > maxHeight ? "auto" : "hidden";

  const { body, tail } = placeComment(
    editor.anchor,
    editor.width,
    bodyHeight,
    editor.bubble,
    editor.viewport,
  );
  const bubbleWidth = body.right - body.left;
  const bubbleHeight = body.bottom - body.top;

  // The composer is position: fixed; layout is in page coordinates. On a
  // screenshot the canvas is scaled to fit, so the composer scales with it
  // (transform-origin is its top-left) and the note doesn't jump on commit.
  const scale = spaceScale();
  const screen = screenPoint({ x: body.left, y: body.top });
  const screenLeft = screen.x;
  editor.container.style.left = `${screenLeft}px`;
  editor.container.style.top = `${screen.y}px`;
  editor.container.style.width = `${bubbleWidth}px`;
  editor.container.style.height = `${bubbleHeight}px`;
  editor.container.style.transform = scale === 1 ? "" : `scale(${scale})`;

  editor.svg.setAttribute("viewBox", `0 0 ${bubbleWidth} ${bubbleHeight}`);
  editor.svg.setAttribute("width", `${bubbleWidth}`);
  editor.svg.setAttribute("height", `${bubbleHeight}`);
  // One outline for body + tail so the composer has no seam at the tail base
  // and matches the committed bubble exactly.
  editor.bodyPath.setAttribute(
    "d",
    bubbleOutlinePath(
      bubbleWidth,
      bubbleHeight,
      tail ? localTail(tail, body) : null,
    ),
  );

  const buttonGap = 38;
  const canUseRight =
    screenLeft + (bubbleWidth + buttonGap) * scale <= window.innerWidth - 8;
  const canUseLeft = screenLeft - buttonGap * scale >= 8;
  editor.send.style.left = "";
  editor.send.style.right = "";
  if (canUseRight) {
    editor.send.style.right = `-${buttonGap}px`;
    editor.send.style.bottom = "0px";
  } else if (canUseLeft) {
    editor.send.style.left = `-${buttonGap}px`;
    editor.send.style.bottom = "0px";
  } else {
    // Extremely narrow viewport: tuck the button into the lower-right corner.
    editor.send.style.right = "4px";
    editor.send.style.bottom = "4px";
  }
}

export function OverlayApp() {
  const shadowRoot = useContext(ShadowRootContext);
  const [tabId, setTabId] = useState(-1);
  const [uiView, setUiView] = useState<
    "closed" | "chooser" | "annotate" | "record" | "screenshot"
  >("closed");
  /**
   * Panel drag position. Owned here rather than in `CapannShell` because each
   * view mounts a different shell instance — local state would be discarded on
   * every chooser/Annotate/Record switch and snap the panel home.
   *
   * `null` means docked top-right. Closing the panel clears it, so the next
   * open starts from the base position.
   */
  const [panelPosition, setPanelPosition] = useState<ShellPosition | null>(
    null,
  );
  /**
   * Recorder-owned: true while a capture may be running, so the whole overlay
   * stays out of the video. Only recording status / recorder lifecycle writes
   * this. Do NOT reuse it for PNG export — `savePng` hides and restores the
   * host itself so the two capture paths cannot cancel each other out.
   */
  const [captureHidden, setCaptureHidden] = useState(true);
  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>({
    state: "idle",
  });
  /** The session of the last recording the free limit stopped (its `saving` says so). */
  const [limitStopped, setLimitStopped] = useState<string | null>(null);
  const [recordOptions, setRecordOptions] = useState<RecordOptions>({
    camera: true,
    microphone: true,
    tabAudio: true,
  });
  // "Annotate screen": annotations stay in the video and the pencil bubble on
  // the recording chip shows/hides the panel. Local to the overlay on purpose —
  // the recorder never needs it, so it is not part of `RecordOptions` or any
  // message contract.
  const [annotateWhileRecording, setAnnotateWhileRecording] = useState(false);
  const annotatePanelOpen = useSyncExternalStore(
    annotateBridge.subscribe,
    () => annotateBridge.getSnapshot().panelOpen,
  );
  // A capture is running (or about to) AND the presenter asked to annotate it.
  const annotatingCapture = captureHidden && annotateWhileRecording;
  // Whether the annotation host may be on screen. Annotations are normally kept
  // out of a capture; "Annotate screen" is the one case where they are wanted
  // in it. The panel/shell is still hidden unless the bubble opens it (see
  // `shellView`), so only the drawn marks enter the video by default.
  const overlayVisible = !captureHidden || annotateWhileRecording;
  const [recorderPreparation, setRecorderPreparation] = useState<
    "idle" | "preparing" | "ready" | "failed"
  >("idle");
  const [startRequested, setStartRequested] = useState(false);
  // Seconds left before a requested recording starts; null when not counting.
  const [countdown, setCountdown] = useState<number | null>(null);
  const { countdownSeconds } = useCapannSettings();
  const [permissionRequested, setPermissionRequested] = useState(false);
  const [mediaPermission, setMediaPermission] =
    useState<MediaPermissionState | null>(null);
  const [recorderPreparationError, setRecorderPreparationError] = useState("");
  const [drawModeEnabled, setDrawModeEnabled] = useState(false);
  const [tool, setTool] = useState<ToolId>("pencil");
  const [color, setColor] = useState("#0A0A0C");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [headStyle, setHeadStyle] = useState<ArrowHeadStyle>("triangle");
  const [filled, setFilled] = useState(false);
  const [objects, setObjects] = useState<AnnotationObject[]>([]);
  /**
   * Where the page's document lives: "page" (marks scroll with the page, a
   * Premium feature) or "screen" (fixed on screen). See the space effects
   * near the scroll handler; stored with the document.
   */
  const [docSpace, setDocSpace] = useState<AnnotationSpace>("page");
  // Undo history: `past` holds prior states, `future` holds states undone away.
  const [past, setPast] = useState<AnnotationObject[][]>([]);
  const [future, setFuture] = useState<AnnotationObject[][]>([]);
  const [statusText, setStatusText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Set while a committed note is being edited in the DOM composer. The
  // canvas renderer hides that note so the composer is the only copy visible.
  const [editingId, setEditingId] = useState<string | null>(null);
  // Session controls live at the shell level so they survive view switches
  // and are independent of any single view. Their close buttons only remove
  // the feature, never Capann itself.
  const [timerOn, setTimerOn] = useState(false);
  const [maskOn, setMaskOn] = useState(false);
  const [maskMode, setMaskMode] = useState(0); // 0 = screen, 1 = blackout, 2 = whiteout
  const maskShownRef = useRef(false);
  maskShownRef.current = maskOn && maskMode !== 0;
  const [seconds, setSeconds] = useState(754);
  // The tool under the pointer (or keyboard focus) in the panel. The header
  // previews its name and caption; otherwise it shows the active tool.
  const [previewTool, setPreviewTool] = useState<ToolId | null>(null);
  // Free text (the Text tool). Color and size come from the shared palette
  // and slider; the font is the one setting of its own.
  const [textFont, setTextFont] = useState<TextFont>("sans");
  // The Number tool keeps its own color: red until it is given another.
  const [numberColor, setNumberColor] = useState(NUMBER_COLOR);
  const [spotlightMode, setSpotlightMode] = useState<SpotlightMode>("cursor");
  const [zoomMode, setZoomMode] = useState<ZoomMode>("follow");
  // Zoom lens settings, kept for the session like the other tool settings.
  const [zoomLevel, setZoomLevel] = useState<ZoomLevel>(2);
  const [lensSize, setLensSize] = useState<LensSize>("M");
  // Screenshot workflow (uiView "screenshot"). While a screenshot is being
  // edited, `objects`/`past`/`future` are the SCREENSHOT's document and the
  // page's are parked in `parkedDocRef` (see enterScreenshotDoc).
  const [screenshot, setScreenshot] = useState<ScreenshotPhase | null>(null);
  const [shotStyle, setShotStyle] = useState<ScreenshotStyle>(
    DEFAULT_SCREENSHOT_STYLE,
  );
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  // Premium: the account (no token) and the latest share job for this tab.
  // Both are inert in the free build.
  // Re-checked whenever the panel opens (and on focus), so an upgrade made in
  // the checkout tab unlocks scrolling marks and screenshot styling too.
  const premium = usePremiumAccount(uiView !== "closed");
  const premiumOn = premiumActive(premium.account);
  // Screenshot styling is Premium: without it a screenshot has no frame.
  const frameStyle = premiumOn ? shotStyle : PLAIN_SCREENSHOT_STYLE;
  const share = useShareJob();
  // A share job holds the finished file until the upload and the local-copy
  // choice are both settled; a new recording waits for it (see share.ts).
  const shareBusy = share.status !== null && !share.status.done;
  // The previous link stays on the Record view until the next capture starts.
  const clearShare = share.clear;
  useEffect(() => {
    if (recordingStatus.state === "starting") clearShare();
  }, [recordingStatus.state, clearShare]);

  const currentPointsRef = useRef<Point[] | null>(null);
  const dragStartRef = useRef<Point | null>(null);
  /**
   * Objects as they were when an erase drag began. Erasing mutates state on
   * every pointermove, but the whole drag collapses into one undo entry, so we
   * hold the pre-drag snapshot here and push it once on pointerup.
   */
  const eraseBaselineRef = useRef<AnnotationObject[] | null>(null);
  const cursorRef = useRef<Point>({ x: -100, y: -100 });
  const laserTrailRef = useRef<{ point: Point; time: number }[]>([]);
  const laserActiveRef = useRef(false);
  // Latest tool for the long-lived laser/spotlight rAF loop.
  const toolRef = useRef<ToolId>("pencil");
  const rafHandleRef = useRef(0);
  // The live tools' loop draws only when what it shows changed: set when
  // something else clears the live layer, and what the last frame showed.
  const liveStaleRef = useRef(true);
  const liveFrameRef = useRef<{
    key: string;
    snapshot: unknown;
    objects: unknown;
    trail: number;
  }>({ key: "", snapshot: null, objects: null, trail: 0 });
  // What the objects layer shows, so adding marks draws only the new ones.
  const drawnRef = useRef<{
    objects: AnnotationObject[];
    editingId: string | null;
  } | null>(null);
  const saveTimerRef = useRef(0);
  const saveIdleRef = useRef(0);
  const editorRef = useRef<TextEditor | null>(null);
  // The free-text composer; at most one of it and `editorRef` is open.
  const freeEditorRef = useRef<FreeTextComposer | null>(null);
  /**
   * The page's annotations while a screenshot is edited. Non-null means the
   * live document is the screenshot's: persistence skips it, and leaving the
   * screenshot puts this back.
   */
  const parkedDocRef = useRef<ParkedDocument | null>(null);
  // Zoom lens: the latest page snapshot, and settings for the rAF loop.
  const lensSnapshotRef = useRef<LensSnapshot | null>(null);
  /** Where a lens is to be placed once there is a snapshot for it. */
  const pendingLensRef = useRef<Point | null>(null);
  /** Asks for a new snapshot; `clean` hides the panel for it too. */
  const retakeLensRef = useRef<(clean: boolean) => void>(() => undefined);
  const lensSettingsRef = useRef({ zoom: 2, radius: LENS_RADII.M as number });
  lensSettingsRef.current = { zoom: zoomLevel, radius: LENS_RADII[lensSize] };
  // Captures run one at a time, so one can never restore the overlay while
  // another is still reading pixels.
  const captureChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const objectsRef = useRef<AnnotationObject[]>(objects);
  const selectionDragRef = useRef<{
    kind: "move" | "resize" | "bend" | "rotate" | "tip";
    object: AnnotationObject;
    start: Point;
    handle: number;
    baseline: AnnotationObject[];
  } | null>(null);
  const widthEditBaselineRef = useRef<AnnotationObject[] | null>(null);
  /**
   * Guards PNG export against re-entry. A second overlapping save would restore
   * host visibility while the first capture is still in flight, leaking the
   * overlay into the first screenshot.
   */
  const savingPngRef = useRef(false);

  const objectsCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  // A small canvas for a lens on the move (lens-layer.ts), and whether it holds
  // the placed lens being dragged.
  const lensCanvasRef = useRef<HTMLCanvasElement>(null);
  // Every canvas that shows marks or a lens, hidden together for a capture.
  const marksLayerRef = useRef<HTMLDivElement>(null);
  const lensDragDrawnRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  // The composer's event listeners outlive a render; keep the latest objects
  // in a ref so a blur/click-away commit never writes a stale snapshot.
  useLayoutEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  // Tear down a composer if the overlay itself unmounts mid-edit.
  useEffect(() => {
    return () => {
      freeEditorRef.current?.input.remove();
      freeEditorRef.current = null;
      const editor = editorRef.current;
      if (!editor) return;
      window.removeEventListener("resize", editor.onResize);
      editor.container.remove();
      editorRef.current = null;
    };
  }, []);

  const storageKey = useCallback(
    () => `${STORAGE_KEY_PREFIX}${tabId}`,
    [tabId],
  );

  const restoreState = useCallback(async () => {
    if (tabId < 0) return;
    const result = await chrome.storage.session.get(storageKey());
    const state = result[storageKey()] as TabAnnotationState | undefined;
    if (!state?.objects) return;
    // Saved before spaces existed = page space.
    setDocSpace(state.space ?? "page");
    // A screenshot is being edited: the page's document is parked.
    if (parkedDocRef.current) parkedDocRef.current.objects = state.objects;
    else setObjects(state.objects);
  }, [tabId, storageKey]);

  const scheduleSave = useCallback(() => {
    // A screenshot's annotations are not the page's: never persist them.
    if (tabId < 0 || parkedDocRef.current) return;
    window.clearTimeout(saveTimerRef.current);
    // A save still waiting for an idle moment holds older marks: this one replaces it.
    window.cancelIdleCallback(saveIdleRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      // Copying the marks into storage takes a moment with many of them,
      // so it waits for a gap between frames (at most a second).
      saveIdleRef.current = window.requestIdleCallback(
        () => {
          const state: TabAnnotationState = { objects, space: docSpace };
          void chrome.storage.session.set({ [storageKey()]: state });
        },
        { timeout: 1000 },
      );
    }, 350);
  }, [tabId, objects, docSpace, storageKey]);

  // Two viewport-sized bitmaps cost tens of MB, and this overlay is in every
  // tab. They exist only while something is, or could be, drawn: marks on the
  // page, draw mode (also in an annotated recording, whose view is "record"),
  // or a view that draws.
  const canvasesNeeded =
    objects.length > 0 ||
    drawModeEnabled ||
    uiView === "annotate" ||
    uiView === "screenshot";

  const resizeCanvases = useCallback(() => {
    const objectsCanvas = objectsCanvasRef.current;
    const liveCanvas = liveCanvasRef.current;
    if (!objectsCanvas || !liveCanvas) return;

    const dpr = window.devicePixelRatio || 1;
    // Zero size frees the bitmap; growing back counts as a resize and redraws.
    const width = canvasesNeeded ? window.innerWidth : 0;
    const height = canvasesNeeded ? window.innerHeight : 0;

    // Only on a real size change: assigning width or height wipes a canvas,
    // and this runs whenever `objects` changes, so it used to erase the live
    // layer's selection frame right after a new mark was drawn and selected.
    let resized = false;
    for (const canvas of [objectsCanvas, liveCanvas]) {
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) {
        canvas.width = pixelWidth;
        resized = true;
      }
      if (canvas.height !== pixelHeight) {
        canvas.height = pixelHeight;
        resized = true;
      }
    }

    if (!canvasesNeeded && lensCanvasRef.current)
      freeLensLayer(lensCanvasRef.current);

    const objectsCtx = objectsCanvas.getContext("2d")!;
    const liveCtx = liveCanvas.getContext("2d")!;
    // Both layers draw in page coordinates; the scroll listener keeps this
    // transform current.
    const before = objectsCtx.getTransform();
    setPageTransform(objectsCtx);
    setPageTransform(liveCtx);
    const after = objectsCtx.getTransform();

    // Redraw only when the bitmap was wiped or the view moved. This also runs
    // on every change to the marks, which the redraw effect draws already.
    if (
      resized ||
      before.a !== after.a ||
      before.d !== after.d ||
      before.e !== after.e ||
      before.f !== after.f
    )
      redrawAll(
        objectsCtx,
        editingId ? objects.filter((object) => object.id !== editingId) : objects,
      );
  }, [canvasesNeeded, editingId, objects]);

  const redrawObjects = useCallback(() => {
    const objectsCanvas = objectsCanvasRef.current;
    if (!objectsCanvas) return;
    const ctx = objectsCanvas.getContext("2d")!;
    redrawAll(
      ctx,
      editingId ? objects.filter((object) => object.id !== editingId) : objects,
    );
  }, [editingId, objects]);

  const clearLive = useCallback(() => {
    const liveCanvas = liveCanvasRef.current;
    if (!liveCanvas) return;
    // The laser, spotlight, or lens was showing: draw it again.
    liveStaleRef.current = true;
    lensDragDrawnRef.current = false;
    if (lensCanvasRef.current) hideLensLayer(lensCanvasRef.current);
    clearCanvas(liveCanvas.getContext("2d")!);
  }, []);

  const updatePointerMode = useCallback(() => {
    const liveCanvas = liveCanvasRef.current;
    if (!liveCanvas) return;

    const capturing =
      drawModeEnabled && capturesPointer(tool, spotlightMode, zoomMode);
    liveCanvas.style.pointerEvents = capturing ? "auto" : "none";
    setCanvasCursor(
      liveCanvas,
      !capturing
      ? ""
      : tool === "select"
        ? selectCursor(selectedId ? "move" : "select")
        : tool === "eraser"
          ? eraserCursor(strokeWidth)
          : tool === "write"
            ? "text"
            : (toolCursor(tool, color) ?? "crosshair"),
    );

    // The loop below outlives this effect run, so it must read the tool from a
    // ref. Closing over `tool` froze it at whatever was selected when the loop
    // started, and switching laser -> spotlight kept drawing the laser.
    toolRef.current = tool;

    const needsRaf =
      drawModeEnabled &&
      (tool === "laser" ||
        (tool === "spotlight" && spotlightMode === "cursor") ||
        tool === "zoom");
    if (needsRaf && !rafHandleRef.current) {
      const renderLiveOverlay = (wipe: boolean) => {
        const liveCanvas = liveCanvasRef.current;
        const lensCanvas = lensCanvasRef.current;
        if (!liveCanvas || !lensCanvas) return;
        const ctx = liveCanvas.getContext("2d")!;

        if (toolRef.current === "zoom") {
          // The lens has its own small layer. The live one is wiped only of
          // what another tool, or a selection frame, left on it.
          if (wipe) clearCanvas(ctx);
          if (!laserActiveRef.current) {
            // The lens must not linger where the pointer left the window.
            hideLensLayer(lensCanvas);
            return;
          }
          const cursor = cursorRef.current;
          const { zoom, radius } = lensSettingsRef.current;
          const { left, top } = moveLensLayer(lensCanvas, cursor, radius);
          const lensCtx = lensCanvas.getContext("2d")!;
          clearCanvas(lensCtx);
          setScreenTransform(lensCtx);
          drawLens(
            lensCtx,
            { x: cursor.x - left, y: cursor.y - top },
            cursor,
            zoom,
            radius,
            lensSnapshotRef.current,
            objectsRef.current,
          );
          return;
        }

        hideLensLayer(lensCanvas);
        if (!laserActiveRef.current) return;

        const now = performance.now();
        laserTrailRef.current = laserTrailRef.current.filter(
          (p) => now - p.time < LASER_TRAIL_MS,
        );
        clearCanvas(ctx);
        // The cursor trail and spotlight follow the screen, not the page.
        ctx.save();
        setScreenTransform(ctx);

        if (toolRef.current === "laser") {
          for (const entry of laserTrailRef.current) {
            const age = (now - entry.time) / LASER_TRAIL_MS;
            const alpha = 1 - age;
            const radius = 4 + 4 * (1 - age);
            ctx.beginPath();
            ctx.fillStyle = `rgba(239, 68, 68, ${alpha * 0.8})`;
            ctx.arc(entry.point.x, entry.point.y, radius, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.fillStyle = "#ef4444";
          ctx.arc(cursorRef.current.x, cursorRef.current.y, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const w = window.innerWidth;
          const h = window.innerHeight;
          ctx.fillStyle = "rgba(0,0,0,0.55)";
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          const radius = 110;
          const gradient = ctx.createRadialGradient(
            cursorRef.current.x,
            cursorRef.current.y,
            0,
            cursorRef.current.x,
            cursorRef.current.y,
            radius,
          );
          gradient.addColorStop(0, "rgba(0,0,0,1)");
          gradient.addColorStop(0.75, "rgba(0,0,0,1)");
          gradient.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(
            cursorRef.current.x,
            cursorRef.current.y,
            radius,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      };

      // Each frame checks whether anything it shows changed: the pointer,
      // scroll, size, lens settings, snapshot, marks, a fading laser trail, or
      // a clear of the layer. Otherwise the frame is skipped, so a still
      // pointer costs nothing.
      let drawnTool: ToolId | null = null;
      const loop = () => {
        rafHandleRef.current = requestAnimationFrame(loop);
        const now = performance.now();
        if (toolRef.current === "laser")
          laserTrailRef.current = laserTrailRef.current.filter(
            (p) => now - p.time < LASER_TRAIL_MS,
          );
        const trail = laserTrailRef.current.length;
        const { zoom, radius } = lensSettingsRef.current;
        const key = [
          toolRef.current,
          laserActiveRef.current,
          cursorRef.current.x,
          cursorRef.current.y,
          window.scrollX,
          window.scrollY,
          window.innerWidth,
          window.innerHeight,
          window.devicePixelRatio,
          zoom,
          radius,
        ].join(",");
        const frame = liveFrameRef.current;
        if (
          !liveStaleRef.current &&
          key === frame.key &&
          lensSnapshotRef.current === frame.snapshot &&
          objectsRef.current === frame.objects &&
          trail === 0 &&
          frame.trail === 0
        )
          return;
        const wipe = liveStaleRef.current || toolRef.current !== drawnTool;
        drawnTool = toolRef.current;
        liveStaleRef.current = false;
        liveFrameRef.current = {
          key,
          snapshot: lensSnapshotRef.current,
          objects: objectsRef.current,
          trail,
        };
        renderLiveOverlay(wipe);
      };
      liveStaleRef.current = true;
      rafHandleRef.current = requestAnimationFrame(loop);
    } else if (!needsRaf && rafHandleRef.current) {
      cancelAnimationFrame(rafHandleRef.current);
      rafHandleRef.current = 0;
      clearLive();
    }
  }, [
    drawModeEnabled,
    tool,
    spotlightMode,
    zoomMode,
    strokeWidth,
    color,
    clearLive,
    selectedId,
  ]);

  const makeId = useCallback(() => {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }, []);

  const resetDrag = useCallback(() => {
    currentPointsRef.current = null;
    dragStartRef.current = null;
    eraseBaselineRef.current = null;
    selectionDragRef.current = null;
    clearLive();
  }, [clearLive]);

  /**
   * Single entry point for every annotation mutation. Pushes the outgoing state
   * onto the undo stack and drops the redo stack, so undo/redo stay consistent
   * no matter which tool made the change.
   */
  const commit = useCallback(
    (next: AnnotationObject[]) => {
      setPast((p) => [...p, objects].slice(-HISTORY_LIMIT));
      setFuture([]);
      setObjects(next);
    },
    [objects],
  );

  /**
   * Remove the topmost object under `point`, if any. Deliberately a pure
   * updater rather than a commit() call: an erase drag fires this on every
   * pointermove, and history is recorded once for the whole drag instead.
   */
  const eraseAt = useCallback((point: Point) => {
    setObjects((prev) => {
      const hit = findTopmostHit(point, prev);
      return hit ? prev.filter((o) => o.id !== hit.id) : prev;
    });
  }, []);

  /**
   * Commit or cancel the active DOM composer. Reads the latest objects from a
   * ref because the textarea's blur handler is registered once, long before a
   * later render — using the render's `objects` here would drop annotations
   * created since the composer opened.
   */
  const finishTextInput = useCallback(
    (mode: "commit" | "cancel") => {
      const editor = editorRef.current;
      if (!editor) return;
      editorRef.current = null;
      window.removeEventListener("resize", editor.onResize);

      const text = editor.input.value.trim();
      const existingId = editor.existingId;
      editor.container.remove();
      setEditingId(null);

      const current = objectsRef.current;
      const existing = existingId
        ? current.find(
            (object): object is TextAnnotation =>
              object.id === existingId && object.type === "text",
          )
        : undefined;

      // Esc leaves an existing note exactly as it was and discards a new one.
      if (mode === "cancel") return;

      if (existing) {
        if (!text) {
          objectsRef.current = current.filter(
            (object) => object.id !== existing.id,
          );
          setPast((past) => [...past, current].slice(-HISTORY_LIMIT));
          setFuture([]);
          setObjects(objectsRef.current);
          setSelectedId(null);
          return;
        }
        const width = editor.width;
        const previousWidth = existing.width ?? TEXT_BUBBLE.defaultWidth;
        if (
          text === existing.text &&
          width === previousWidth &&
          editor.fontSize === existing.fontSize
        ) {
          setSelectedId(existing.id);
          return;
        }
        const updated: TextAnnotation = {
          ...existing,
          text,
          width,
          fontSize: editor.fontSize,
        };
        objectsRef.current = current.map((object) =>
          object.id === existing.id ? updated : object,
        );
        setPast((past) => [...past, current].slice(-HISTORY_LIMIT));
        setFuture([]);
        setObjects(objectsRef.current);
        setSelectedId(existing.id);
        return;
      }

      if (!text) return;

      const draft: TextAnnotation = {
        id: makeId(),
        type: "text",
        color: editor.color,
        strokeWidth: editor.strokeWidth,
        createdAt: Date.now(),
        position: editor.anchor,
        text,
        fontSize: editor.fontSize,
        width: editor.width,
        dot: nextDotColor(current),
      };
      // The composer was placed inside the visible area; committed notes are
      // placed against the whole page. If those differ (the note was flipped or
      // clamped at a screen edge), pin the bubble where the user saw it.
      const shown = textBubbleLayout(draft, editor.viewport).body;
      const page = textBubbleLayout(draft).body;
      const annotation: TextAnnotation =
        shown.left !== page.left || shown.top !== page.top
          ? { ...draft, bubble: { x: shown.left, y: shown.top } }
          : draft;
      objectsRef.current = [...current, annotation];
      setPast((past) => [...past, current].slice(-HISTORY_LIMIT));
      setFuture([]);
      setObjects(objectsRef.current);
      // A new note is selected with the Select tool, so its box and tail knob
      // are ready to use (handleToolChange's own setTool wins when a tool
      // switch is what committed it).
      setSelectedId(annotation.id);
      setTool("select");
    },
    [makeId],
  );

  // Keep a stable entry point for blur, keydown, shell actions, and shortcuts.
  const finishTextInputRef = useRef(finishTextInput);
  useLayoutEffect(() => {
    finishTextInputRef.current = finishTextInput;
  }, [finishTextInput]);

  /**
   * Commit or cancel the free-text composer. Same rules as comments: Esc
   * restores an existing text or drops a new one, and an emptied text is
   * deleted (undoable).
   */
  const finishFreeText = useCallback(
    (mode: "commit" | "cancel") => {
      const composer = freeEditorRef.current;
      if (!composer) return;
      freeEditorRef.current = null;
      // Trailing blank lines are noise; leading spaces are deliberate.
      const text = composer.input.value.replace(/\s+$/, "");
      const existingId = composer.existingId;
      composer.input.remove();
      setEditingId(null);
      if (mode === "cancel") return;

      const current = objectsRef.current;
      const existing = existingId
        ? current.find(
            (object): object is FreeTextAnnotation =>
              object.id === existingId && object.type === "freetext",
          )
        : undefined;
      const record = (next: AnnotationObject[], selected: string | null) => {
        objectsRef.current = next;
        setPast((past) => [...past, current].slice(-HISTORY_LIMIT));
        setFuture([]);
        setObjects(next);
        setSelectedId(selected);
      };

      if (existing) {
        if (!text.trim()) {
          record(
            current.filter((object) => object.id !== existing.id),
            null,
          );
          return;
        }
        const updated: FreeTextAnnotation = {
          ...existing,
          text,
          color: composer.color,
          font: composer.font,
          fontSize: composer.fontSize,
          strokeWidth: widthForFreeFontSize(composer.fontSize),
        };
        if (
          updated.text === existing.text &&
          updated.color === existing.color &&
          updated.font === existing.font &&
          updated.fontSize === existing.fontSize
        ) {
          setSelectedId(existing.id);
          return;
        }
        record(
          current.map((object) => (object.id === existing.id ? updated : object)),
          existing.id,
        );
        return;
      }

      if (!text.trim()) return;
      const annotation: FreeTextAnnotation = {
        id: makeId(),
        type: "freetext",
        color: composer.color,
        strokeWidth: widthForFreeFontSize(composer.fontSize),
        createdAt: Date.now(),
        position: composer.position,
        text,
        fontSize: composer.fontSize,
        font: composer.font,
      };
      record([...current, annotation], annotation.id);
      // A new text is selected with the Select tool, like a new shape.
      setTool("select");
    },
    [makeId],
  );
  const finishFreeTextRef = useRef(finishFreeText);
  useLayoutEffect(() => {
    finishFreeTextRef.current = finishFreeText;
  }, [finishFreeText]);

  /** Flush whichever composer is open (comment or free text). */
  const commitTextInput = useCallback(() => {
    finishTextInputRef.current("commit");
    finishFreeTextRef.current("commit");
  }, []);

  /** Open the free-text composer at `position`, or on an existing text. */
  const beginFreeTextInput = useCallback(
    (position: Point, existing?: FreeTextAnnotation) => {
      commitTextInput();
      if (!shadowRoot) return;
      // Re-read the text after that commit: it may have just changed.
      const current = existing
        ? objectsRef.current.find(
            (object): object is FreeTextAnnotation =>
              object.id === existing.id && object.type === "freetext",
          )
        : undefined;
      clearLive();
      const composer = createFreeTextComposer(shadowRoot, {
        position: current?.position ?? position,
        existingId: current?.id ?? null,
        text: current?.text ?? "",
        color: current?.color ?? color,
        font: current?.font ?? textFont,
        fontSize: current?.fontSize ?? freeFontSizeForWidth(strokeWidth),
      });
      freeEditorRef.current = composer;
      setEditingId(current?.id ?? null);

      const { input } = composer;
      input.addEventListener("blur", () => finishFreeTextRef.current("commit"));
      input.addEventListener("keydown", (event) => {
        if (event.isComposing) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          finishFreeTextRef.current("commit");
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finishFreeTextRef.current("cancel");
        }
      });
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
    [shadowRoot, clearLive, color, textFont, strokeWidth, commitTextInput],
  );

  const beginTextInput = useCallback(
    (anchor: Point, existing?: TextAnnotation) => {
      // Clicking another note commits the current draft first.
      finishTextInputRef.current("commit");
      finishFreeTextRef.current("commit");
      if (!shadowRoot) return;
      // Re-read the note after that commit: its text may have just changed.
      const current = existing
        ? objectsRef.current.find(
            (object): object is TextAnnotation =>
              object.id === existing.id && object.type === "text",
          )
        : undefined;
      clearLive();

      const noteColor = current?.color ?? color;
      const width = clampWidth(current?.width ?? TEXT_BUBBLE.defaultWidth);
      const fontSize = clampFontSize(
        current?.fontSize ?? textFontSize(strokeWidth),
      );
      const lineHeight = Math.round(fontSize * TEXT_BUBBLE.lineHeightRatio);

      const container = document.createElement("div");
      container.className = "text-composer";
      container.style.width = `${width}px`;

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("class", "text-composer-bg");
      svg.setAttribute("overflow", "visible");
      const bodyPath = document.createElementNS(svgNS, "path");
      bodyPath.setAttribute("class", "text-composer-body");
      svg.append(bodyPath);
      // A new comment gets its dot when it is sent; an existing one keeps it.
      if (current) {
        const radius = dotRadius(fontSize);
        const dot = document.createElementNS(svgNS, "circle");
        dot.setAttribute("cx", `${TEXT_BUBBLE.padding + radius}`);
        dot.setAttribute("cy", `${TEXT_BUBBLE.padding + lineHeight / 2}`);
        dot.setAttribute("r", `${radius}`);
        dot.setAttribute("fill", commentDot(current));
        svg.append(dot);
      }

      const input = document.createElement("textarea");
      input.className = "text-composer-input";
      input.rows = 1;
      input.placeholder = "Add comment";
      input.value = current?.text ?? "";
      input.spellcheck = false;
      input.setAttribute("aria-label", "Add comment");
      input.style.fontSize = `${fontSize}px`;
      input.style.lineHeight = `${lineHeight}px`;
      input.style.padding = `${TEXT_BUBBLE.padding}px`;
      // Room for the dot the committed comment shows, so the text stays put.
      input.style.paddingLeft = `${TEXT_BUBBLE.padding + dotInset(fontSize)}px`;

      const send = document.createElement("button");
      send.type = "button";
      send.className = "text-composer-send";
      send.title = "Send comment";
      send.tabIndex = -1;
      send.setAttribute("aria-label", "Send comment");
      send.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" stroke-width="2.2" ' +
        'stroke-linecap="round" stroke-linejoin="round"/></svg>';

      container.append(svg, input, send);
      shadowRoot.append(container);

      const editor: TextEditor = {
        container,
        svg,
        bodyPath,
        input,
        send,
        anchor,
        bubble: current?.bubble,
        viewport: current ? pageViewport() : visibleViewport(),
        existingId: current?.id ?? null,
        color: noteColor,
        width,
        fontSize,
        strokeWidth: current?.strokeWidth ?? strokeWidth,
        onResize: () => positionTextEditor(editor),
      };

      editorRef.current = editor;
      setEditingId(current?.id ?? null);

      const refresh = () => {
        positionTextEditor(editor);
        send.disabled = input.value.trim().length === 0;
      };

      input.addEventListener("input", refresh);
      input.addEventListener("blur", () => {
        finishTextInputRef.current("commit");
      });
      input.addEventListener("keydown", (event) => {
        // Let IME composition (e.g. Japanese) own Enter and Escape.
        if (event.isComposing) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          finishTextInputRef.current("commit");
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finishTextInputRef.current("cancel");
        }
      });
      // Keep the textarea focused when the arrow is pressed; commit from
      // pointerdown so the button never triggers a second blur-commit.
      send.addEventListener("mousedown", (event) => event.preventDefault());
      send.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        finishTextInputRef.current("commit");
      });
      send.addEventListener("click", (event) => {
        event.preventDefault();
        finishTextInputRef.current("commit");
      });

      window.addEventListener("resize", editor.onResize);
      refresh();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
    [shadowRoot, clearLive, color, strokeWidth],
  );

  const getSelectedHandle = useCallback(
    (point: Point, ann: AnnotationObject) => {
      // Freeform transformer: 8 handles for every resizable type. Strokes
      // move but don't resize.
      if (ann.type === "pencil" || ann.type === "highlighter") return -1;
      return handleAtPoint(point, ann);
    },
    [],
  );

  const drawSelection = useCallback(
    (ctx: CanvasRenderingContext2D, ann: AnnotationObject) => {
      const b = annotationBounds(ann);
      const rotation = shapeRotation(ann);
      const center = annotationCenter(ann);
      // Neutral, not violet: a grey hairline over a faint dark halo, so the
      // frame reads on light and dark pages alike, and white handles with a
      // grey edge. (The design's hairline token is white at 8%, which white
      // pages would hide.)
      const strokeTwoTone = () => {
        ctx.strokeStyle = SELECTION_HALO;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = SELECTION_LINE;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      };
      const knob = (x: number, y: number, radius: number) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = SELECTION_HANDLE;
        ctx.fill();
        strokeTwoTone();
      };
      ctx.save();
      // The frame turns with a rotated shape; handles are placed in page
      // space below so they stay crisp and a constant size.
      ctx.save();
      if (rotation !== 0) {
        ctx.translate(center.x, center.y);
        ctx.rotate(rotation);
        ctx.translate(-center.x, -center.y);
      }
      ctx.beginPath();
      ctx.rect(b.left, b.top, b.right - b.left, b.bottom - b.top);
      strokeTwoTone();
      ctx.restore();
      if (ann.type !== "pencil" && ann.type !== "highlighter") {
        for (const corner of handlesForAnnotation(ann)) knob(corner.x, corner.y, 5);
      }
      // Comment tip: a knob on the tail's point. Dragging it re-aims the
      // pointer while the bubble stays put.
      if (ann.type === "text") knob(ann.position.x, ann.position.y, 6);
      // Rotate handle: a knob on a short stem above the top edge.
      const rotateKnob = rotateHandlePoint(ann);
      if (rotateKnob) {
        const topMid = handlesForAnnotation(ann)[4]!;
        ctx.beginPath();
        ctx.moveTo(topMid.x, topMid.y);
        ctx.lineTo(rotateKnob.x, rotateKnob.y);
        strokeTwoTone();
        knob(rotateKnob.x, rotateKnob.y, 6);
      }
      // Bender midpoint handle: drag to adjust the curve (Preview-style).
      if (ann.type === "arrow" && ann.headStyle === "bender") {
        const mid = benderHandle(ann);
        if (mid) {
          ctx.beginPath();
          ctx.arc(mid.x, mid.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = "#86EFAC";
          ctx.fill();
          ctx.strokeStyle = "#0A2E1B";
          ctx.stroke();
        }
      }
      ctx.restore();
    },
    [],
  );

  const findSelectable = useCallback(
    (point: Point, list: AnnotationObject[]) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const candidate = list[i]!;
        if (
          candidate.type === "rectangle" || candidate.type === "ellipse"
            ? shapeContains(point, candidate, 8)
            : hitTest(point, candidate)
        )
          return candidate;
      }
      return undefined;
    },
    [],
  );

  const findTextAnnotation = useCallback(
    (point: Point, list: AnnotationObject[]) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const candidate = list[i]!;
        if (candidate.type === "text" && hitTest(point, candidate))
          return candidate;
      }
      return undefined;
    },
    [],
  );

  const findFreeText = useCallback(
    (point: Point, list: AnnotationObject[]) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const candidate = list[i]!;
        if (candidate.type === "freetext" && hitTest(point, candidate))
          return candidate;
      }
      return undefined;
    },
    [],
  );

  const redrawSelection = useCallback(() => {
    clearLive();
    if (!drawModeEnabled || !selectedId || selectedId === editingId) return;
    const selected = objects.find((object) => object.id === selectedId);
    const ctx = liveCanvasRef.current?.getContext("2d");
    if (selected && ctx) drawSelection(ctx, selected);
  }, [
    clearLive,
    drawModeEnabled,
    drawSelection,
    editingId,
    objects,
    selectedId,
  ]);

  const cancelPointer = useCallback(() => {
    resetDrag();
    redrawSelection();
  }, [redrawSelection, resetDrag]);

  /** Spotlight's Section mode: light the block clicked, or put it out again. */
  const toggleSection = useCallback(
    (clientX: number, clientY: number) => {
      const point = pagePoint(clientX, clientY);
      const lit = findLitSection(point, objects);
      if (lit) {
        commit(objects.filter((object) => object.id !== lit.id));
      } else {
        const block = sectionAt(clientX, clientY);
        if (!block) return;
        commit([
          ...objects,
          {
            id: makeId(),
            type: "section",
            color: "#000000",
            strokeWidth: 1,
            createdAt: Date.now(),
            start: pagePoint(block.left, block.top),
            end: pagePoint(block.right, block.bottom),
            radius: block.radius,
          },
        ]);
      }
      setSelectedId(null);
    },
    [commit, makeId, objects],
  );

  /**
   * Zoom's Fixed mode: leave the lens at `cursor` (viewport px). The picture
   * comes from the lens's snapshot; without one that matches the scroll yet,
   * the click waits for it (pendingLensRef, served by the snapshot effect).
   */
  const placeLens = useCallback(
    (cursor: Point) => {
      const snapshot = lensSnapshotRef.current;
      if (
        !snapshot ||
        snapshot.scrollX !== window.scrollX ||
        snapshot.scrollY !== window.scrollY
      ) {
        pendingLensRef.current = cursor;
        return;
      }
      const { zoom, radius } = lensSettingsRef.current;
      if (lensShowsPanel(cursor, zoom, radius, snapshot)) {
        // Placed beside the panel: the lens keeps its picture, so it waits for
        // one without the panel in it.
        pendingLensRef.current = cursor;
        retakeLensRef.current(true);
        return;
      }
      pendingLensRef.current = null;
      const current = objectsRef.current;
      const image = cropLens(cursor, zoom, radius, snapshot, current);
      if (!image) return;
      const id = makeId();
      commit([
        ...current,
        {
          id,
          type: "lens",
          color: "#FFFFFF",
          strokeWidth: 1,
          createdAt: Date.now(),
          position: pagePoint(cursor.x, cursor.y),
          radius,
          image,
        },
      ]);
      // A new lens is selected with the Select tool, like a new shape.
      setSelectedId(id);
      setTool("select");
    },
    [commit, makeId],
  );
  const placeLensRef = useRef(placeLens);
  useLayoutEffect(() => {
    placeLensRef.current = placeLens;
  }, [placeLens]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawModeEnabled) return;
      const point = pagePoint(e.clientX, e.clientY);
      e.currentTarget.setPointerCapture(e.pointerId);

      if (tool === "eraser") {
        eraseBaselineRef.current = objects;
        eraseAt(point);
        return;
      }

      if (tool === "select") {
        const selected = objects.find((object) => object.id === selectedId);
        // Bender midpoint gets priority over the box handles: dragging it
        // reshapes the curve instead of resizing the bounding box.
        if (
          selected?.type === "arrow" &&
          selected.headStyle === "bender" &&
          isBenderHandle(point, selected)
        ) {
          selectionDragRef.current = {
            kind: "bend",
            object: selected,
            start: point,
            handle: -1,
            baseline: objects,
          };
          return;
        }
        // Comment tip sits outside the box, so it is checked before the box
        // handles; dragging it changes what the comment points at.
        if (selected?.type === "text" && isCommentTip(point, selected)) {
          selectionDragRef.current = {
            kind: "tip",
            object: selected,
            start: point,
            handle: -1,
            baseline: objects,
          };
          return;
        }
        // Rotate knob sits above the box, so it is checked before the box
        // handles; dragging it spins the object about its center.
        if (selected && isRotateHandle(point, selected)) {
          selectionDragRef.current = {
            kind: "rotate",
            object: selected,
            start: point,
            handle: -1,
            baseline: objects,
          };
          return;
        }
        const handle = selected ? getSelectedHandle(point, selected) : -1;
        if (selected && handle >= 0) {
          selectionDragRef.current = {
            kind: "resize",
            object: selected,
            start: point,
            handle,
            baseline: objects,
          };
          return;
        }
        const target = findSelectable(point, objects);
        setSelectedId(target?.id ?? null);
        if (target)
          selectionDragRef.current = {
            kind: "move",
            object: target,
            start: point,
            handle: -1,
            baseline: objects,
          };
        return;
      }

      if (tool === "number") {
        // The tool stays, ready for the next number.
        commit([
          ...objects,
          {
            id: makeId(),
            type: "number",
            color: numberColor,
            strokeWidth,
            createdAt: Date.now(),
            position: point,
            value: nextNumber(objects),
            radius: numberRadius(strokeWidth),
          },
        ]);
        setSelectedId(null);
        return;
      }

      if (tool === "spotlight") {
        toggleSection(e.clientX, e.clientY);
        return;
      }

      if (tool === "zoom") {
        placeLens({ x: e.clientX, y: e.clientY });
        return;
      }

      if (tool === "text") {
        // The composer focuses its textarea while handling this pointerdown.
        // Stop the canvas's default focus action, which would otherwise blur
        // the new textarea in the same tick and commit an empty note.
        e.preventDefault();
        const target = findTextAnnotation(point, objectsRef.current);
        beginTextInput(target?.position ?? point, target);
        return;
      }

      if (tool === "write") {
        // Same focus rule as comments. Clicking a text edits it in place.
        e.preventDefault();
        const target = findFreeText(point, objectsRef.current);
        beginFreeTextInput(
          target?.position ??
            freeTextOrigin(point, freeFontSizeForWidth(strokeWidth)),
          target,
        );
        return;
      }

      if (tool === "pencil" || tool === "highlighter") {
        currentPointsRef.current = [point];
      } else if (
        tool === "arrow" ||
        tool === "rectangle" ||
        tool === "ellipse"
      ) {
        dragStartRef.current = point;
      }
    },
    [
      drawModeEnabled,
      tool,
      objects,
      selectedId,
      getSelectedHandle,
      findSelectable,
      beginTextInput,
      findTextAnnotation,
      beginFreeTextInput,
      findFreeText,
      strokeWidth,
      eraseAt,
      commit,
      makeId,
      numberColor,
      toggleSection,
      placeLens,
    ],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawModeEnabled) return;
      const point = pagePoint(e.clientX, e.clientY);
      // Eraser rubs out everything the cursor is dragged across, so it runs
      // before the stroke-preview branches and needs no drag state of its own.
      if (tool === "eraser") {
        if (eraseBaselineRef.current !== null) eraseAt(point);
        return;
      }

      if (tool === "text") {
        const liveCanvas = liveCanvasRef.current;
        if (liveCanvas) {
          // Rebuild the selection layer, then add a soft halo over any note
          // under the cursor. No transform or size change on hover.
          redrawSelection();
          const target = findTextAnnotation(point, objectsRef.current);
          const ctx = liveCanvas.getContext("2d");
          if (ctx && target && target.id !== editingId)
            drawTextHover(ctx, target);
        }
        return;
      }

      if (tool === "spotlight") {
        // Outline what a click would light, or put out.
        redrawSelection();
        const ctx = liveCanvasRef.current?.getContext("2d");
        const lit = findLitSection(point, objects);
        const block = lit ? null : sectionAt(e.clientX, e.clientY);
        if (ctx && lit) drawSectionOutline(ctx, lit);
        else if (ctx && block)
          drawSectionOutline(ctx, {
            start: pagePoint(block.left, block.top),
            end: pagePoint(block.right, block.bottom),
            radius: block.radius,
          });
        return;
      }

      const selectionDrag = selectionDragRef.current;
      if (tool === "select" && selectionDrag) {
        const dx = point.x - selectionDrag.start.x;
        const dy = point.y - selectionDrag.start.y;
        const liveCanvas = liveCanvasRef.current!;
        if (
          selectionDrag.kind === "bend" &&
          selectionDrag.object.type === "arrow"
        ) {
          // New bend = signed distance of the cursor from the chord
          // midpoint along the chord normal, clamped to stay sane.
          const src = selectionDrag.object;
          const mx = (src.start.x + src.end.x) / 2;
          const my = (src.start.y + src.end.y) / 2;
          const dxc = src.end.x - src.start.x;
          const dyc = src.end.y - src.start.y;
          const len = Math.hypot(dxc, dyc) || 1;
          const bend = Math.max(
            -300,
            Math.min(300, ((point.x - mx) * -dyc + (point.y - my) * dxc) / len),
          );
          const preview = { ...src, bend };
          clearLive();
          drawAnnotation(liveCanvas.getContext("2d")!, preview);
          drawSelection(liveCanvas.getContext("2d")!, preview);
          setCanvasCursor(liveCanvas, selectCursor("grabbing"));
          return;
        }
        const preview =
          selectionDrag.kind === "tip" && selectionDrag.object.type === "text"
            ? moveCommentTip(selectionDrag.object, point)
            : selectionDrag.kind === "rotate"
            ? rotationFromDrag(selectionDrag.object, selectionDrag.start, point, e.shiftKey)
            : selectionDrag.kind === "resize"
              ? resizeAnnotation(
                  selectionDrag.object,
                  selectionDrag.handle,
                  point,
                )
              : translateAnnotation(selectionDrag.object, dx, dy);
        const lensCanvas = lensCanvasRef.current;
        if (selectionDrag.kind === "move" && preview.type === "lens" && lensCanvas) {
          // Its picture doesn't change on the way: drawn once on its own small
          // layer, then only moved. Anything that clears the live layer also
          // drops this one, and the next move draws it again.
          const drawn = lensDragDrawnRef.current;
          if (!drawn) clearLive();
          const { left, top } = moveLensLayer(
            lensCanvas,
            screenPoint(preview.position),
            preview.radius * spaceScale(),
          );
          if (!drawn) {
            const ctx = lensCanvas.getContext("2d")!;
            const dpr = window.devicePixelRatio || 1;
            clearCanvas(ctx);
            setPageTransform(ctx);
            const { a, d, e: x, f: y } = ctx.getTransform();
            ctx.setTransform(a, 0, 0, d, x - left * dpr, y - top * dpr);
            drawAnnotation(ctx, preview);
            drawSelection(ctx, preview);
            lensDragDrawnRef.current = true;
          }
        } else {
          clearLive();
          drawAnnotation(liveCanvas.getContext("2d")!, preview);
          drawSelection(liveCanvas.getContext("2d")!, preview);
        }
        // Active-drag cursor: grabbing for moves, edge cursor for resizes.
        setCanvasCursor(
          liveCanvas,
          selectCursor(
            selectionDrag.kind === "rotate"
              ? "rotate"
              : selectionDrag.kind === "resize"
                ? selectionDrag.handle
                : "grabbing",
            shapeRotation(preview),
          ),
        );
        return;
      }

      // Hover cursor for the select tool (no buttons down): handles show
      // their resize direction, Bender midpoint shows move, hovering a
      // shape shows it can be dragged, empty canvas shows default.
      if (tool === "select" && !selectionDrag) {
        const liveCanvas = liveCanvasRef.current;
        if (liveCanvas) {
          const selected = objects.find((o) => o.id === selectedId);
          let cursor = selectCursor("select");
          if (selected && isCommentTip(point, selected)) {
            cursor = selectCursor("move");
          } else if (selected && isRotateHandle(point, selected)) {
            cursor = selectCursor("rotate");
          } else if (
            selected?.type === "arrow" &&
            selected.headStyle === "bender" &&
            isBenderHandle(point, selected)
          ) {
            cursor = selectCursor("move");
          } else if (selected) {
            const h = getSelectedHandle(point, selected);
            if (h >= 0) cursor = selectCursor(h, shapeRotation(selected));
            else if (findSelectable(point, objects))
              cursor = selectCursor("move");
          } else if (findSelectable(point, objects)) {
            cursor = selectCursor("move");
          }
          setCanvasCursor(liveCanvas, cursor);
        }
      }

      const liveCanvas = liveCanvasRef.current;
      if (!liveCanvas) return;
      const ctx = liveCanvas.getContext("2d")!;

      if (
        currentPointsRef.current &&
        (tool === "pencil" || tool === "highlighter")
      ) {
        currentPointsRef.current.push(point);
        clearLive();
        drawAnnotation(ctx, {
          id: "preview",
          type: tool,
          color,
          strokeWidth,
          createdAt: 0,
          points: currentPointsRef.current,
        });
        return;
      }

      if (dragStartRef.current && tool === "arrow") {
        clearLive();
        // Bender previews with its default curve so users see the bend
        // before release; straight heads preview as straight lines.
        const bend = headStyle === "bender" ? 48 : 0;
        drawAnnotation(ctx, {
          id: "preview",
          type: "arrow",
          color,
          strokeWidth,
          createdAt: 0,
          start: dragStartRef.current,
          end: point,
          headStyle,
          ...(bend !== 0 ? { bend } : {}),
        });
        return;
      }

      if (
        dragStartRef.current &&
        (tool === "rectangle" || tool === "ellipse")
      ) {
        clearLive();
        drawAnnotation(ctx, {
          id: "preview",
          type: tool,
          color,
          strokeWidth,
          createdAt: 0,
          start: dragStartRef.current,
          end: point,
          filled,
        });
      }
    },
    [
      drawModeEnabled,
      tool,
      color,
      strokeWidth,
      headStyle,
      filled,
      clearLive,
      eraseAt,
      drawSelection,
      getSelectedHandle,
      findSelectable,
      findTextAnnotation,
      redrawSelection,
      editingId,
      objects,
      selectedId,
    ],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawModeEnabled) return;
      const point = pagePoint(e.clientX, e.clientY);
      e.currentTarget.releasePointerCapture(e.pointerId);

      // An erase drag already mutated `objects` directly; record the whole drag
      // as one undo entry now that it's finished.
      if (tool === "eraser") {
        const baseline = eraseBaselineRef.current;
        eraseBaselineRef.current = null;
        if (baseline && baseline !== objects) {
          setPast((p) => [...p, baseline].slice(-HISTORY_LIMIT));
          setFuture([]);
        }
        redrawSelection();
        return;
      }

      const selectionDrag = selectionDragRef.current;
      selectionDragRef.current = null;
      if (tool === "select" && selectionDrag) {
        const point = pagePoint(e.clientX, e.clientY);
        const dx = point.x - selectionDrag.start.x;
        const dy = point.y - selectionDrag.start.y;
        let updated: AnnotationObject;
        if (
          selectionDrag.kind === "bend" &&
          selectionDrag.object.type === "arrow"
        ) {
          const src = selectionDrag.object;
          const mx = (src.start.x + src.end.x) / 2;
          const my = (src.start.y + src.end.y) / 2;
          const dxc = src.end.x - src.start.x;
          const dyc = src.end.y - src.start.y;
          const len = Math.hypot(dxc, dyc) || 1;
          const bend = Math.max(
            -300,
            Math.min(300, ((point.x - mx) * -dyc + (point.y - my) * dxc) / len),
          );
          updated = { ...src, bend };
        } else if (
          selectionDrag.kind === "tip" &&
          selectionDrag.object.type === "text"
        ) {
          updated = moveCommentTip(selectionDrag.object, point);
        } else if (selectionDrag.kind === "rotate") {
          updated = rotationFromDrag(
            selectionDrag.object,
            selectionDrag.start,
            point,
            e.shiftKey,
          );
        } else if (selectionDrag.kind === "resize") {
          updated = resizeAnnotation(
            selectionDrag.object,
            selectionDrag.handle,
            point,
          );
        } else {
          updated = translateAnnotation(selectionDrag.object, dx, dy);
        }
        const next = selectionDrag.baseline.map((object) =>
          object.id === updated.id ? updated : object,
        );
        if (
          dx !== 0 ||
          dy !== 0 ||
          selectionDrag.kind === "resize" ||
          selectionDrag.kind === "bend" ||
          selectionDrag.kind === "rotate"
        )
          commit(next);
        clearLive();
        if (drawModeEnabled) {
          const ctx = liveCanvasRef.current?.getContext("2d");
          if (ctx) drawSelection(ctx, updated);
        }
        // Reset cursor after the drag so a stale grabbing hand doesn't stick.
        if (liveCanvasRef.current)
          setCanvasCursor(liveCanvasRef.current, selectCursor("move"));
        return;
      }

      // Snapshot the refs before clearing them. setObjects runs its updater
      // asynchronously, so reading a ref inside the updater would see the null
      // we assign below rather than the stroke we just finished.
      const points = currentPointsRef.current;
      const dragStart = dragStartRef.current;
      currentPointsRef.current = null;
      dragStartRef.current = null;

      if (points && (tool === "pencil" || tool === "highlighter")) {
        if (points.length > 1) {
          const id = makeId();
          commit([
            ...objects,
            {
              id,
              type: tool,
              color,
              strokeWidth,
              createdAt: Date.now(),
              points: simplifyStroke(points),
            },
          ]);
          // Strokes aren't selected: several make one sketch, and the
          // tool stays ready for the next.
          setSelectedId(null);
        }
      } else if (dragStart && tool === "arrow") {
        const id = makeId();
        commit([
          ...objects,
          {
            id,
            type: "arrow",
            color,
            strokeWidth,
            createdAt: Date.now(),
            start: dragStart,
            end: point,
            headStyle,
            ...(headStyle === "bender" ? { bend: 48 } : {}),
          },
        ]);
        // A new arrow is selected with the Select tool, ready to adjust.
        setSelectedId(id);
        setTool("select");
      } else if (dragStart && (tool === "rectangle" || tool === "ellipse")) {
        const id = makeId();
        commit([
          ...objects,
          {
            id,
            type: tool,
            color,
            strokeWidth,
            createdAt: Date.now(),
            start: dragStart,
            end: point,
            filled,
          },
        ]);
        // A new shape is selected with the Select tool, ready to adjust.
        setSelectedId(id);
        setTool("select");
      } else {
        return;
      }

      clearLive();
      redrawSelection();
    },
    [
      drawModeEnabled,
      tool,
      color,
      strokeWidth,
      headStyle,
      filled,
      makeId,
      clearLive,
      drawSelection,
      redrawSelection,
      commit,
      objects,
    ],
  );

  const changeWidth = useCallback(
    (width: number) => {
      setStrokeWidth(width);
      const selected = objects.find((object) => object.id === selectedId);
      if (!selected) return;
      if (selected.type === "text") {
        setObjects((prev) =>
          prev.map((object) =>
            object.id === selectedId
              ? {
                  ...object,
                  fontSize: textFontSize(width),
                  strokeWidth: width,
                }
              : object,
          ),
        );
        return;
      }
      if (selected.type === "freetext") {
        setObjects((prev) =>
          prev.map((object) =>
            object.id === selectedId
              ? { ...object, fontSize: freeFontSizeForWidth(width), strokeWidth: width }
              : object,
          ),
        );
        return;
      }
      if (selected.type === "number") {
        setObjects((prev) =>
          prev.map((object) =>
            object.id === selectedId
              ? { ...object, radius: numberRadius(width), strokeWidth: width }
              : object,
          ),
        );
        return;
      }
      if (
        selected.type === "rectangle" ||
        selected.type === "ellipse" ||
        selected.type === "arrow"
      ) {
        setObjects((prev) =>
          prev.map((object) =>
            object.id === selectedId
              ? { ...object, strokeWidth: width }
              : object,
          ),
        );
      }
    },
    [objects, selectedId],
  );

  /**
   * Restyle the selected free text (or a number's color), like the size
   * slider does for any selected object. They are the types whose look can
   * change after they are made, because making them and choosing it go together.
   */
  const restyleSelectedText = useCallback(
    (change: Partial<Pick<FreeTextAnnotation, "color" | "font">>) => {
      const current = objectsRef.current;
      const selected = current.find((object) => object.id === selectedId);
      let updated: AnnotationObject;
      if (selected?.type === "freetext") {
        updated = { ...selected, ...change };
        if (updated.color === selected.color && updated.font === selected.font) return;
      } else if (selected?.type === "number") {
        if (!change.color || change.color === selected.color) return;
        updated = { ...selected, color: change.color };
      } else return;
      const next = current.map((object) => (object.id === selected.id ? updated : object));
      objectsRef.current = next;
      setPast((past) => [...past, current].slice(-HISTORY_LIMIT));
      setFuture([]);
      setObjects(next);
    },
    [selectedId],
  );

  // The palette is the Number tool's while that is active or a number is
  // selected; the other tools share a color.
  const numbering =
    (drawModeEnabled && tool === "number") ||
    objects.some((object) => object.id === selectedId && object.type === "number");
  const changeColor = useCallback(
    (next: string) => {
      if (numbering) setNumberColor(next);
      else setColor(next);
      restyleSelectedText({ color: next });
    },
    [numbering, restyleSelectedText],
  );

  const changeFont = useCallback(
    (font: TextFont) => {
      setTextFont(font);
      restyleSelectedText({ font });
    },
    [restyleSelectedText],
  );

  const finishWidthEdit = useCallback(() => {
    const baseline = widthEditBaselineRef.current;
    widthEditBaselineRef.current = null;
    if (baseline && baseline !== objects) {
      setPast((pastStates) => [...pastStates, baseline].slice(-HISTORY_LIMIT));
      setFuture([]);
    }
  }, [objects]);

  const beginWidthEdit = useCallback(() => {
    // Flush an open text note first so the slider's undo baseline includes the
    // committed text rather than the pre-blur snapshot.
    commitTextInput();
    widthEditBaselineRef.current = objectsRef.current;
  }, [commitTextInput]);

  const handleClear = useCallback(() => {
    // Flush an open composer first so the clear also removes the note being
    // edited and undo can restore the whole pre-clear state.
    commitTextInput();
    const current = objectsRef.current;
    if (current.length === 0) return;
    setPast((pastStates) => [...pastStates, current].slice(-HISTORY_LIMIT));
    setFuture([]);
    objectsRef.current = [];
    setObjects([]);
    setSelectedId(null);
    setStatusText("Cleared");
  }, [commitTextInput]);

  const cycleTool = useCallback(() => {
    commitTextInput();
    // A frozen screenshot has no use for the presenting tools.
    const order =
      uiView === "screenshot"
        ? TOOL_CYCLE_ORDER.filter((t) => !LIVE_ONLY_TOOLS.has(t))
        : TOOL_CYCLE_ORDER;
    const idx = order.indexOf(tool);
    const next = order[(idx + 1) % order.length]!;
    if (next === "screenshot")
      beforeScreenshotRef.current = { tool, drawMode: drawModeEnabled };
    setTool(next);
    setStatusText(`Tool: ${TOOL_LABELS[next]}`);
  }, [commitTextInput, tool, uiView, drawModeEnabled]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1]!;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [objects, ...f]);
    setObjects(previous);
  }, [past, objects]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0]!;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, objects].slice(-HISTORY_LIMIT));
    setObjects(next);
  }, [future, objects]);

  /**
   * Duplicate the selected annotation with a small offset, so users can
   * stamp out copies without redrawing. Commits to history (undoable) and
   * selects the copy. No-op when nothing is selected.
   */
  const duplicateSelected = useCallback(() => {
    const selected = objects.find((object) => object.id === selectedId);
    if (!selected) return;
    const id = makeId();
    const copy = translateAnnotation(
      { ...selected, id, createdAt: Date.now() },
      16,
      16,
    ) as AnnotationObject;
    // A copy is a new number or comment: the next value, a dot of its own.
    if (copy.type === "number") copy.value = nextNumber(objects);
    if (copy.type === "text") copy.dot = nextDotColor(objects);
    // translateAnnotation preserves the fresh id (it only shifts coords).
    commit([...objects, { ...copy, id }]);
    setSelectedId(id);
    setStatusText("Duplicated");
  }, [objects, selectedId, makeId, commit]);

  /**
   * Remove the selected annotation. Undoable, and the selection is cleared so
   * the header's Duplicate/Delete controls disappear with the object.
   *
   * `objectsRef` is updated in the same step as the state, matching the other
   * mutation paths: the text composer's blur handler and PNG export both read
   * the ref and must not observe a pre-delete list.
   */
  const deleteSelected = useCallback(() => {
    // Flush an open composer first, so deleting a note that is being edited
    // cannot leave the composer attached to a now-missing object.
    commitTextInput();
    const id = selectedId;
    if (!id) return;
    const current = objectsRef.current;
    const next = current.filter((object) => object.id !== id);
    if (next.length === current.length) return;
    objectsRef.current = next;
    setPast((pastStates) => [...pastStates, current].slice(-HISTORY_LIMIT));
    setFuture([]);
    setObjects(next);
    setSelectedId(null);
    setStatusText("Deleted");
  }, [commitTextInput, selectedId]);

  const startTimer = useCallback((minutes: number) => {
    setSeconds(minutes * 60);
    setTimerOn(true);
  }, []);

  const dropTimer = useCallback(() => {
    setTimerOn(false);
  }, []);

  const addMask = useCallback(() => {
    setMaskOn(true);
    setMaskMode(0);
  }, []);

  const cycleMask = useCallback(() => {
    setMaskMode((m) => (m + 1) % 3);
  }, []);

  const closeMask = useCallback(() => {
    setMaskOn(false);
  }, []);

  const formatTime = useCallback((secs: number) => {
    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }, []);

  /**
   * Make `shotObjects` the live document. The page's annotations, history, and
   * selection are parked untouched, so every tool (and undo/redo) works on the
   * screenshot without knowing it, and nothing of the screenshot is persisted.
   */
  const enterScreenshotDoc = useCallback(
    (shotObjects: AnnotationObject[]) => {
      if (parkedDocRef.current) return;
      parkedDocRef.current = {
        objects: objectsRef.current,
        past,
        future,
        selectedId,
      };
      objectsRef.current = shotObjects;
      setObjects(shotObjects);
      setPast([]);
      setFuture([]);
      setSelectedId(null);
    },
    [past, future, selectedId],
  );

  /** Discard the screenshot and give the page its document back. */
  const leaveScreenshot = useCallback(() => {
    commitTextInput();
    setScreenshot(null);
    const parked = parkedDocRef.current;
    if (!parked) return;
    parkedDocRef.current = null;
    objectsRef.current = parked.objects;
    setObjects(parked.objects);
    setPast(parked.past);
    setFuture(parked.future);
    setSelectedId(parked.selectedId);
  }, [commitTextInput]);

  const goBackToChooser = useCallback(() => {
    // Back never clears annotations or resets tool settings.
    commitTextInput();
    setUiView("chooser");
  }, [commitTextInput]);

  /** The Record view, where sign-in and upgrade live (the scroll nudge's "Get Premium"). */
  const openRecordView = useCallback(() => {
    commitTextInput();
    setStatusText("");
    setRecordingStatus({ state: "idle" });
    setUiView("record");
  }, [commitTextInput]);

  /**
   * Capture the visible tab WITHOUT Capann's overlay. Every pixel capture goes
   * through here: Save PNG, the Screenshot tool, and the zoom lens snapshot.
   *
   * ORDERING IS LOAD-BEARING (the capture invariant in AGENTS.md):
   *
   *   1. hide the shadow host       -> synchronous opacity, not React state
   *   2. wait two frames, and 100ms -> the compositor paints it hidden
   *   3. capture the tab            -> pixels contain the page only
   *   4. clear the opacity          -> `visibility` still follows `overlayVisible`
   *
   * The hide is deliberately local (host opacity) rather than `captureHidden`:
   * that flag belongs to the recorder and must survive this unchanged. Sharing
   * it is exactly what broke export once (see the fusion note above).
   *
   * Captures are chained, so two can never overlap: an overlapping one would
   * restore the host while the other is still reading pixels. The chain step
   * starts in a microtask, which still runs before the next paint, so a hide
   * requested from a click handler lands before the frame.
   *
   * `keepPanel` hides only the marks and leaves the panel in the picture, so it
   * doesn't blink. Only for the lens's live picture, which is never saved: the
   * caller must know where the panel is in it (`LensSnapshot.covered`).
   */
  const captureTab = useCallback((keepPanel = false): Promise<string> => {
    const run = async (): Promise<string> => {
      const host =
        shadowRoot?.host instanceof HTMLElement ? shadowRoot.host : null;
      // Transparent, not `visibility: hidden`: it still takes the pointer, so a
      // click during a capture never lands on the page underneath. Opacity
      // makes the host a stacking context, hence the z-index. `visibility` is
      // left to the recording, so a capture can never undo its hide.
      const marks = keepPanel ? marksLayerRef.current : null;
      if (marks) marks.style.opacity = "0";
      else if (host) {
        host.style.opacity = "0";
        host.style.position = "relative";
        host.style.zIndex = "2147483647";
      }
      try {
        await twoFrames();
        await new Promise((resolve) => window.setTimeout(resolve, HIDE_SETTLE_MS));
        const response = (await chrome.runtime.sendMessage({
          kind: "capture-visible-tab",
        } satisfies ContentToBackgroundMessage)) as CaptureVisibleTabResponse;
        if (response?.kind === "capture-visible-tab-result") return response.dataUrl;
        throw new Error(
          response?.kind === "capture-visible-tab-error"
            ? response.error
            : "Capture failed",
        );
      } finally {
        if (marks) marks.style.opacity = "";
        else if (host) {
          host.style.opacity = "";
          host.style.position = "";
          host.style.zIndex = "";
        }
      }
    };
    const next = captureChainRef.current.then(run, run);
    captureChainRef.current = next.catch(() => undefined);
    return next;
  }, [shadowRoot]);

  /**
   * Export the visible tab with annotations burned in.
   *
   * `captureTab` returns pixels of the page only, so the annotations are drawn
   * here EXACTLY ONCE. If the capture ever included the overlay, every stroke,
   * arrowhead, and outline would appear twice.
   */
  const savePng = useCallback(async () => {
    if (savingPngRef.current) return;
    savingPngRef.current = true;

    // Flush an open note first so the export contains the committed bubble
    // rather than the DOM composer.
    commitTextInput();
    setStatusText("Capturing...");

    try {
      const dataUrl = await captureTab();
      const screenshot = await loadImage(dataUrl);
      await lensesReady(objectsRef.current);
      const dpr = window.devicePixelRatio || 1;
      const composite = document.createElement("canvas");
      composite.width = Math.round(window.innerWidth * dpr);
      composite.height = Math.round(window.innerHeight * dpr);
      const ctx = composite.getContext("2d")!;
      ctx.drawImage(screenshot, 0, 0, composite.width, composite.height);
      // Annotations are in page coordinates; offset by the scroll so the
      // export matches the screenshot.
      setPageTransform(ctx);
      // Exactly once. The screenshot above is annotation-free by construction;
      // drawing here a second time would duplicate every object.
      drawAnnotations(ctx, objectsRef.current);

      const filename = `capann-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      await chrome.runtime.sendMessage({
        kind: "download-png",
        dataUrl: composite.toDataURL("image/png"),
        filename,
      } satisfies ContentToBackgroundMessage);
      setStatusText("Saved!");
    } catch (err) {
      setStatusText(
        err instanceof Error && err.message
          ? `Save failed: ${err.message}`
          : "Save failed",
      );
      console.error("[Capann] save failed", err);
    } finally {
      savingPngRef.current = false;
    }
  }, [commitTextInput, captureTab]);

  // Screenshot is a tool of Mark screen. Back from its editor returns to the
  // tool (and draw mode) the presenter had before choosing it.
  const beforeScreenshotRef = useRef({ tool: "pencil" as ToolId, drawMode: false });

  const handleToolChange = useCallback(
    (newTool: ToolId) => {
      commitTextInput();
      if (newTool === "screenshot" && tool !== "screenshot")
        beforeScreenshotRef.current = { tool, drawMode: drawModeEnabled };
      setTool(newTool);
      resetDrag();
    },
    [commitTextInput, resetDrag, tool, drawModeEnabled],
  );

  const selectedShape = objects.find((object) => object.id === selectedId);
  const displayedWidth =
    selectedShape?.type === "freetext"
      ? widthForFreeFontSize(selectedShape.fontSize)
      : selectedShape &&
          (selectedShape.type === "rectangle" ||
            selectedShape.type === "ellipse" ||
            selectedShape.type === "arrow" ||
            selectedShape.type === "number" ||
            selectedShape.type === "text")
        ? selectedShape.strokeWidth
        : strokeWidth;
  // The font row follows the Text tool, or a selected text it can restyle.
  const showFontRow =
    (drawModeEnabled && tool === "write") || selectedShape?.type === "freetext";
  const displayedFont =
    selectedShape?.type === "freetext" ? selectedShape.font : textFont;
  // Free text's color can be changed after it's written, so show its own.
  const displayedColor =
    selectedShape?.type === "freetext" || selectedShape?.type === "number"
      ? selectedShape.color
      : numbering
        ? numberColor
        : color;

  useEffect(() => {
    redrawSelection();
    window.addEventListener("resize", redrawSelection);
    return () => window.removeEventListener("resize", redrawSelection);
  }, [redrawSelection, tool]);

  const handleDrawModeToggle = useCallback(
    (enabled: boolean) => {
      setDrawModeEnabled(enabled);
      if (!enabled) {
        commitTextInput();
        laserActiveRef.current = false;
        resetDrag();
      }
    },
    [commitTextInput, resetDrag],
  );

  // ── Screenshot workflow ────────────────────────────────────────────────

  /** Discard the screenshot (if any) and go back to Mark screen. */
  const returnToAnnotate = useCallback(() => {
    leaveScreenshot();
    const before = beforeScreenshotRef.current;
    setTool(before.tool);
    handleDrawModeToggle(before.drawMode);
    setUiView("annotate");
  }, [leaveScreenshot, handleDrawModeToggle]);

  /** Capture the area chosen with the Screenshot tool, then open it for editing. */
  const captureRegion = useCallback(
    async (rect: ViewportRect) => {
      setScreenshot({ phase: "capturing" });
      setStatusText("");
      // In the marks' own space: the real scroll in page space, 0,0 when
      // they're fixed on screen.
      const scroll = pageScroll();
      const width = window.innerWidth;
      try {
        const image = await loadImage(await captureTab());
        const ratio = image.naturalWidth / width;
        const shot: Screenshot = {
          image,
          source: {
            x: rect.x * ratio,
            y: rect.y * ratio,
            width: rect.width * ratio,
            height: rect.height * ratio,
          },
          width: rect.width,
          height: rect.height,
          ratio,
        };
        // Marks already on the page come along as editable copies, moved
        // into the screenshot's own coordinates.
        const ox = rect.x + scroll.x;
        const oy = rect.y + scroll.y;
        const area = { left: ox, top: oy, right: ox + rect.width, bottom: oy + rect.height };
        const carried = objectsRef.current
          // Every lit section comes, so a dimmed page stays dimmed.
          .filter(
            (object) =>
              object.type === "section" ||
              boundsIntersect(annotationBounds(object), area),
          )
          .map((object) => translateAnnotation(object, -ox, -oy));
        await lensesReady(carried);
        enterScreenshotDoc(carried);
        // The Screenshot tool (and the presenting tools) aren't offered on
        // the screenshot; start with Arrow, the usual first mark.
        if (LIVE_ONLY_TOOLS.has(toolRef.current)) setTool("arrow");
        setDrawModeEnabled(true);
        setScreenshot({ phase: "edit", shot });
        setUiView("screenshot");
      } catch (error) {
        console.error("[Capann] screenshot failed", error);
        returnToAnnotate();
        setStatusText(
          error instanceof Error && error.message
            ? `Screenshot failed: ${error.message}`
            : "Screenshot failed",
        );
      }
    },
    [captureTab, enterScreenshotDoc, returnToAnnotate],
  );

  const editShot = screenshot?.phase === "edit" ? screenshot.shot : null;

  /** The framed, annotated screenshot at full resolution. */
  const exportScreenshot = useCallback(() => {
    if (!editShot) return null;
    // Flush an open composer so the export has the committed text.
    commitTextInput();
    return renderScreenshot(editShot, frameStyle, objectsRef.current);
  }, [editShot, frameStyle, commitTextInput]);

  const saveScreenshot = useCallback(() => {
    const canvas = exportScreenshot();
    if (!canvas) return;
    const filename = `capann-screenshot-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
    void chrome.runtime
      .sendMessage({
        kind: "download-png",
        dataUrl: canvas.toDataURL("image/png"),
        filename,
      } satisfies ContentToBackgroundMessage)
      .then(() => setStatusText("Saved!"))
      .catch(() => setStatusText("Save failed"));
  }, [exportScreenshot]);

  // Premium: Link shares the screenshot as a 7-day link and copies it. The
  // worker uploads it (the page can't reach the API) and adds it to Saved.
  const [linking, setLinking] = useState(false);
  const shareScreenshotLink = useCallback(() => {
    if (linking) return;
    const canvas = exportScreenshot();
    if (!canvas) return;
    setLinking(true);
    setStatusText("Making a link…");
    void chrome.runtime
      .sendMessage({
        kind: "premium-share-screenshot",
        dataUrl: canvas.toDataURL("image/png"),
      } satisfies ContentToBackgroundMessage)
      .then(async (result: ScreenshotShareResult | undefined) => {
        if (!result?.ok) {
          setStatusText(result?.error ?? "Capann couldn't make a link. Try again.");
          return;
        }
        // Needs the page focused; otherwise the link waits in Saved.
        const copied = await navigator.clipboard
          .writeText(result.link.url)
          .then(() => true, () => false);
        setStatusText(copied ? "Link copied" : "Link ready. Copy it from Saved.");
      })
      .catch(() => setStatusText("Capann couldn't make a link. Try again."))
      .finally(() => setLinking(false));
  }, [exportScreenshot, linking]);

  /** Chrome's side panel; must be called from the click (user gesture). */
  const openSidePanel = useCallback((section: SidePanelSection) => {
    void chrome.runtime
      .sendMessage({ kind: "open-side-panel", section } satisfies ContentToBackgroundMessage)
      .catch(() => undefined);
  }, []);
  /** "Settings" at the bottom of every panel view. */
  const openSettings = useCallback(() => openSidePanel("settings"), [openSidePanel]);
  const openSaved = useCallback(() => openSidePanel("saved"), [openSidePanel]);

  // The frame style is a preference the side panel edits; follow it live.
  const screenshotOpen = uiView === "screenshot";
  useEffect(() => {
    if (!screenshotOpen) return;
    let cancelled = false;
    void loadScreenshotStyle().then((style) => {
      if (!cancelled) setShotStyle(style);
    });
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === "local" && SCREENSHOT_STYLE_KEY in changes)
        setShotStyle(normalizeStyle(changes[SCREENSHOT_STYLE_KEY]!.newValue));
    };
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    onResize();
    chrome.storage.onChanged.addListener(onChanged);
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      chrome.storage.onChanged.removeListener(onChanged);
      window.removeEventListener("resize", onResize);
    };
  }, [screenshotOpen]);

  const shotFit = useMemo(
    () =>
      editShot
        ? fitScreenshot(viewport.width, viewport.height, editShot, frameStyle)
        : null,
    [editShot, viewport, frameStyle],
  );

  // "Annotate screen" plumbing. The chip (separate root) shows the pencil
  // bubble only while `available`, and toggles `panelOpen`; this component
  // reacts by opening/closing draw mode with the panel. The latest-values ref
  // keeps the panel effect keyed on `annotatePanelOpen` alone, so unrelated
  // re-renders cannot reset a tool the presenter deselected.
  const annotateSyncRef = useRef({ annotatingCapture, handleDrawModeToggle });
  useEffect(() => {
    annotateSyncRef.current = { annotatingCapture, handleDrawModeToggle };
  });
  const wasAnnotatingCaptureRef = useRef(false);
  useEffect(() => {
    annotateBridge.setAvailable(annotatingCapture);
    // Leaving the capture (stop/discard/failure) closes the panel and returns
    // pointer events to the page.
    if (wasAnnotatingCaptureRef.current && !annotatingCapture)
      annotateSyncRef.current.handleDrawModeToggle(false);
    wasAnnotatingCaptureRef.current = annotatingCapture;
  }, [annotatingCapture]);
  useEffect(() => {
    const sync = annotateSyncRef.current;
    if (sync.annotatingCapture) sync.handleDrawModeToggle(annotatePanelOpen);
  }, [annotatePanelOpen]);

  // Camera and microphone permission belongs to the extension origin. The
  // recorder cannot prompt, so the panel reports whether a grant is missing.
  const refreshPermissions = useCallback(async () => {
    try {
      const response = (await chrome.runtime.sendMessage({
        kind: "record-permission-state",
      } satisfies ContentToBackgroundMessage)) as MediaPermissionResponse;
      if (response?.ok)
        setMediaPermission({
          camera: response.camera,
          microphone: response.microphone,
        });
    } catch {
      // A missing answer just leaves the previous state in place.
    }
  }, []);

  const prepareRecorder = useCallback(async () => {
    setRecorderPreparation("preparing");
    setRecorderPreparationError("");
    try {
      const response = (await chrome.runtime.sendMessage({
        kind: "record-prewarm",
      } satisfies ContentToBackgroundMessage)) as {
        ok?: boolean;
        error?: string;
      };
      if (!response?.ok)
        throw new Error(
          response?.error ?? "Capann couldn't prepare recording. Try again.",
        );
      setRecorderPreparation("ready");
      void refreshPermissions();
    } catch (error) {
      setRecorderPreparation("failed");
      setRecorderPreparationError(
        error instanceof Error
          ? error.message
          : "Capann couldn't prepare recording. Try again.",
      );
    }
  }, [refreshPermissions]);

  const requestPermissions = useCallback(async () => {
    if (permissionRequested) return;
    setPermissionRequested(true);
    try {
      await chrome.runtime.sendMessage({
        kind: "record-request-permission",
        camera: recordOptions.camera,
        microphone: recordOptions.microphone,
      } satisfies ContentToBackgroundMessage);
    } catch {
      // Nothing else to do; the notice stays visible.
    }
    // Re-enable the button if the window was closed without a decision.
    window.setTimeout(() => setPermissionRequested(false), 1_500);
  }, [permissionRequested, recordOptions.camera, recordOptions.microphone]);

  const startRecording = useCallback(async () => {
    if (startRequested) return;
    if (recorderPreparation !== "ready") {
      void prepareRecorder();
      return;
    }
    setStartRequested(true);
    commitTextInput();
    handleDrawModeToggle(false);
    setUiView("record");
    setRecordingStatus({ state: "idle" });
    // Hide synchronously before asking the worker to start capturing. React
    // effects run after this click; the direct style change guarantees the
    // first captured frame cannot include Capann's controls or annotations.
    //
    // With "Annotate screen" the host must stay visible for the marks, so the
    // hide is state-driven (the panel unmounts via `shellView`). In that case
    // wait for it to paint before the worker mints the stream ID.
    if (!annotateWhileRecording && shadowRoot?.host instanceof HTMLElement)
      shadowRoot.host.style.visibility = "hidden";
    setCaptureHidden(true);
    try {
      if (annotateWhileRecording) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      const response = (await chrome.runtime.sendMessage({
        kind: "record-start",
        ...recordOptions,
      } satisfies ContentToBackgroundMessage)) as {
        ok?: boolean;
        error?: string;
      };
      if (!response?.ok) {
        const status: RecordingStatus = {
          state: "error",
          error: response?.error ?? "Could not start recording.",
          code: "RECORDER_STARTUP_FAILED",
        };
        setRecordingStatus(status);
        setCaptureHidden(false);
        setStartRequested(false);
      }
    } catch (error) {
      setRecordingStatus({
        state: "error",
        error:
          error instanceof Error ? error.message : "Could not start recording.",
        code: "RECORDER_STARTUP_FAILED",
      });
      setCaptureHidden(false);
      setStartRequested(false);
    }
  }, [
    annotateWhileRecording,
    commitTextInput,
    handleDrawModeToggle,
    recordOptions,
    recorderPreparation,
    prepareRecorder,
    shadowRoot,
    startRequested,
  ]);

  // Start → a countdown on screen → `startRecording` at zero. The countdown
  // runs before the capture sequence, so it is never in the video and the
  // short-lived stream ID is only minted once it ends (see the fusion note).
  const requestRecording = useCallback(() => {
    if (startRequested || countdown !== null) return;
    if (recorderPreparation !== "ready") {
      void prepareRecorder();
      return;
    }
    commitTextInput();
    handleDrawModeToggle(false);
    setCountdown(countdownSeconds);
    // The recorder gets the camera, microphone, and encoder ready during the
    // countdown, so the capture starts at zero instead of seconds after it.
    void chrome.runtime
      .sendMessage({ kind: "record-arm", ...recordOptions } satisfies ContentToBackgroundMessage)
      .catch(() => undefined);
  }, [
    commitTextInput,
    countdown,
    countdownSeconds,
    handleDrawModeToggle,
    prepareRecorder,
    recordOptions,
    recorderPreparation,
    startRequested,
  ]);
  const cancelCountdown = useCallback(() => setCountdown(null), []);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      void startRecording();
      return;
    }
    const timer = window.setTimeout(
      () => setCountdown((left) => (left === null ? null : left - 1)),
      1_000,
    );
    return () => window.clearTimeout(timer);
  }, [countdown, startRecording]);

  // Leaving the Record view (Back, Close, the shortcut) cancels the countdown.
  useEffect(() => {
    if (uiView !== "record") setCountdown(null);
  }, [uiView]);

  // A countdown that ends without starting a capture (Cancel, Esc, leaving the
  // Record view, a recorder that wasn't ready) releases what record-arm got
  // ready, so the camera doesn't stay on. Reaching zero starts the capture in
  // the same render (`startRequested`), which adopts it instead.
  const counting = countdown !== null;
  const wasCountingRef = useRef(false);
  useEffect(() => {
    if (wasCountingRef.current && !counting && !startRequested)
      void chrome.runtime
        .sendMessage({ kind: "record-disarm" } satisfies ContentToBackgroundMessage)
        .catch(() => undefined);
    wasCountingRef.current = counting;
  }, [counting, startRequested]);

  // Esc cancels the countdown, before any other Esc handling (the page's own
  // included): capture phase on window, and the event stops here.
  useEffect(() => {
    if (!counting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setCountdown(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [counting]);

  // Create the offscreen document while the user chooses recording options.
  // Getting the recorder ready up front means the tab stream ID can be handed
  // over immediately, before Chrome's short-lived IDs expire.
  useEffect(() => {
    if (uiView !== "record" || recorderPreparation !== "idle") return;
    void prepareRecorder();
  }, [uiView, recorderPreparation, prepareRecorder]);

  // Initialize
  useEffect(() => {
    const init = async () => {
      try {
        const response = (await chrome.runtime.sendMessage({
          kind: "get-tab-id",
        } satisfies ContentToBackgroundMessage)) as GetTabIdResponse;
        setTabId(response.tabId);
        setRecordingStatus(response.recordingStatus);
        const isRecording =
          response.recordingStatus.state === "recording" ||
          response.recordingStatus.state === "paused" ||
          response.recordingStatus.state === "starting";
        setCaptureHidden(isRecording);
        if (isRecording) setUiView("record");
      } catch {
        setTabId(-1);
        setCaptureHidden(false);
      }
    };
    void init();
  }, []);

  // Recording's single source of truth for overlay visibility. Hiding the
  // shadow-root host hides everything at once: canvases, shell, timer/mask
  // chips, and any active text input.
  //
  // PNG export deliberately bypasses this effect: it toggles the same host
  // style for one capture and restores it from `captureHidden` afterwards.
  // Do not move export onto this effect unless it can also preserve the
  // recorder's desired state.
  useEffect(() => {
    if (shadowRoot?.host instanceof HTMLElement) {
      shadowRoot.host.style.visibility = overlayVisible ? "visible" : "hidden";
    }
  }, [overlayVisible, shadowRoot]);

  // Restore state when tabId changes
  useEffect(() => {
    if (tabId >= 0) {
      void restoreState();
    }
  }, [tabId, restoreState]);

  // Save state when objects change
  useEffect(() => {
    scheduleSave();
  }, [objects, scheduleSave]);

  // Redraw objects when they change. Marks added on top of what the layer
  // shows (a new mark, a duplicate) are drawn alone instead of redrawing all.
  useEffect(() => {
    const drawn = drawnRef.current;
    const ctx = objectsCanvasRef.current?.getContext("2d");
    // Without a canvas nothing is drawn, so nothing counts as shown.
    drawnRef.current = ctx ? { objects, editingId } : null;
    if (
      ctx &&
      drawn &&
      // Lit sections are one layer over every mark, so all of it is redrawn.
      !objects.some((object) => object.type === "section") &&
      editingId === null &&
      drawn.editingId === null &&
      objects.length > drawn.objects.length &&
      drawn.objects.every((object, index) => objects[index] === object)
    ) {
      drawAnnotations(ctx, objects.slice(drawn.objects.length));
      return;
    }
    redrawObjects();
  }, [redrawObjects, objects, editingId]);

  // Update pointer mode when tool or drawMode changes
  useEffect(() => {
    updatePointerMode();
  }, [updatePointerMode]);

  // Countdown timer ticks at the shell level, independent of the active view.
  useEffect(() => {
    if (timerOn) {
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => (s > 0 ? s - 1 : 0));
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [timerOn]);

  // Clear status text after timeout ("Making a link…" stays until it's made).
  useEffect(() => {
    if (statusText && !linking) {
      const timer = setTimeout(() => setStatusText(""), 2500);
      return () => clearTimeout(timer);
    }
  }, [statusText, linking]);

  // Handle window resize. A real resize clears the live layer, so the
  // selection frame is drawn again after it.
  useEffect(() => {
    const onResize = () => {
      resizeCanvases();
      redrawSelection();
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [resizeCanvases, redrawSelection]);

  // Annotations are in page coordinates and the canvases are viewport-sized
  // (learn/canvas.md), so scrolling shifts both layers' transforms and redraws
  // from data. Chrome dispatches scroll at most once per frame, so this runs
  // synchronously. An in-progress drag preview reappears on the next move.
  const handleScrollRef = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    handleScrollRef.current = () => {
      const objectsCtx = objectsCanvasRef.current?.getContext("2d");
      const liveCtx = liveCanvasRef.current?.getContext("2d");
      if (objectsCtx) setPageTransform(objectsCtx);
      if (liveCtx) setPageTransform(liveCtx);
      redrawObjects();
      redrawSelection();
      if (editorRef.current) positionTextEditor(editorRef.current);
      freeEditorRef.current?.layout();
    };
  }, [redrawObjects, redrawSelection]);

  // Screenshot editing: point page-space at the fitted screenshot (or back at
  // the page), then re-apply both canvas transforms and redraw. Runs before
  // paint, so annotations never flash in the wrong space.
  useLayoutEffect(() => {
    setImageSpace(
      editShot && shotFit
        ? {
            originX: shotFit.frameX + shotFit.layout.image.x * shotFit.scale,
            originY: shotFit.frameY + shotFit.layout.image.y * shotFit.scale,
            scale: shotFit.scale,
            width: editShot.width,
            height: editShot.height,
            radius: frameStyle.radius,
          }
        : null,
    );
    handleScrollRef.current();
  }, [editShot, shotFit, frameStyle.radius]);
  // A placed lens's picture arrives after a reload: draw it.
  useEffect(() => onLensDecoded(() => handleScrollRef.current()), []);
  // Never leave the page drawing in a screenshot's space.
  useEffect(() => () => setImageSpace(null), []);

  // Scrolling marks are Premium. The page's document is in "page" space
  // (scrolls with the page) or "screen" space (fixed on screen), and stays in
  // the space it was drawn in:
  // - with Premium, a screen-space document moves into page space at once,
  //   shifted by the current scroll so nothing jumps;
  // - without it, a page-space document keeps scrolling until it is empty
  //   (cleared, or never drawn), so a lapsed subscription never strands
  //   marks off screen.
  // Undo history moves with the document. Skipped while a screenshot holds
  // the live document; it runs again when the page's document is back.
  const wantedSpace: AnnotationSpace = premiumOn ? "page" : "screen";
  useEffect(() => {
    if (docSpace === wantedSpace || screenshot !== null) return;
    if (wantedSpace === "screen" && objects.length > 0) return;
    // Converting moves positions, so an open composer is committed first.
    commitTextInput();
    const scroll = { x: window.scrollX, y: window.scrollY };
    const sign = wantedSpace === "page" ? 1 : -1;
    const dx = sign * scroll.x;
    const dy = sign * scroll.y;
    if (dx !== 0 || dy !== 0) {
      const shift = (list: AnnotationObject[]) =>
        list.map((object) => translateAnnotation(object, dx, dy));
      const next = shift(objectsRef.current);
      objectsRef.current = next;
      setObjects(next);
      setPast((states) => states.map(shift));
      setFuture((states) => states.map(shift));
    }
    setDocSpace(wantedSpace);
  }, [docSpace, wantedSpace, objects.length, screenshot, commitTextInput]);

  // Point page-space at the document's space before anything draws, then
  // re-apply both canvas transforms and redraw.
  useLayoutEffect(() => {
    setScrollWithPage(docSpace === "page");
    handleScrollRef.current();
  }, [docSpace]);
  useEffect(() => () => setScrollWithPage(true), []);

  // Without Premium, scrolling with marks on screen offers it once per page.
  const [fixedScrollSeen, setFixedScrollSeen] = useState(false);
  const [scrollNudgeDismissed, setScrollNudgeDismissed] = useState(false);
  const fixedScrollSeenRef = useRef(false);
  useEffect(() => {
    const onScroll = () => {
      // Marks fixed on screen don't move: nothing to redraw.
      if (!scrollsWithPage() && !parkedDocRef.current) {
        if (!fixedScrollSeenRef.current && objectsRef.current.length > 0) {
          fixedScrollSeenRef.current = true;
          setFixedScrollSeen(true);
        }
        return;
      }
      handleScrollRef.current();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The laser is the pointer: hide the page's own cursor so only the red dot
  // shows. The canvas is click-through for this tool, so the cursor belongs to
  // whatever page element is underneath; a document-level rule is the only way
  // to hide it. It skips Capann's two hosts so the panel and chip keep theirs
  // (`all: initial` on the hosts stops the page rule being inherited), and it
  // is removed on every exit path.
  const laserOn = drawModeEnabled && tool === "laser" && overlayVisible;
  useEffect(() => {
    if (!laserOn) return;
    const style = document.createElement("style");
    style.textContent =
      "*:not(#capann-host):not(#capann-recording-host){cursor:none !important}";
    document.documentElement.append(style);
    return () => style.remove();
  }, [laserOn]);

  // Zoom lens snapshot. The lens shows a capture of the page (taken through
  // `captureTab`, so the overlay is hidden for it) with the annotations drawn
  // on top as vectors. Retaken after scrolling, resizing, or clicking the
  // page, or moving the panel, at most about twice a second (Chrome's
  // captureVisibleTab limit). Each retake hides the marks and the lens for
  // about 0.15 s. The panel stays, in the picture too, so picking Zoom doesn't
  // make it blink; it is hidden as well only when a lens is placed beside it,
  // or when a screen mask (which would cover the page) is on.
  const zoomActive =
    drawModeEnabled && tool === "zoom" && overlayVisible && !screenshotOpen;
  useEffect(() => {
    if (!zoomActive) {
      // Closed, not just dropped: the pixels go now instead of whenever memory
      // is next collected.
      lensSnapshotRef.current?.image.close();
      lensSnapshotRef.current = null;
      pendingLensRef.current = null;
      return;
    }
    let disposed = false;
    let timer = 0;
    let lastAt = -Infinity;
    let inFlight = false;
    let pending = false;
    let clean = false;
    const take = async () => {
      if (disposed) return;
      if (inFlight) {
        pending = true;
        return;
      }
      inFlight = true;
      lastAt = performance.now();
      const scroll = { x: window.scrollX, y: window.scrollY };
      const width = window.innerWidth;
      const keepPanel = !clean && !maskShownRef.current;
      clean = false;
      const covered: CoveredArea[] = keepPanel
        ? [...(shadowRoot?.querySelectorAll("[data-capann-panel]") ?? [])].map(
            (element) => {
              const { left, top, right, bottom } = element.getBoundingClientRect();
              return {
                left: left - PANEL_SHADOW_REACH,
                top: top - PANEL_SHADOW_REACH,
                right: right + PANEL_SHADOW_REACH,
                bottom: bottom + PANEL_SHADOW_REACH,
              };
            },
          )
        : [];
      try {
        // Only the decoded pixels are kept, not the PNG they came in.
        const image = await createImageBitmap(
          await loadImage(await captureTab(keepPanel)),
        );
        if (disposed) image.close();
        else {
          lensSnapshotRef.current?.image.close();
          lensSnapshotRef.current = {
            image,
            scrollX: scroll.x,
            scrollY: scroll.y,
            ratio: image.width / width,
            covered,
          };
          // A click on the page that came before its picture.
          if (pendingLensRef.current) placeLensRef.current(pendingLensRef.current);
        }
      } catch {
        // Keep the previous snapshot; the next trigger tries again.
      } finally {
        inFlight = false;
        if (pending && !disposed) {
          pending = false;
          schedule(0);
        }
      }
    };
    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      const wait = Math.max(delay, LENS_RETAKE_GAP_MS - (performance.now() - lastAt));
      timer = window.setTimeout(() => void take(), wait);
    };
    const host = shadowRoot?.host;
    const onSettle = () => schedule(250);
    // A click on the page may change it; a click on Capann's panel doesn't.
    const onClick = (event: MouseEvent) => {
      if (event.target !== host) schedule(400);
    };
    schedule(0);
    retakeLensRef.current = (wantClean) => {
      if (wantClean) clean = true;
      schedule(wantClean ? 0 : 250);
    };
    window.addEventListener("scroll", onSettle, { passive: true });
    window.addEventListener("resize", onSettle);
    window.addEventListener("click", onClick, true);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onSettle);
      window.removeEventListener("resize", onSettle);
      window.removeEventListener("click", onClick, true);
      retakeLensRef.current = () => undefined;
    };
  }, [zoomActive, captureTab, shadowRoot]);
  // The panel is in the lens's picture: moving it, or changing the mask, dates it.
  useEffect(() => {
    retakeLensRef.current(false);
  }, [panelPosition, maskOn, maskMode]);

  // Handle window pointer move for laser/spotlight/zoom
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      cursorRef.current = { x: e.clientX, y: e.clientY };
      if (
        drawModeEnabled &&
        (tool === "laser" || tool === "spotlight" || tool === "zoom")
      ) {
        laserActiveRef.current = true;
        if (tool === "laser") {
          laserTrailRef.current.push({
            point: cursorRef.current,
            time: performance.now(),
          });
        }
      }
    };

    const handlePointerLeave = () => {
      laserActiveRef.current = false;
    };

    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    window.addEventListener("pointerleave", handlePointerLeave);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, [drawModeEnabled, tool]);

  // Handle Escape (exit draw mode, keep marks), Ctrl/Cmd+D (duplicate), and
  // Delete/Backspace (delete selected). Esc never clears annotations or closes
  // the panel — it only returns pointer events to the page. Ctrl+D is handled
  // in-page (not a manifest command) because Chrome reserves it for bookmarks;
  // preventDefault stops the bookmark tab from opening. Meta+D covers macOS.
  //
  // The `!captureHidden` guard matters: while the overlay is hidden for a
  // recording the user cannot see draw mode, so Escape must not silently
  // change it behind their back.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The text composer owns the keyboard while it is open. Checking the
      // shadow root's activeElement is required because events crossing the
      // shadow boundary are retargeted to the host — `e.target` cannot reveal
      // that the user is typing inside the composer, so a bare Backspace would
      // otherwise delete an annotation instead of a character.
      const focused = shadowRoot?.activeElement as HTMLElement | null;
      const typing =
        editorRef.current !== null ||
        (focused !== null &&
          (focused.tagName === "INPUT" ||
            focused.tagName === "TEXTAREA" ||
            focused.isContentEditable));
      if (typing) return;

      if (e.key === "Escape" && drawModeEnabled && overlayVisible)
        setDrawModeEnabled(false);
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === "d" || e.key === "D") &&
        !e.shiftKey &&
        !e.altKey
      ) {
        e.preventDefault();
        duplicateSelected();
      }
      // Windows labels the key "Delete"; Mac labels Backspace as "delete".
      // Requiring draw mode keeps plain Backspace navigation working whenever
      // annotations are merely on screen rather than being edited.
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        drawModeEnabled &&
        overlayVisible &&
        selectedId
      ) {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    drawModeEnabled,
    overlayVisible,
    duplicateSelected,
    deleteSelected,
    selectedId,
    shadowRoot,
  ]);

  const screenshotEditing = editShot !== null;
  // The Screenshot tool's drag-to-select layer: Mark screen with the tool on,
  // and no capture already under way. Never during a recording.
  const screenshotSelecting =
    uiView === "annotate" &&
    drawModeEnabled &&
    tool === "screenshot" &&
    screenshot === null &&
    !annotatingCapture;

  // The side panel's Screenshot tab only works while the tab it's looking at
  // has a screenshot open. It asks (`screenshot-editing-query`) when it opens
  // or the active tab changes, and hears changes as they happen. The page is
  // the only source of truth, so a reload or a closed tab can't leave a stale
  // flag behind. Only changes are broadcast: an idle page load never wakes the
  // service worker.
  const screenshotEditingRef = useRef(false);
  useEffect(() => {
    // Only the premium build has a side panel to tell.
    if (!PREMIUM_ENABLED) return;
    if (screenshotEditingRef.current === screenshotEditing) return;
    screenshotEditingRef.current = screenshotEditing;
    void chrome.runtime
      .sendMessage({
        kind: "screenshot-editing",
        editing: screenshotEditing,
      } satisfies ContentToBackgroundMessage)
      .catch(() => undefined);
  }, [screenshotEditing]);
  useEffect(() => {
    const onQuery = (
      message: BackgroundToContentMessage,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response: ScreenshotEditingResponse) => void,
    ) => {
      if (message?.kind !== "screenshot-editing-query") return false;
      sendResponse({ editing: screenshotEditingRef.current });
      return false;
    };
    chrome.runtime.onMessage.addListener(onQuery);
    return () => chrome.runtime.onMessage.removeListener(onQuery);
  }, []);

  // Handle extension action, keyboard, and recorder status messages.
  // Alt+Shift+S (toggle-capann-ui) only toggles draw mode while the panel
  // is open; when closed it opens the chooser. It never closes the panel.
  //
  // This listener is a fusion seam: annotation commands (toggle-capann-ui,
  // clear-annotations, cycle-tool) and recorder lifecycle (recording-*) arrive
  // on the same channel. A new case must not assume the other domain's state,
  // and `recording-status` stays the only writer of `captureHidden` here.
  useEffect(() => {
    const handleMessage = (message: BackgroundToContentMessage) => {
      switch (message.kind) {
        case "toggle-capann-ui":
          if (uiView === "closed") {
            setUiView("chooser");
          } else if (uiView === "chooser") {
            setUiView("annotate");
            setDrawModeEnabled(true);
          } else if (uiView === "annotate" || screenshotEditing) {
            handleDrawModeToggle(!drawModeEnabled);
          }
          // Record view owns its shortcuts (pause/resume/discard); ignore.
          break;
        case "clear-annotations":
          handleClear();
          break;
        case "recording-prepare-hide": {
          // Hide the Capann host before capture starts so controls and
          // annotations cannot enter the recording.
          setCaptureHidden(true);
          break;
        }
        case "recording-prepare-show": {
          // Show the Capann host again when recording didn't start.
          setCaptureHidden(false);
          break;
        }
        case "cycle-tool":
          cycleTool();
          break;
        case "recording-permission": {
          setMediaPermission({
            camera: message.camera,
            microphone: message.microphone,
          });
          // The worker replaced the recorder so the new grant applies; prepare
          // it again from a clean state.
          setRecorderPreparation("idle");
          setRecorderPreparationError("");
          break;
        }
        case "recording-status": {
          setRecordingStatus(message.status);
          if (message.status.state === "saving" && message.status.limitReached)
            setLimitStopped(message.status.sessionId);
          const active =
            message.status.state === "recording" ||
            message.status.state === "paused" ||
            message.status.state === "starting";
          setCaptureHidden(active);
          if (!active) {
            setStartRequested(false);
            setUiView("record");
            setStatusText(
              message.status.state === "saving"
                ? message.status.limitReached
                  ? `Recording stopped at ${FREE_RECORDING_LIMIT_LABEL}, the free limit. Saving video`
                  : "Saving video"
                : message.status.state === "saved"
                ? "Recording saved"
                : message.status.state === "sharing"
                  ? "Creating your link"
                  : message.status.state === "discarded"
                    ? "Recording discarded"
                    : message.status.state === "error"
                      ? message.status.error
                      : "",
            );
          }
          break;
        }
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [
    handleClear,
    cycleTool,
    uiView,
    drawModeEnabled,
    handleDrawModeToggle,
    screenshotEditing,
  ]);

  // Recording-driven hide, applied to the rendered subtree so React state and
  // the host style above cannot disagree. `savePng` does not go through this:
  // it hides the host for one capture and restores it, without touching this
  // flag.
  const hiddenByCapture = overlayVisible
    ? undefined
    : { visibility: "hidden" as const };
  // Which panel view is on screen. During an annotated capture the panel
  // belongs to the chip's pencil bubble: hidden by default so it never enters
  // the video, and the Annotate view while the bubble has it open.
  // While choosing a screenshot area (and capturing it) the panel steps aside.
  const shellView: typeof uiView = annotatingCapture
    ? annotatePanelOpen
      ? "annotate"
      : "closed"
    : uiView === "screenshot" && !screenshotEditing
      ? "closed"
      : uiView;
  const hidePanelDuringCapture = () => annotateBridge.setPanelOpen(false);

  // Closing fades the panel out. The shell unmounts the moment `shellView`
  // becomes "closed", so remember what was showing and keep it mounted, fading,
  // for PANEL_FADE_MS. Layout effect: no frame is painted without the panel in
  // between. Starting a capture skips the fade — the panel must already be off
  // screen when the stream ID is minted (see the capture invariant).
  const [closingView, setClosingView] = useState<typeof uiView | null>(null);
  const prevShellViewRef = useRef(shellView);
  const startRequestedRef = useRef(startRequested);
  startRequestedRef.current = startRequested;
  useLayoutEffect(() => {
    const prev = prevShellViewRef.current;
    prevShellViewRef.current = shellView;
    if (shellView !== "closed") {
      setClosingView(null);
      return;
    }
    if (prev === "closed" || startRequestedRef.current) return;
    setClosingView(prev);
    const timer = window.setTimeout(() => setClosingView(null), PANEL_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [shellView]);
  const panelClosing = shellView === "closed" && closingView !== null;
  // A tool button can unmount under the pointer (view switch, the editor
  // hiding live-only tools) without a mouseleave; drop its preview then.
  useEffect(() => {
    setPreviewTool(null);
  }, [shellView]);
  const panelView = panelClosing ? closingView : shellView;
  const closeUi = () => {
    leaveScreenshot();
    setUiView("closed");
    // Closing is the reset point: the panel returns to its docked corner the
    // next time it opens.
    setPanelPosition(null);
    handleDrawModeToggle(false);
  };
  const recordingIsActive =
    recordingStatus.state === "recording" ||
    recordingStatus.state === "paused" ||
    recordingStatus.state === "starting";
  // The capture is over and the recorder is finishing the file: Start waits.
  const savingVideo = recordingStatus.state === "saving";
  // Without Premium a recording stops and saves at the free limit (the worker
  // decides, the recorder enforces). Not said until the account has loaded, so
  // a paid presenter never sees it flash.
  const recordingLimited = !premiumOn && (!PREMIUM_ENABLED || premium.account !== null);
  // The recording being saved, or just saved, stopped at that limit.
  const stoppedAtLimit =
    limitStopped !== null &&
    (recordingStatus.state === "saving" || recordingStatus.state === "saved") &&
    recordingStatus.sessionId === limitStopped;

  // The panel's choices carry over between pages, tabs, and restarts
  // (remembered.ts). The Screenshot tool is a step, not a way of drawing, so
  // while it is picked the tool remembered stays the one before it. They are
  // applied again whenever the panel opens with no recording running, so a
  // choice made in another tab carries over, but never mid-recording: the
  // Record toggles must keep showing what is being recorded.
  const rememberedChoices = {
    ...(tool === "screenshot" ? {} : { tool }),
    color,
    strokeWidth,
    headStyle,
    filled,
    textFont,
    zoomLevel,
    lensSize,
    spotlightMode,
    zoomMode,
    numberColor,
    camera: recordOptions.camera,
    microphone: recordOptions.microphone,
    tabAudio: recordOptions.tabAudio,
  };
  const applyRemembered = useCallback((choices: Partial<RememberedChoices>) => {
    if (choices.tool) setTool(choices.tool);
    if (choices.color) setColor(choices.color);
    if (choices.strokeWidth !== undefined) setStrokeWidth(choices.strokeWidth);
    if (choices.headStyle) setHeadStyle(choices.headStyle);
    if (choices.filled !== undefined) setFilled(choices.filled);
    if (choices.textFont) setTextFont(choices.textFont);
    if (choices.zoomLevel !== undefined) setZoomLevel(choices.zoomLevel);
    if (choices.lensSize) setLensSize(choices.lensSize);
    if (choices.spotlightMode) setSpotlightMode(choices.spotlightMode);
    if (choices.zoomMode) setZoomMode(choices.zoomMode);
    if (choices.numberColor) setNumberColor(choices.numberColor);
    setRecordOptions((options) => {
      const next = {
        camera: choices.camera ?? options.camera,
        microphone: choices.microphone ?? options.microphone,
        tabAudio: choices.tabAudio ?? options.tabAudio,
      };
      return next.camera === options.camera &&
        next.microphone === options.microphone &&
        next.tabAudio === options.tabAudio
        ? options
        : next;
    });
  }, []);
  useRememberedChoices(
    rememberedChoices,
    applyRemembered,
    uiView !== "closed" && !recordingIsActive,
  );
  // Options are on by default, so a fresh install needs one grant before the
  // camera bubble or microphone audio can be included.
  const missingPermissions: ("camera" | "microphone")[] = [];
  if (mediaPermission) {
    if (recordOptions.camera && mediaPermission.camera !== "granted")
      missingPermissions.push("camera");
    if (recordOptions.microphone && mediaPermission.microphone !== "granted")
      missingPermissions.push("microphone");
  }
  const warn = seconds < 120;

  // Render fallback notices for unavailable inputs during recording.
  const renderUnavailableNotices = () => {
    const status = recordingStatus as { unavailable?: string[] };
    if (!status.unavailable || status.unavailable.length === 0) return null;
    return status.unavailable.map((item: string) => {
      let message = "";
      if (item === "camera")
        message =
          "Camera unavailable — your recording will continue without the camera bubble.";
      else if (item === "microphone")
        message =
          "Microphone unavailable — your recording will continue without microphone audio.";
      else if (item === "tab audio")
        message =
          "Tab audio unavailable — your recording will continue without audio from this tab.";
      else
        message = `${item} unavailable — your recording will continue without it.`;
      return (
        <p
          key={item}
          role="status"
          style={{ color: "#F5F5F7", fontSize: 11, margin: "8px 0 0" }}
        >
          {message}
        </p>
      );
    });
  };

  // Annotate undo/redo/duplicate/delete live in the shared shell header.
  // Duplicate and Delete only show when an annotation is selected (which
  // includes right after drawing, since new marks auto-select).
  const annotateActions = (
    <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
      <HeaderIcon
        title="Undo"
        path={UNDO_ICON}
        onClick={handleUndo}
        disabled={past.length === 0}
      />
      <HeaderIcon
        title="Redo"
        path={REDO_ICON}
        onClick={handleRedo}
        disabled={future.length === 0}
      />
      {selectedId && (
        <>
          <HeaderIcon
            title="Duplicate selected (Ctrl/Cmd+D)"
            path={DUPLICATE_ICON}
            onClick={duplicateSelected}
          />
          <HeaderIcon
            title="Delete selected (Delete or Backspace)"
            path={DELETE_ICON}
            onClick={deleteSelected}
          />
        </>
      )}
    </div>
  );

  // Panel header: a hovered tool's name and caption, else the active tool's.
  const headerTool = previewTool ?? (drawModeEnabled ? tool : null);

  // Shared by the Annotate and Screenshot panels: the same tools either way.
  const controlProps = {
    onToolPreview: setPreviewTool,
    onToolChange: handleToolChange,
    onColorChange: changeColor,
    onWidthChange: changeWidth,
    onWidthEditStart: beginWidthEdit,
    onWidthEditComplete: finishWidthEdit,
    onHeadStyleChange: setHeadStyle,
    onFilledChange: setFilled,
    onClear: handleClear,
    onDrawModeToggle: handleDrawModeToggle,
    onStartTimer: startTimer,
    onAddMask: addMask,
    timerOn,
    maskOn,
    drawModeEnabled,
    currentTool: tool,
    currentColor: displayedColor,
    currentWidth: displayedWidth,
    currentHeadStyle: headStyle,
    currentFilled: filled,
    statusText,
    currentFont: displayedFont,
    onFontChange: changeFont,
    showFontRow,
    spotlightMode,
    onSpotlightModeChange: setSpotlightMode,
    zoomMode,
    onZoomModeChange: setZoomMode,
    zoomLevel,
    lensSize,
    onZoomLevelChange: setZoomLevel,
    onLensSizeChange: setLensSize,
  };

  return (
    <>
      <style>{`
        .canvas-wrapper {
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 2147483646;
        }
        /* The bitmaps are innerWidth × innerHeight, which counts a visible
           scrollbar; 100% leaves it out and would squeeze every mark. */
        .canvas-wrapper canvas {
          width: 100vw;
          height: 100vh;
        }
        canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }
        .capann-size-slider:focus-visible .capann-size-thumb {
          box-shadow: 0 0 0 2px #1C1C20, 0 0 0 4px #A78BFA;
        }
        .record-option-toggle:focus-visible {
          outline: 2px solid #A78BFA;
          outline-offset: 3px;
          border-radius: 8px;
        }
        .text-composer {
          position: fixed;
          z-index: 2147483647;
          transform-origin: 0 0;
          font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
          font-weight: 500;
        }
        .text-composer-bg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          overflow: visible;
          pointer-events: none;
          filter: drop-shadow(0 10px 26px rgba(0, 0, 0, 0.38));
        }
        .text-composer-body {
          fill: rgba(28, 28, 32, 0.96);
          stroke: rgba(255, 255, 255, 0.15);
          stroke-width: 1;
          transition: stroke 140ms cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        .text-composer:focus-within .text-composer-body {
          stroke: #A78BFA;
        }
        .text-composer-input {
          position: relative;
          z-index: 1;
          display: block;
          width: 100%;
          height: auto;
          box-sizing: border-box;
          border: 0;
          outline: none;
          background: transparent;
          color: #F5F5F7;
          caret-color: #A78BFA;
          resize: none;
          overflow-y: hidden;
          font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
          font-weight: 500;
        }
        .text-composer-input::placeholder {
          color: #8B8B93;
          opacity: 1;
        }
        .text-composer-input::selection {
          background: rgba(167, 139, 250, 0.4);
        }
        .text-composer-input::-webkit-scrollbar {
          width: 6px;
        }
        .text-composer-input::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.18);
          border-radius: 999px;
        }
        .text-composer-send {
          position: absolute;
          z-index: 2;
          width: 30px;
          height: 30px;
          padding: 0;
          border: 0;
          border-radius: 999px;
          display: grid;
          place-items: center;
          background: rgba(28, 28, 32, 0.96);
          border: 1px solid rgba(255, 255, 255, 0.15);
          color: #A78BFA;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.32);
          cursor: pointer;
          transition:
            transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1),
            opacity 120ms cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        .text-composer-send:disabled {
          opacity: 0.35;
          cursor: default;
          box-shadow: none;
        }
        .text-composer-send:not(:disabled):hover {
          transform: scale(1.06);
        }
        .free-text-composer {
          position: fixed;
          z-index: 2147483647;
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          outline: 1px dashed rgba(167, 139, 250, 0.9);
          outline-offset: 5px;
          border-radius: 2px;
          resize: none;
          overflow: hidden;
          white-space: pre;
          transform-origin: 0 0;
        }
        .capann-spinner {
          width: 12px;
          height: 12px;
          flex: none;
          border-radius: 999px;
          border: 2px solid rgba(255,255,255,0.18);
          border-top-color: #A78BFA;
          animation: capannSpin 800ms linear infinite;
        }
        @keyframes capannSpin { to { transform: rotate(360deg); } }
        .capann-text-link {
          padding: 0;
          border: 0;
          background: none;
          color: #F5F5F7;
          font: inherit;
          text-decoration: underline;
          text-decoration-color: rgba(245,245,247,0.3);
          text-underline-offset: 3px;
          cursor: pointer;
        }
        .capann-text-link:hover { text-decoration-color: #F5F5F7; }
        .capann-text-link:focus-visible { outline: 2px solid #A78BFA; outline-offset: 2px; border-radius: 2px; }
        @media (prefers-reduced-motion: reduce) {
          .capann-spinner { animation-duration: 2400ms; }
        }
        .free-text-composer::placeholder {
          color: rgba(139, 139, 147, 0.85);
          opacity: 1;
        }
      `}</style>
      <div style={hiddenByCapture}>
        {panelView === "chooser" && (
          <CapannShell
            title="Capann"
            subtitle="Choose a workspace"
            showBack={false}
            onBack={goBackToChooser}
            onClose={closeUi}
            position={panelPosition}
            onPositionChange={setPanelPosition}
            closing={panelClosing}
            onOpenSettings={openSettings}
          >
            <div style={{ display: "grid", gap: 8 }}>
               <button
                onClick={() => {
                  setUiView("annotate");
                  handleDrawModeToggle(false);
                }}
                style={{ ...SHELL_BUTTON, textAlign: "left" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <PencilSimpleIcon size={20} weight="fill" />
                  <span>Mark screen</span>
                </div>
                <span
                  style={{
                    display: "block",
                    margin: "5px 0 0 24px",
                    color: "#8B8B93",
                    fontSize: 11,
                  }}
                >
                  Draw and mark up this tab
                </span>
              </button>

              <button
                onClick={() => {
                  setStatusText("");
                  setRecordingStatus({ state: "idle" });
                  setUiView("record");
                }}
                style={{ ...SHELL_BUTTON, textAlign: "left" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <RecordIcon size={20} weight="fill" />
                  <span>Record</span>
                </div>
                <span
                  style={{
                    display: "block",
                    margin: "5px 0 0 24px",
                    color: "#8B8B93",
                    fontSize: 11,
                  }}
                >
                  Capture this tab with camera and audio
                </span>
              </button>

            </div>
          </CapannShell>
        )}

        {panelView === "annotate" && (
          <CapannShell
            title={headerTool ? TOOL_LABELS[headerTool] : "Mark screen"}
            subtitle={
              headerTool ? TOOL_CAPTIONS[headerTool] : "Pick a tool to start drawing"
            }
            label="Mark screen"
            showBack={!annotatingCapture}
            onBack={goBackToChooser}
            onClose={annotatingCapture ? hidePanelDuringCapture : closeUi}
            actions={annotateActions}
            position={panelPosition}
            onPositionChange={setPanelPosition}
            closing={panelClosing}
            onOpenSettings={annotatingCapture ? undefined : openSettings}
          >
            <AnnotateControls
              {...controlProps}
              onSavePng={() => void savePng()}
              hiddenTools={annotatingCapture ? NO_SCREENSHOT_TOOLS : undefined}
            />
            {/* Never in a recording: the panel can be on screen in one. */}
            {PREMIUM_ENABLED &&
              !premiumOn &&
              docSpace === "screen" &&
              fixedScrollSeen &&
              !scrollNudgeDismissed &&
              objects.length > 0 &&
              !annotatingCapture && (
                <ScrollNudge
                  account={premium.account}
                  onGetPremium={openRecordView}
                  onDismiss={() => setScrollNudgeDismissed(true)}
                />
              )}
          </CapannShell>
        )}

        {panelView === "screenshot" && (
          <CapannShell
            title={headerTool ? TOOL_LABELS[headerTool] : "Screenshot"}
            subtitle={
              headerTool ? TOOL_CAPTIONS[headerTool] : "Pick a tool to mark it up"
            }
            label="Screenshot"
            showBack
            onBack={returnToAnnotate}
            onClose={closeUi}
            actions={annotateActions}
            position={panelPosition}
            onPositionChange={setPanelPosition}
            closing={panelClosing}
            onOpenSettings={openSettings}
          >
            <AnnotateControls
              {...controlProps}
              mode="screenshot"
              hiddenTools={LIVE_ONLY_TOOLS}
              onSavePng={saveScreenshot}
              // Links are Premium too: absent in the free build, locked (it
              // opens the side panel's sign-in and upgrade) without Premium.
              onLink={
                PREMIUM_ENABLED
                  ? premiumOn
                    ? shareScreenshotLink
                    : () => openSidePanel("screenshot")
                  : undefined
              }
              linkLocked={!premiumOn}
              linkBusy={linking}
              // Styling is Premium: the free build has no Style button; an
              // unpaid account gets it locked, and the side panel offers
              // sign-in and upgrade instead of the controls.
              onOpenStyle={
                PREMIUM_ENABLED ? () => openSidePanel("screenshot") : undefined
              }
              styleLocked={!premiumOn}
            />
          </CapannShell>
        )}

        {panelView === "record" && (
          <CapannShell
            title="Record this tab"
            showBack={!recordingIsActive}
            onBack={goBackToChooser}
            onClose={closeUi}
            position={panelPosition}
            onPositionChange={setPanelPosition}
            closing={panelClosing}
            onOpenSettings={openSettings}
          >
            <PremiumStyles />
            {/* Positioning context for the "Save a copy?" dialog. */}
            <div style={{ position: "relative" }}>
            <p style={{ margin: "0 0 12px", color: "#8B8B93", fontSize: 11 }}>
              {annotateWhileRecording
                ? "Annotations appear in the saved video. Capann's panel is hidden — use the pencil bubble to bring it back."
                : "Capann's UI and annotations are hidden from the saved video."}
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              {(
                [
                  ["Camera bubble", "camera"],
                  ["Microphone", "microphone"],
                  ["Tab audio", "tabAudio"],
                ] as const
              ).map(([label, key]) => (
                <RecordOptionToggle
                  key={key}
                  label={label}
                  checked={recordOptions[key]}
                  disabled={recordingIsActive}
                  onChange={(checked) =>
                    setRecordOptions((options) => ({
                      ...options,
                      [key]: checked,
                    }))
                  }
                />
              ))}
              <RecordOptionToggle
                label="Mark screen"
                checked={annotateWhileRecording}
                disabled={recordingIsActive || startRequested}
                onChange={setAnnotateWhileRecording}
              />
            </div>
            {missingPermissions.length > 0 && !recordingIsActive && (
              <div style={{ marginTop: 12 }}>
                <p
                  style={{
                    margin: "0 0 8px",
                    color: "#F5F5F7",
                    fontSize: 11,
                    lineHeight: 1.45,
                  }}
                >
                  {missingPermissions.length === 2
                    ? "Camera and microphone need permission — allow them, or record without them."
                    : `${
                        missingPermissions[0] === "camera"
                          ? "Camera"
                          : "Microphone"
                      } needs permission — allow it, or record without it.`}
                </p>
                <button
                  onClick={() => void requestPermissions()}
                  disabled={permissionRequested}
                  style={{
                    ...SHELL_BUTTON,
                    width: "100%",
                    cursor: permissionRequested ? "wait" : "pointer",
                    opacity: permissionRequested ? 0.65 : 1,
                  }}
                >
                  {permissionRequested ? "Waiting for Chrome…" : "Allow"}
                </button>
              </div>
            )}
            {!recordingIsActive && (
              <button
                onClick={requestRecording}
                disabled={
                  recorderPreparation === "preparing" ||
                  startRequested ||
                  counting ||
                  savingVideo ||
                  shareBusy
                }
                style={{
                  ...SHELL_BUTTON,
                  width: "100%",
                  marginTop: 14,
                  background: "#A78BFA",
                  border: 0,
                  color: "#17131F",
                  fontWeight: 700,
                  cursor:
                    recorderPreparation === "preparing" ||
                    startRequested ||
                    savingVideo ||
                    shareBusy
                      ? "wait"
                      : "pointer",
                  opacity:
                    recorderPreparation === "preparing" ||
                    startRequested ||
                    savingVideo ||
                    shareBusy
                      ? 0.65
                      : 1,
                }}
              >
                {savingVideo
                  ? "Saving video…"
                  : shareBusy
                  ? "Finishing your link…"
                  : recorderPreparation === "preparing"
                    ? "Preparing recorder…"
                    : startRequested
                      ? "Starting recording…"
                      : recorderPreparation === "failed"
                        ? "Try preparing recorder again"
                        : "Start recording"}
              </button>
            )}
            {recordingLimited && !recordingIsActive && !savingVideo && !stoppedAtLimit && (
              <p style={{ color: "#8B8B93", fontSize: 11, margin: "8px 0 0", textAlign: "center" }}>
                Free recordings stop at {FREE_RECORDING_LIMIT_LABEL}.
              </p>
            )}
            {recorderPreparation === "failed" && !recordingIsActive && (
              <p role="alert" style={{ color: "#FCA5A5", margin: "10px 0 0" }}>
                {recorderPreparationError}
              </p>
            )}
            {recordingStatus.state === "starting" && (
              <p role="status" style={{ color: "#8B8B93", margin: "14px 0 0" }}>
                {(() => {
                  const s = recordingStatus as {
                    stage?: string;
                    sessionId?: string;
                  };
                  switch (s.stage) {
                    case "preparing-recorder":
                      return "Preparing recorder…";
                    case "acquiring-tab-stream":
                      return "Connecting to this tab…";
                    case "preparing-video":
                      return "Preparing video…";
                    case "starting-recorder":
                      return "Starting recorder…";
                    default:
                      return "Preparing capture…";
                  }
                })()}
              </p>
            )}
            {recordingStatus.state === "recording" && (
              <>
                <p
                  role="status"
                  style={{ color: "#86EFAC", margin: "14px 0 0" }}
                >
                  Recording in progress. Use the Capann icon to stop and save,
                  Alt+Shift+T to pause/resume, or Alt+Shift+C to discard.
                </p>
                {renderUnavailableNotices()}
              </>
            )}
            {recordingStatus.state === "paused" && (
              <>
                <p
                  role="status"
                  style={{ color: "#8B8B93", margin: "14px 0 0" }}
                >
                  Recording paused. Use Alt+Shift+T to resume or the Capann icon
                  to save.
                </p>
                {renderUnavailableNotices()}
              </>
            )}
            {recordingStatus.state === "error" && (
              <p
                role="alert"
                style={{
                  // A stalled save is a heads-up (plain text): the download
                  // may still finish, and then "Saved" replaces it.
                  color: recordingStatus.code === "FILE_SAVE_STALLED" ? undefined : "#FCA5A5",
                  margin: "14px 0 0",
                }}
              >
                {recordingStatus.error}
              </p>
            )}
            {recordingStatus.state === "saving" && (
              <div role="status" style={{ margin: "14px 0 0" }}>
                <p style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
                  <span aria-hidden="true" className="capann-spinner" />
                  Saving video…
                </p>
                {stoppedAtLimit && (
                  <p style={{ margin: "4px 0 0", color: "#8B8B93", fontSize: 11 }}>
                    It stopped at {FREE_RECORDING_LIMIT_LABEL}, the free limit.
                  </p>
                )}
                <p style={{ margin: "4px 0 0", color: "#8B8B93", fontSize: 11 }}>
                  It keeps saving if you close Capann.{" "}
                  <button type="button" className="capann-text-link" onClick={openSaved}>
                    Saved
                  </button>
                </p>
              </div>
            )}
            {recordingStatus.state === "saved" && (
              <div role="status" style={{ margin: "14px 0 0" }}>
                <p style={{ color: "#86EFAC", margin: 0, overflowWrap: "anywhere" }}>
                  Saved {recordingStatus.filename}
                </p>
                {stoppedAtLimit && (
                  <p style={{ margin: "4px 0 0", color: "#8B8B93", fontSize: 11 }}>
                    It stopped at {FREE_RECORDING_LIMIT_LABEL}, the free limit.
                  </p>
                )}
                <p style={{ display: "flex", gap: 14, margin: "6px 0 0", fontSize: 11 }}>
                  <button
                    type="button"
                    className="capann-text-link"
                    onClick={() =>
                      void chrome.runtime
                        .sendMessage({
                          kind: "recording-show-file",
                          sessionId: recordingStatus.sessionId,
                        } satisfies ContentToBackgroundMessage)
                        .catch(() => undefined)
                    }
                  >
                    Show in folder
                  </button>
                  <button type="button" className="capann-text-link" onClick={openSaved}>
                    Saved
                  </button>
                </p>
              </div>
            )}
            {recordingStatus.state === "discarded" && (
              <p role="status" style={{ color: "#8B8B93", margin: "14px 0 0" }}>
                Recording discarded.
              </p>
            )}
            {PREMIUM_ENABLED &&
              recordingStatus.state === "sharing" &&
              !share.status && (
                <p role="status" style={{ color: "#8B8B93", margin: "14px 0 0" }}>
                  Preparing your link…
                </p>
              )}
            {PREMIUM_ENABLED && share.status && !recordingIsActive && (
              <ShareCard
                status={share.status}
                clipboard={share.clipboard}
                onCopy={share.copyLink}
              />
            )}
            {PREMIUM_ENABLED && !recordingIsActive && (
              <AccountSection
                account={premium.account}
                onAccount={premium.setAccount}
                onRefresh={() => premium.reload(true, true)}
                nudge={recordingStatus.state === "saved"}
                limitReached={stoppedAtLimit}
              />
            )}
            {!PREMIUM_ENABLED && !recordingIsActive && (
              <FreeTeaser saved={recordingStatus.state === "saved"} limitReached={stoppedAtLimit} />
            )}
            {PREMIUM_ENABLED &&
              share.status?.copy === "ask" &&
              !recordingIsActive && (
                <CopyDialog
                  uploaded={share.status.upload.state === "uploaded"}
                  onAnswer={share.answerCopy}
                />
              )}
            </div>
          </CapannShell>
        )}

        {countdown !== null && countdown > 0 && (
          <RecordingCountdown seconds={countdown} onCancel={cancelCountdown} />
        )}

        {/* Timer chip (bottom-left) — independent of the active view */}
        {uiView !== "closed" && timerOn && (
          <div
            data-capann-panel=""
            style={{
              position: "fixed",
              left: "56px",
              bottom: "44px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              height: "34px",
              padding: "0 6px 0 12px",
              borderRadius: "999px",
              background: "rgba(28,28,32,0.72)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
              border: "1px solid rgba(255,255,255,0.08)",
              zIndex: 2147483647,
            }}
          >
            <i
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "999px",
                animation: "pulseDot 1.6s ease-in-out infinite",
                background: warn ? "#FCA5A5" : "#86EFAC",
              }}
            />
            <span
              style={{
                font: "500 13px/1 Manrope,system-ui,sans-serif",
                fontVariantNumeric: "tabular-nums",
                color: warn ? "#FCA5A5" : "#F5F5F7",
              }}
            >
              {formatTime(seconds)}
            </span>
            <span
              style={{
                font: "400 11px/1 Manrope,system-ui,sans-serif",
                color: "#8B8B93",
              }}
            >
              left
            </span>
            <button
              onClick={dropTimer}
              title="Remove timer"
              style={{
                width: "22px",
                height: "22px",
                borderRadius: "999px",
                background: "transparent",
                border: "none",
                color: "#8B8B93",
                font: "400 14px/1 Manrope,system-ui,sans-serif",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#26262B";
                e.currentTarget.style.color = "#F5F5F7";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.color = "#8B8B93";
              }}
            >
              ×
            </button>
          </div>
        )}

        {/* Mask chip (bottom-left, next to timer) — independent of the active
            view, but off while a screenshot is open (it would cover it) */}
        {uiView !== "closed" && !screenshotOpen && maskOn && (
          <div
            data-capann-panel=""
            style={{
              position: "fixed",
              left: timerOn ? "220px" : "56px",
              bottom: "44px",
              zIndex: 2147483647,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 0,
                height: "34px",
                padding: "0 6px 0 12px",
                borderRadius: "999px",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
                background:
                  maskMode === 0
                    ? "rgba(28,28,32,0.72)"
                    : "rgba(28,28,32,0.88)",
                border:
                  maskMode === 0
                    ? "1px solid rgba(255,255,255,0.08)"
                    : "1px solid rgba(167,139,250,0.55)",
              }}
            >
              <button
                onClick={cycleMask}
                title="Cycle screen mask mode"
                aria-label={`Screen mask: ${MASK_LABELS[maskMode]}. Click to change mode`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  height: "34px",
                  // padding: "0 0 0 14px",
                  border: "none",
                  borderRadius: "999px 0 0 999px",
                  cursor: "pointer",
                  background: "transparent",
                }}
              >
                <i
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "4px",
                    border: "1px solid rgba(255,255,255,0.28)",
                    background: MASK_SWATCHES[maskMode],
                  }}
                />
                <span
                  style={{
                    font: "500 13px/1 Manrope,system-ui,sans-serif",
                    color: maskMode === 0 ? "#F5F5F7" : "#A78BFA",
                  }}
                >
                  {MASK_LABELS[maskMode]}
                </span>
              </button>
              <button
                onClick={closeMask}
                title="Close screen mask"
                aria-label="Close screen mask"
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "999px",
                  background: "transparent",
                  border: "none",
                  color: "#8B8B93",
                  font: "400 14px/1 Manrope,system-ui,sans-serif",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#26262B";
                  e.currentTarget.style.color = "#F5F5F7";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.color = "#8B8B93";
                }}
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Mask overlay — independent of the active view (not on a screenshot) */}
        {uiView !== "closed" && !screenshotOpen && maskOn && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              pointerEvents: "none",
              transition: "opacity 180ms cubic-bezier(0.2,0.8,0.2,1)",
              background: MASK_COLORS[maskMode],
              opacity: MASK_OPACITIES[maskMode],
              zIndex: 2147483645,
            }}
          />
        )}

        {/* Screenshot layers sit under the annotation canvases. */}
        {screenshotSelecting && (
          <ScreenshotSelector
            onSelect={(rect) => void captureRegion(rect)}
            onCancel={() => handleDrawModeToggle(false)}
          />
        )}
        {editShot && shotFit && (
          <ScreenshotStage shot={editShot} style={frameStyle} fit={shotFit} />
        )}

        <div ref={marksLayerRef} className="canvas-wrapper">
          <canvas ref={objectsCanvasRef} />
          <canvas
            ref={liveCanvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={cancelPointer}
            onPointerLeave={() => {
              if (tool === "text" || tool === "spotlight") redrawSelection();
            }}
          />
          <canvas
            ref={lensCanvasRef}
            width={0}
            height={0}
            style={{ pointerEvents: "none", willChange: "transform" }}
          />
        </div>
      </div>
    </>
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
