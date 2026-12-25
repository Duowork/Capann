# Canvas and memory

Capann draws every annotation on HTML canvases. This note explains what a canvas
costs, why Capann sizes its canvases the way it does, and what that rules out.
Read it before changing canvas sizes, adding a canvas, or touching how
annotations are positioned.

## A canvas is a bitmap, not a scene

Capann stores annotations as **vector data**: a stroke is a list of points, a
rectangle is two corners, a comment is an anchor plus text (see
`src/shared/types.ts`). A few dozen annotations take a few kilobytes.

A canvas is the opposite. It is a **raster bitmap**: a fixed grid of pixels that
the browser allocates in full when you set `canvas.width` and `canvas.height`,
whether anything is drawn on it or not. It has no memory of *what* was drawn —
only the resulting pixel colors. That is why Capann redraws from the vector
list (`redrawAll` in `render.ts`) instead of trying to edit pixels: the list is
the source of truth, the canvas is a disposable rendering of it.

## The cost formula

Each pixel is RGBA, one byte per channel:

```
bytes = (cssWidth × dpr) × (cssHeight × dpr) × 4
      = cssWidth × cssHeight × dpr² × 4
```

`dpr` is `window.devicePixelRatio`. Capann multiplies the backing store by it in
`resizeCanvases` (`OverlayApp.tsx`) and then `setTransform(dpr, …)` so drawing
code keeps working in CSS pixels. Without that, lines would look blurry on
Retina and 4K screens. The price is that **memory grows with the square of
`dpr`**: a 2× display costs four times as much as a 1× display for the same
window.

| Canvas | Backing pixels | Memory |
|---|---|---|
| Viewport 1440×900 at 1× | 1440 × 900 | ≈ 5 MB |
| Viewport 1440×900 at 2× | 2880 × 1800 | ≈ 21 MB |
| Viewport 2560×1440 at 2× | 5120 × 2880 | ≈ 59 MB |
| Whole page 1440×10 000 at 2× | 2880 × 20 000 | ≈ 230 MB |
| Whole page 1440×30 000 at 2× | 2880 × 60 000 | ≈ 690 MB — over the limit below |

Two practical multipliers on top of that:

- **Capann has two stacked canvases** (objects + live input), so the overlay
  costs twice the table value.
- **Canvases are usually GPU-backed.** Chrome keeps the bitmap in GPU memory for
  fast compositing, sometimes with a CPU copy as well. GPU memory is shared with
  the page itself and with video decoding, and running out degrades the whole
  tab, not just Capann.

## The canvases exist only when needed

The overlay is in every tab, and blank canvases still cost memory: about 28 MB
a tab, measured at 1440×813 on a 2× display. So `resizeCanvases` gives both
canvases a size of 0 × 0, which frees the bitmaps, unless `canvasesNeeded`
(`OverlayApp.tsx`) is true: there are marks, draw mode is on (also in an
annotated recording), or Mark screen or the screenshot editor is open. Growing
back counts as a resize, so everything is redrawn from the data. A new feature
that draws on these canvases in any other state must be added to
`canvasesNeeded`, or it will silently draw nothing.

## Hard limits

Chrome refuses canvases beyond roughly **32 767 px on a side** or about
**268 million pixels** in area (it varies by platform and GPU). Past that, the
canvas does not throw — `getContext` returns a context that silently draws
nothing. A failure like that is easy to miss in testing on a short page and only
appears on a long one.

## Why Capann's canvases are viewport-sized

Because of the numbers above, both overlay canvases are `position: fixed` and
exactly the size of the viewport. Their cost is bounded by the screen, not by
the page: a 200-page document costs the same as a landing page.

The alternative — one canvas the size of the whole document, scrolled with the
page — is the obvious way to make drawings move with the page, and it is the
wrong one: memory scales with page length, long pages cross the hard limit, and
every resize reallocates the whole thing.

The rule: **canvas size follows the viewport; annotation data carries
position.** Anything that needs to move with the page (scrolling, panning) does
it by changing *where* the vector data is drawn, not by making the bitmap bigger.

## How scrolling works

Annotations move with the page without the canvases growing. The pieces live in
`src/content/page-space.ts`:

1. **Store page coordinates.** Every pointer position goes through
   `pagePoint(clientX, clientY)`, which adds `window.scrollX/Y`. An arrow drawn
   300px down a page scrolled by 1000px is stored at `y = 1300`. Geometry, hit
   testing, history, and storage all work in this one space.
2. **Draw through a transform.** `setPageTransform(ctx)` sets
   `scale(dpr)` plus a translation of `-scroll × dpr`. Drawing code is unchanged
   — it draws at page coordinates and the transform maps them onto the
   viewport-sized bitmap. Points scrolled out of view simply land outside the
   bitmap and are clipped for free.
3. **Redraw on scroll.** A passive `scroll` listener in `OverlayApp` updates both
   layers' transforms and redraws from the object list. Chrome dispatches scroll
   at most once per frame, and redrawing a few dozen vector objects is far
   cheaper than a frame, so it runs synchronously with no extra rAF.
4. **Clear the bitmap, not a rectangle.** With a translated transform,
   `clearRect(0, 0, w, h)` would clear the wrong region. `clearCanvas(ctx)`
   resets to the identity transform and clears every pixel.

**Screen space (without Premium).** Marks that scroll with the page are a
Premium feature. Without it, the page's document is in *screen space*:
`setScrollWithPage(false)` makes `pageScroll()` return 0,0, so `pagePoint`,
`screenPoint`, and `setPageTransform` all ignore the scroll and marks stay where
they were drawn while the page moves underneath (the scroll listener skips the
redraw, since nothing moves). Every mapping goes through `pageScroll()`; nothing
reads `window.scrollX/Y` directly except the zoom lens snapshot, which is a
picture of the page and follows the real scroll.

The space belongs to the document and is saved with it
(`TabAnnotationState.space`; absent means page space). `OverlayApp` picks it:
with Premium, a screen-space document moves into page space at once, every
object and history entry shifted by the current scroll so nothing jumps;
without Premium, a page-space document keeps scrolling until it is empty
(cleared, or never drawn), so a lapsed subscription never strands marks off
screen. Comment placement uses the screen as its viewport in screen space.

Some things stay in screen space on purpose: the laser trail, and the spotlight
and zoom lens that follow the cursor (`setScreenTransform`), the screen mask, and the panel. The comment composer is a
`position: fixed` DOM element, so it is repositioned (layout in page
coordinates, minus scroll) on every scroll.

**Comment placement.** Auto-placed comment bubbles used to flip and clamp to the
visible screen. That would make them jump as the page scrolls, so committed
comments are now placed against the page (`pageViewport()`: page width,
unbounded below). A *new* comment's composer is still placed inside the visible
area so it never opens off-screen; if that differs from the page placement (the
click was near a screen edge), the bubble is pinned (`TextAnnotation.bubble`) at
the spot the user saw when it is committed.

**PNG export** captures only the visible viewport, so `savePng` applies the
same `setPageTransform` before drawing annotations onto the screenshot.

**Image space.** While a screenshot is edited, `setImageSpace` switches the same
functions to the screenshot's own pixels: `pagePoint` subtracts the image's
screen origin and divides by its fit scale, and `setPageTransform` applies that
scale and origin. Tools, history, and hit testing don't change. DOM composers
use `screenPoint` for position and `spaceScale` for a CSS `scale()`, and comment
placement uses the image as its viewport. See [Screenshots](screenshot.md).

### Limits

- **Only window scrolling is tracked.** Apps that scroll an inner element
  (Gmail, Notion, Google Slides, many dashboards) leave `window.scrollY` at 0,
  so annotations there stay fixed to the screen as before.
- **Sticky and fixed page elements** (headers, sidebars) do not scroll, but
  annotations drawn on them do.
- **Reflow** (resizing, lazy-loaded content, expanding sections) moves page
  content but not annotations. Anchoring to DOM elements would fix that at a
  much higher cost.
- **During a drag**, a scroll clears the live preview; it comes back on the
  next pointer move, from the stored points.

## Other canvases in Capann

| Canvas | Where | Size | Lifetime |
|---|---|---|---|
| Objects canvas | `OverlayApp.tsx` | viewport × dpr | while `canvasesNeeded`; 0 × 0 otherwise |
| Live canvas | `OverlayApp.tsx` | viewport × dpr | while `canvasesNeeded`; 0 × 0 otherwise |
| PNG composite | `savePng` | viewport × dpr | one export, then garbage-collected |
| Screenshot stage | `screenshot.tsx` | viewport × dpr | while a screenshot is edited |
| Screenshot export | `renderScreenshot` | frame × capture ratio | one Link or Save |
| Lens layer | `lens-layer.ts` | one lens plus 40 px around it, × dpr | sized on first use; 0 × 0 when the others are |
| Zoom lens snapshot | `OverlayApp.tsx` (an `ImageBitmap`, not a canvas) | viewport × capture ratio | while the Zoom tool is active; closed on each retake and when the tool is left |
| Side panel preview | `style-panel.tsx` | panel width × dpr | while the Screenshot tab shows a screenshot's style |
| Recording compositor | `recorder.ts` | captured tab video size (no dpr factor) | one recording |
| Camera preview | `recorder.ts` | 480 × 270 | one recording |

The PNG composite, screenshot export, and recorder canvases are short-lived and
sized to what they output, so they do not accumulate. The lens keeps exactly
one snapshot and drops it when the tool is deselected.

"Capture ratio" is captured pixels per CSS pixel, measured from the image
(`naturalWidth / innerWidth`), not taken from `devicePixelRatio`: the two can
differ (a page zoom, or a headless browser on a Retina display), and using the
image's own ratio keeps crops and exports exact.

## Guidelines when changing canvas code

- **Size to what is visible.** Never size a canvas from `document.scrollHeight`
  or similar page-length values.
- **The lens's live picture may contain the panel.** Hiding the panel for it
  made Zoom flicker when picked. So never save or export from it without
  checking `lensShowsPanel`; `placeLens` asks for a clean one when needed.
- **Show the canvas at the size of its bitmap.** Both canvases are `100vw` ×
  `100vh`, matching `innerWidth` × `innerHeight`. `100%` leaves out a visible
  scrollbar, which squeezed every mark by about 1%.
- **Resize, don't add.** Setting `width`/`height` reallocates and clears the
  bitmap; that is fine on window resize, but do not do it per frame.
- **Redraw from data.** Clearing and redrawing the visible vector objects is
  cheap (well under a frame). Caching pixels to avoid it usually costs more
  memory than it saves time.
- **Draw only what can be seen, and only when it changed.** Measured on a
  2× display with 330 marks, redrawing everything on each scroll frame cost
  3.7 ms (10.8 ms with 990), and the zoom lens, redrawing every mark into
  itself each frame, used about a third of a CPU core with the pointer still.
  So:
  - `drawAnnotations` (`render.ts`) skips marks outside the area the canvas
    shows (worked out from the context's transform), using each mark's
    painted bounds: its box plus room for line width, arrow heads, a
    comment's tail and shadow, and rotation. The lens passes its own circle's
    area. Scrolling now costs about 1 ms however many marks the page holds.
  - Bounds (`cachedBounds`, `geometry.ts`), stroke paths (`render.ts`),
    comment wrapping (`text-bubble.ts`), and text widths (`free-text.ts`) are
    kept instead of worked out on every frame. Comments' placement is not
    kept: an automatically placed bubble follows the viewport.
  - Hit tests rule out strokes and arrows by their bounds before measuring
    the distance to every point.
  - The laser, spotlight, and lens loop skips any frame in which nothing it
    shows changed (pointer, scroll, size, lens settings, snapshot, marks, a
    fading trail, or something clearing the live layer through `clearLive`).
  - A lens on the move has its own small canvas (`lens-layer.ts`), moved with a
    CSS transform. Drawing it on the live canvas showed the whole screen's
    bitmap again every frame: about 17% of the GPU, against 12% now and 8% for
    a plain element following the pointer. A placed lens being dragged is drawn
    once and then only moved (17% to 8%). `clearLive` hides this layer too.
  - New marks added on top are drawn alone, unless a lit section exists (its
    dimming covers the marks, so everything is redrawn); `resizeCanvases` redraws only
    when the bitmap was wiped or the view moved.
- **Keep what is saved small.** Every change copies the page's whole document
  into `chrome.storage.session`, which cost about 58 ms with 330 long strokes.
  A finished pencil or highlighter stroke keeps only the points it needs
  (`simplifyStroke`, `geometry.ts`): rounded to 0.1 px, and without the points
  within 0.3 px of the line through their neighbours, so a stroke keeps about
  a quarter of its points and looks the same. The same 330 strokes then save
  in about 23 ms, and the save waits for an idle moment (`requestIdleCallback`,
  at most a second) so it doesn't land in the middle of drawing.
- **Never change a mark in place.** These caches are keyed by the mark
  object (`WeakMap`), which is safe because every edit makes a new object.
  Mutating a stored mark's points or position would leave stale bounds and
  paths behind: copy it instead, as every tool already does.
- **Count canvases.** Each additional full-viewport canvas adds another
  `viewport × dpr² × 4` bytes. Prefer drawing on an existing layer.
- **Release temporaries.** Short-lived canvases (exports) should go out of scope
  after use; setting `width = 0` frees the bitmap immediately if one must
  outlive its use.
