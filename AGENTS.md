# Capann - Project Context

## Overview

Capann is a Manifest V3 Chrome extension for presenting over a screen share. It
does two jobs from one in-page overlay:

1. **Annotate** (Mark screen) — draw, highlight, write, point, zoom, and comment
   directly over any web page without modifying the underlying content. Its
   **Screenshot** tool selects an area, marks it up with the same tools on a
   frozen image, frames it (background, padding, corners, shadow, border;
   Premium), then copies or saves a PNG.
2. **Record** — capture the current tab to a local WebM, optionally with a camera
   bubble, microphone, and tab audio, with the overlay and annotations hidden
   from the frames.

The free features run entirely locally: no network calls, no accounts, no uploads. Premium
(a paid account) adds cloud links with playback, marks that scroll with the page, and
screenshot styling; links are backed by a separate Cloudflare Worker in `apps/api/`. See
[Premium Features](#premium-features), [Premium Backend](#premium-backend), and
[Premium Share Links](#premium-share-links).

## Repository Layout

Capann is an npm-workspaces monorepo. Each app builds or deploys on its own;
code that crosses between them lives in `packages/`.

| Path | Package | What |
|---|---|---|
| `apps/extension/` | `@capann/extension` | The Chrome extension (everything under [Architecture](#architecture)) |
| `apps/api/` | `@capann/api` | The Premium Cloudflare Worker ([Premium Backend](#premium-backend)) |
| `apps/website/` | `@capann/website` | The website at capann.duowork.tech: landing, the use case pages (pre-rendered at build), the samples page and the playground, privacy, and the Premium pages `/verify`, `/view-my-links`, `/upgraded` (its own `AGENTS.md`) |
| `packages/contract/` | `@capann/contract` | What crosses a boundary: API request/response types, error codes, route paths, limits, website → extension messages and replies |
| `packages/api-client/` | `@capann/api-client` | Client for the API's JSON routes, built on Fetchfully (`fetchfully` on npm), plus `ApiError`; used by the extension, usable by the website |
| `packages/design/` | `@capann/design` | The design system. The website redesign's tokens (`tokens.json`, generated into `tokens.css` by `npm run design:tokens`), base styles (`base.css`) and components (`components.css`: the frame and the core components); and `capann.css`, the older tokens and components that pages not yet redesigned still use and the extension mirrors ([Design System](#design-system)) |

- **One install, one lockfile** at the root. `tsconfig.base.json` holds the
  shared compiler options; each workspace extends it and adds only its runtime
  (DOM + `chrome`, Workers, or nothing).
- **No package build step.** Packages export their TypeScript source
  (`"exports": "./src/index.ts"`); esbuild and Wrangler compile them inline.
  `@capann/design` exports plain CSS (`capann.css`), which the website's
  Tailwind imports.
- **`@capann/contract` imports nothing** and its tsconfig loads no DOM, chrome,
  or Workers types, so every runtime can import it. The API checks its
  responses with `satisfies <ContractType>`, and `HttpError` only accepts an
  `ApiErrorCode`, so changing a shape on one side breaks the other's typecheck.
- **What stays in an app:** the extension's internal messages
  (`src/shared/types.ts`), annotation, recording, the uploader (it needs XHR
  upload progress), and the edition system; the API's secrets, JWT signing,
  storage, rate limiting, and Bachs code. Never move server-only logic into a
  package a client imports.
- **The website is JavaScript** (Vite + React). It calls the API through
  `@capann/api-client`, routes `WEBSITE_PATHS`, and builds every
  website → extension message in `src/premium/extension.js`, whose JSDoc types
  come from the contract; `npm run typecheck` checks that file, so a changed
  message or reply breaks the build there too.
- **One React version across apps.** Shared UI packages (Phosphor icons) are
  hoisted to the root and bind to the root `react`. If two apps pin different
  React versions, one gets a nested copy and its bundle ends up with two
  Reacts ("Invalid hook call"). Upgrade React in every app together.
- **Root scripts:** `npm run typecheck` (every workspace); `build`, `build:free`,
  `build:premium`, `build:dev`, `build:backend`, `watch*` (extension); `test:wiring`,
  `test:premium`; `api:dev`, `api:test`, `api:deploy`; `website:dev`,
  `website:build`, `website:preview`, `website:lint`; `design:tokens` (regenerate
  `packages/design/tokens.css` from `tokens.json`).
- **Deploys:** the API with `npm run api:deploy` (Wrangler), to
  `https://capann-api.usecapann.workers.dev` (no custom domain yet; the address
  is in `capann.config.json` and the website's `src/premium/config.js`). The website is
  deployed by GitHub Actions (`.github/workflows/website.yml`) to this
  repository's GitHub Pages: every push to `main` that touches
  `apps/website/`, `packages/`, or the lockfile lints, typechecks, builds, and
  publishes it, or run it by hand from the Actions tab. Its `VITE_CAPANN_*`
  values are repository variables, not files. There is no local deploy command.

**Paths in this file:** unless a path starts with `apps/` or `packages/`,
extension paths (`src/…`, `scripts/…`, `manifest.json`, `capann.config.json`,
`icons/`, `dist/`) are relative to `apps/extension/`.

## Branch Strategy

`dev` is the integration branch and holds **all features plus the edition
gate**. The edition is a build-time setting, so all three branches share the same
code and differ only in `capann.config.json`:

| Branch | Purpose | `capann.config.json` edition | Includes |
|---|---|---|---|
| `dev` | Integration branch; build either edition | `premium` (default) | Premium features switchable |
| `free` | Free edition | `free` | Annotation + recording |
| `premium` | Paid edition | `premium` | Free features + Premium |

- `scripts/build.mjs` reads `capann.config.json` and injects it as
  `__CAPANN_EDITION__` (esbuild `define`). `--edition=free|premium` overrides it,
  which is what `npm run build:free` / `build:premium` and
  `watch:free` / `watch:premium` do. Use those on `dev` to test either edition.
- **The dev build** (`npm run build:dev` / `watch:dev`, flag
  `--unlock-premium`) is the premium edition with every Premium gate open, for
  testing every feature on this machine without an account:
  `PREMIUM_UNLOCKED` (`__CAPANN_UNLOCKED__`) makes `premiumActive()` true, the
  Record view shows no sign-in, and the panel's footer says "Dev build" at the
  bottom right. Links still need a signed-in, paid account (the server checks
  it), so Stop saves locally and the Saved tab says why. It is a build flag,
  not an edition: it is never in `capann.config.json`, so no branch builds or
  ships it by default, and the build refuses it with `--edition=free`.
- Annotation, screenshots, and instant tab recording (up to 3 minutes a
  recording) are free in every edition. Premium is a **paid account in the premium build** and adds the
  features in [Premium Features](#premium-features). Links are built across the
  extension, `apps/api/`, and the website's `/verify`, `/view-my-links`, and
  `/upgraded` pages (`apps/website/`). `src/shared/features.ts` derives
  `PREMIUM_ENABLED` from the edition and `premiumActive(account)` from it plus
  the account (signed in and paid); gate a Premium feature on `premiumActive` in
  the UI and on `PREMIUM_ENABLED` in the service worker. The free build shows
  one teaser link to the pricing page and nothing else.
- `build.mjs` writes `dist/manifest.json` per edition from `manifest.json`:
  premium adds `externally_connectable` for `siteUrl`. Both builds have the
  side panel: the free build's shows only Settings (screenshot styling and
  links are Premium). `capann.config.json` also holds `apiUrl` and `siteUrl`
  (`--api-url=` / `--site-url=` override them), and only the edition differs
  between branches.
- Land shared behavior on `dev` first, then merge `dev` into both edition
  branches. The only edition-specific change is `capann.config.json`; never
  hardcode an edition in source.
- `dist/` is gitignored and only reflects the last build, so check the
  `Built <edition> edition` line before loading it in Chrome.

## Core Features

### Annotation Tools
- **Pencil**: Freehand drawing with the full palette, a custom color picker, and adjustable size
- **Highlighter**: Translucent broad strokes
- **Arrow**: Drag-to-draw arrows with adjustable size and four head styles — triangle, chevron, stick, and **bender** (curved connector)
- **Shapes**: Rectangle and ellipse with an optional fill
- **Text** (tool id `write`; annotation type `freetext`): Click anywhere and type straight onto the page, no bubble. Color from the palette, size from the slider, and a Font row (Sans, Serif, Mono, Hand; system fonts only). Click a text with the Text tool to edit it; selecting one lets the palette, slider, and Font row restyle it
- **Comment** (tool id `text`; Phosphor chat-circle icon): Click to place a Figma-style comment bubble; click it again with the Comment tool to edit. A small dot in a Material color sits left of the text (`TextAnnotation.dot`), a different one for each new comment (`nextDotColor`)
- **Number** (tool id `number`): Each click leaves the next number, 1, 2, 3… (the highest in the document plus one), a red disc with white text. It keeps its own color (`numberColor`), so it stays red whatever the other tools use, and the size slider sets its size. The tool stays active between clicks
- **Select**: A new rectangle, ellipse, arrow, Text or Comment is selected as soon as it is finished, and the tool switches to Select so its box is ready to use; pencil and highlighter strokes aren't selected and keep their tool. Otherwise hit-test the topmost annotation, then move it, resize it with handles (the frame and handles are neutral, never violet: a grey hairline over a faint dark halo and white knobs, `SELECTION_*` in `OverlayApp.tsx`, so they read on light and dark pages), or rotate it with the knob above the box (Shift snaps to 15°). Shapes store an optional `rotation`; strokes and arrows are rotated by moving their points. Text notes do not rotate
- **Laser Pointer**: Fading cursor trail that doesn't block page interaction
- **Spotlight**: Two modes (the "Light up" row). **Cursor** dims everything except a soft circle around the cursor without blocking clicks. **Section** dims the page and lights blocks of its layout: hovering outlines the block under the pointer (`sectionAt`, `page-sections.ts`), a click lights it, more clicks add more, and clicking a lit one turns it off. Lit sections are marks (type `section`) that keep the box they were clicked at
- **Zoom lens** (tool id `zoom`): A round magnifier at 1.5×/2×/3× with S/M/L lens sizes, in two modes (the "Lens" row). **Follow** moves with the cursor like the spotlight and is click-through. **Fixed** previews under the cursor and a click leaves the lens there as a mark (type `lens`) holding its own frozen picture; it is selected at once, like a shape. The live lens shows a snapshot of the tab (retaken after scrolling, resizing, or clicking the page) with annotations redrawn on top as vectors
- **Eraser**: Remove individual annotations, with a ring cursor matching its reach
- **Draw mode toggle**: Clicking the active tool deselects it, returning pointer events to the page while annotations stay visible

### Productivity Features
- **Undo/Redo**: Full history navigation, capped at 50 states; one completed drag equals one undo step
- **Duplicate**: Copy the selected annotation
- **Delete**: Remove the selected annotation from the header trash icon or with `Delete` / `Backspace` (undoable)
- **Countdown Timer**: 5/10/15 minute presets for timeboxed sessions
- **Screen Mask**: Cycles Screen/Blackout/Whiteout for focused attention
- **PNG Export**: Capture the tab composited with annotations (selection frames excluded)
- **Per-tab Persistence**: Annotations survive tab switches and reloads until cleared

### Screenshot
- **Screenshot tool** (tool id `screenshot`, last in the second tool row; not a chooser option): while it is active, drag a box over the page. The box stays to be adjusted: drag inside it to move it, drag one of its 8 handles to resize it, or drag outside it to draw a new one; then **Capture** or Enter takes it (before there is a box, Enter or **Whole screen** takes the visible area). Esc, **Cancel**, or clicking the tool again turns it off. The box and handles are neutral like the selection frame. It is not a capturing tool: `ScreenshotSelector` takes the pointer, under the canvases. Marks already on the page come along as editable copies. It is hidden during an annotated recording, since a screenshot can't open then
- **Editor**: the screenshot is shown framed and scaled to fit, over a dark backdrop, with the normal annotation tools (minus laser, spotlight, and zoom). Its annotations are a separate document: nothing is persisted. Back returns to Mark screen with the page's own annotations untouched and the tool and draw mode from before Screenshot was chosen; Close closes Capann
- **Frame style (Premium)** lives in the side panel's Screenshot tab (**Style** opens it): background (11 presets, a custom color, or none = transparent), padding, corner radius, shadow, and border. It is a preference in `chrome.storage.local`, so the editor follows changes live and the next screenshot starts with it. Without Premium the editor and export use `PLAIN_SCREENSHOT_STYLE` (no frame); the free build has no Style button, and in the premium build an unpaid account sees Style with a lock and the Screenshot tab offers sign-in and upgrade instead
- **The style controls only work while a screenshot is open** in the window's active tab (for a paid account). Otherwise the tab shows "No screenshot open". The panel asks the page (`screenshot-editing-query`) when it opens or the active tab changes or reloads, and the page broadcasts `screenshot-editing` when its editor opens or closes (only on a change, so idle page loads never wake the worker). The page is the source of truth, so nothing can go stale
- **Save** downloads the framed PNG (listed under "On this computer" in the side panel's Saved tab); **Link** (Premium) uploads it and copies a 7-day link (`premium-share-screenshot`: the worker uploads, since the page can't reach the API). All render at the capture's resolution through the same `drawFrame` as the preview. Link is absent in the free build and shows a lock without Premium, opening the side panel's sign-in and upgrade like Style

### Recording
- **Tab capture** of the tab Capann was invoked on, written to a local `.webm`
- **Camera bubble**: Optional circular webcam preview, rendered by the recording chip, at the bottom right until it is dragged: it can be dropped anywhere and glides to the nearest screen corner. Hovering reveals an S/M/L size control (M default), and it is part of the tab capture. The chip's controls are drawn above it, so a bubble in a left corner never covers them
- **Countdown**: Start dims the page and counts down on the toolbar's glass (`countdown.tsx`) before anything is captured: 5 seconds by default, or 3 or 10 from Settings. Cancel or `Esc` stops it. The capture sequence only begins at zero, so the countdown is never in the video and the stream ID is minted after it. The countdown is also when Capann gets ready (`record-arm`): the camera, microphone, and encoder start then, so recording begins about 0.2 s after zero instead of seconds after it
- **Settings**: "Settings" at the bottom of every panel view opens the side panel's Settings tab (every build). It holds the countdown, a three-step slider (3s / 5s / 10s), and with Premium **Keep a copy** (Ask / Always / Never: whether a recording that becomes a link is also saved to Downloads); annotation settings will join them. The countdown is saved in `chrome.storage.local` (`capann_settings`, `src/shared/settings.ts`) and Keep a copy in Premium's prefs (`capann_prefs`, written by the worker); the page follows changes live. Settings are choices made once: what a control was last set to is remembered instead (below)
- **Remembered choices**: the panel opens the way it was left, on any page and after a restart: Mark screen's tool (never Screenshot), color, size, arrow head, fill, font, the Number tool's color, the Spotlight and Zoom modes, and zoom lens; the Record view's camera, microphone, and tab audio toggles; and the camera bubble's size and corner. `src/content/remembered.ts` (`useRememberedChoices`, one `chrome.storage.local` key, `capann_remembered`) applies them when the page loads and again whenever the panel opens with no recording running, so a choice made in another tab carries over; nothing is written before the first load, so a page's defaults never overwrite them. Mark screen (Annotate screen) during a recording, the timer, and the mask are not remembered
- **Recording chip**: A separate in-page chip that stays visible for the whole recording (elapsed time, pause/resume, stop & save, discard, camera preview); intentionally recorded. On a free recording its time turns red for the last 30 seconds and never reads past the limit
- **Audio**: Optional microphone mixed with captured tab audio, with tab audio routed back to speakers so the presenter still hears it
- **Overlay hiding**: `#capann-host` (annotations + panel) is hidden for the duration of a capture; `#capann-recording-host` stays visible
- **Status reporting**: The chip and the Chrome action badge/title show recording or paused state
- **Non-blocking degradation**: Missing camera, microphone, or tab audio never blocks recording; unavailable inputs are reported in the Record view
- **Explicit grant flow**: A visible extension page obtains camera/microphone permission, since offscreen documents cannot prompt
- **Free in every edition, up to 3 minutes**: without Premium a recording stops and is saved after 3 minutes of recorded time (pauses aside; `FREE_RECORDING_MINUTES` in `@capann/contract`). The Record view says so under Start, and after a recording stopped there, "It stopped at 3 minutes, the free limit." with a nudge to record past it. Premium has no limit and adds links with playback (see [Premium Features](#premium-features))
- **Premium links**: a paid user's stop uploads the recording and copies its link instead of downloading; see [Premium Share Links](#premium-share-links)

### Premium Features

Premium = a paid account (signed in, `paid`) in the premium build
(`premiumActive(account)`). The page re-checks `paid` when the panel opens and
on window focus, so an upgrade in the checkout tab unlocks everything in place.

| Feature | Without Premium | Code |
|---|---|---|
| **7-day shareable links**: stopping a recording uploads it and copies its link; **Link** in the screenshot editor does the same for a screenshot (a PNG; `linkKind(url)` in `@capann/contract` tells them apart). Links clear themselves after 7 days | Saved to the computer | [Premium Share Links](#premium-share-links) |
| **Session playback**: **Play** on a link opens it in an HTML5 player (**View** shows a screenshot the same way): a modal in the side panel, its own page on the website (`/view-my-links?play=<id>`; no public watch page) | — | side panel Saved tab (`src/sidepanel/player-dialog.tsx`), website `/view-my-links` (`apps/website/src/premium/RecordingPlayer.jsx`) |
| **Scrolling marks**: annotations scroll with the page | Marks stay fixed on screen; after scrolling with marks, a one-time nudge in Mark screen (premium build only) | `page-space.ts`, the document space in `OverlayApp.tsx` |
| **Screenshot styling**: background, padding, corners, shadow, border | Plain screenshot, no frame | `screenshot-style.ts`, `style-panel.tsx` |
| **Longer recordings**: no time limit | A recording stops and is saved after 3 minutes of recorded time | `FREE_RECORDING_LIMIT_MS` (`features.ts`), the worker's start (`recordsWithoutLimit`), `recorder.ts` (`armLimit`) |
| **Browser AI** (future): page description, annotated page description, playback transcripts, playback summary with a call to action | — | not built |

**Pricing.** Premium is $10/month (`PREMIUM_MONTHLY_USD` in `@capann/contract`, the Bachs
subscription). **Pay-per-day** (`PAY_PER_DAY`) is the same Premium for 2–30 days
at $0.50 a day, paid once: monthly stays the discount, and at 30 days the website
offers the subscription instead. Only the website sells it (`POST /api/checkout/days`,
which takes a session). An address with a subscription can't buy days until it
ends, and is told so before paying anything, so nothing is ever refunded. The
website asks Capann first (`capann-day-checkout`): a signed-in Premium build checks
out its own address, and one with a subscription is refused (`already-paid`), shown
as a note. Otherwise the card asks for an email and sends a checkout link, as for
the monthly plan below, with the days (`&days=N`). The website's button is a
placeholder until `VITE_CAPANN_PAY_PER_DAY=on` (the monthly plan has the same
switch, `VITE_CAPANN_MONTHLY=on`; without it the card says "Coming soon"), which waits for live Bachs keys and
a Premium listing in the Web Store.

**Cancelling.** The side panel's Settings tab says what is paid for (the session's
`plan`) and offers **Cancel Premium**. It asks "Are you sure you want to cancel?" over
the page beside the panel (`content/cancel-dialog.tsx`, its own `#capann-dialog-host`),
or over the panel itself when the page can't show it. "Yes, I'm sure" calls
`POST /api/plan/cancel`: the subscription is cancelled at the end of the paid month
(nothing more is charged), and days end at once, without a refund. Bachs' API can't
undo a cancellation; its customer portal can.

The monthly plan sells in two places, both through `POST /api/checkout`, which takes
a session and refuses an address that already has a subscription (`ALREADY_PAID`;
days bought once don't count), so nobody pays twice: the extension's Upgrade, and
the website's pricing ("Get Premium", and "Subscribe" at 30 days). The website asks
Capann first (`capann-checkout`), which checks out its signed-in address (or answers
`signed-out` / `already-paid`). Without a signed-in Premium build it asks for an
email and sends a checkout link: an ordinary sign-in link with `&next=checkout`
(`POST /api/auth/magic-link { email, next: "checkout" }`). `/verify` exchanges it on
click, signs Capann in with it if Premium is installed, and opens checkout with that
session. Checkout is Bachs' own page; it returns to `/upgraded`.

Both players work around MediaRecorder's WebM having no duration (Chrome
reports Infinity and can't seek): on metadata they seek far past the end once,
then rewind and play. Recordings made since `webm-fix.ts` have a duration and
seek index, so the workaround only matters for older links.

## Keyboard Shortcuts

Each shortcut changes meaning while a recording is active:

| Shortcut | Idle | Recording |
|---|---|---|
| `Alt+Shift+S` | Open Capann on this tab | Stop and save |
| `Alt+Shift+T` | Cycle to the next tool | Pause / resume |
| `Alt+Shift+C` | Clear annotations on this tab | Discard the recording |
| `Enter` / `Shift+Enter` | Send a comment or text / insert a newline | — |
| Click away from a comment or text | Send it | — |
| `Enter` / `Esc` while selecting a screenshot | Capture the box (the whole visible area before one is drawn) / cancel | — |
| `Esc` | Exit annotation mode (keeps annotations); while editing, cancel (restore an existing note or discard a new draft); during the countdown before a recording, cancel it | — |
| `Ctrl/Cmd+D` | Duplicate the selected annotation (handled in-page, not a manifest command, because Chrome reserves it for bookmarks) | — |
| `Delete` / `Backspace` | Delete the selected annotation (only while draw mode is on) | — |

Undo/redo are button-only in the shell header; there is no `Ctrl+Z` binding.

## Fusion Code: The Change Rule

Capann is two independent features — annotation and recording — that share one
overlay host. Most files belong to one side. A few are **fusion code**: they own
state, control flow, or contracts for both at once.

Fusion files:
- `src/content/OverlayApp.tsx` — both state trees, both message streams, both capture paths
- `src/background/service-worker.ts` — overloaded shortcuts, tab capture, PNG capture, offscreen lifecycle
- `src/shared/types.ts` — annotation unions and recording contracts in one file

### The rule

Modifying or removing stable code is allowed — a new feature often cannot land
without reshaping what is already there. What is not allowed is **silently
displacing a behavior**.

Before deleting or repurposing an existing flag, state value, effect, early
return, or step in a sequence, answer: *what did this do, and who still needs
it?* If the answer is "another feature," the change must rewire that behavior so
both features keep working. The new and old changes must interleave without a
regression — not one replacing the other.

### Precedent: how PNG export broke

`3eaa296` introduced `captureHidden` so recordings could hide the overlay, and
deleted the export-only `isCapturing` flag that did the same job for Save PNG.
The new flag looked like a general replacement, but only recording status wrote
it, so PNG export lost its hide step. The screenshot then contained the
annotations, and the existing compose step drew them again — every object
appeared twice and the toolbar appeared in the image.

The lesson is not "never delete a flag." It is that the export's
hide-before-capture step was a *behavior*, not an implementation detail, and
nothing enforced it. When two features need the same effect, either share one
mechanism deliberately or keep two independent ones — but name the invariant.

### Capture invariant (do not break)

Any path that captures pixels must hide the **annotation overlay** first. The
recording chip is the one deliberate exception: it is a separate host and is
meant to appear in the recording.

1. Hide `#capann-host` (the annotation shadow host) before requesting the capture.
2. Wait for a paint if the hide is state-driven; hide synchronously if you can.
3. Restore to `captureHidden` afterwards, never blindly to "visible".

| Path | How it hides | Restores to |
|---|---|---|
| Recording | `captureHidden` → host style + subtree wrapper (kept visible, panel unmounted, when **Annotate screen** is on) | — |
| PNG export | `captureTab`: host opacity | opacity cleared; `visibility` still follows `overlayVisible` (`!captureHidden \|\| annotateWhileRecording`) |
| Screenshot tool | `captureTab`: host opacity | same |
| Zoom lens snapshot | `captureTab(true)`: only the marks and the lens; the panel stays in the picture so it doesn't blink (`LensSnapshot.covered` says where). Placing a lens that would show the panel, or a screen mask being on, hides the whole host instead | same |
| Recording chip | never hidden — separate `#capann-recording-host` | — |
| Cancel dialog | not in a capture at all: never shown while its tab is recorded, closed on `recording-prepare-hide` (before the stream ID is minted); separate `#capann-dialog-host`, made only while open | — |

`captureTab` in `OverlayApp.tsx` is the one implementation of the one-shot
hide: make the host transparent synchronously, wait two frames and then 100 ms
(`HIDE_SETTLE_MS`; two frames alone let the overlay into about 1 capture in 20),
capture, restore. It uses opacity, not `visibility`, so the overlay still takes
clicks meant for it and never undoes a recording's hide. Captures
are chained so two can never overlap (an overlapping one would restore the
host while the other is still reading pixels). Add new capture paths there.

**Annotate screen** (Record view toggle) is the one opt-in exception: annotations
are meant to appear in the video, so the host stays visible while the Capann panel
is unmounted (`shellView`) until the chip's pencil bubble opens it. The bubble lives
in the chip host and talks to `OverlayApp` through `src/content/annotate-bridge.ts`.
The panel must still never be on screen at the moment the stream ID is minted.

Recording and export deliberately use separate mechanisms: export is a one-shot
hide, recording is a lifecycle state. Merging them reintroduces the bug above.

**The screenshot document swap.** While a screenshot is edited, `objects`,
`past`, and `future` hold the screenshot's annotations and the page's are
parked in `parkedDocRef`; `page-space.ts` maps every tool into the image
(`setImageSpace`). `scheduleSave` skips while a document is parked, so a
screenshot's marks never reach the tab's storage, and leaving the screenshot
(Back/Close) restores the page's document. Any new path that writes `objects`
or persists them must respect the parked state.

**The document space.** Scrolling marks are Premium, so the page's document is
in "page" space (scrolls with the page) or "screen" space (fixed on screen),
stored with it (`TabAnnotationState.space`, absent = page). `page-space.ts`
follows it (`setScrollWithPage`), and every mapping between annotations and the
screen goes through `pageScroll()`, never `window.scrollX/Y` (the zoom lens
snapshot is the one exception: it is a picture of the page). With Premium, a
screen-space document moves into page space at once, every object and history
entry shifted by the scroll so nothing jumps; without it, a page-space document
keeps scrolling until it is empty. The switch is skipped while a screenshot
holds the live document.

A Premium share job (upload + "Save a copy?") starts only after the capture has
ended and the overlay is visible again, so it never touches `captureHidden`.
The chip is also separate: it must never reuse `captureHidden`, or the timer,
controls, and camera preview would disappear from the video.

### Checklist for a fusion change

1. Read the fusion note at the top of `OverlayApp.tsx`.
2. List the *behavior* you are about to delete, not just the code.
3. Find every consumer — grep the flag or function name before removing it.
4. If another feature depends on that behavior, rewire it in the same change.
5. Re-test both halves: annotate + Save PNG, and record + save + discard. During recording, confirm the annotation panel is absent from the video, the chip is present with a live timer, and the camera preview sits in its corner (bottom right by default).
6. If ownership or an invariant changed, update this section and the fusion note.

## Architecture

### Extension Structure (`apps/extension/`)

```
manifest.json              Chrome extension manifest (Manifest V3)
src/background/
  service-worker.ts        Action/shortcut handling, tabCapture stream IDs, offscreen
                           lifecycle, downloads, badge, permission routing, stage logging
  premium.ts               Premium account (sign-in, upgrade, refresh), website hand-off
                           (onMessageExternal), share-status relay, link history
  side-panel.ts            Opens the side panel on a tab (Screenshot / Links / Settings)
src/content/               Content script injected into tabs (React, Shadow DOM)
  overlay.tsx              Shadow DOM setup and React root bootstrap; mounts OverlayApp
                           hidden until recording state is checked, plus the separate
                           #capann-recording-host for the recording chip
  OverlayApp.tsx           Chooser + workflow views, annotation state, canvases, input,
                           history, persistence, timer, mask (the largest file)
  recording-chip.tsx       Floating recording controls (timer, pause/resume, stop,
                           discard) and the camera preview (any corner) in their own host
  premium-panel.tsx        Premium pieces: account row (sign-in, upgrade; also in the
                           side panel), share card, "Save a copy?" dialog, Mark
                           screen's scroll nudge, free-build teaser
  cancel-dialog.tsx        "Are you sure you want to cancel?" over the page (its own
                           host), asked from the side panel's Settings; the side panel
                           shows the same dialog when the page can't
  remembered.ts            The panel's last choices (tool, color, size, options,
                           record toggles, camera bubble size) across pages and restarts
  shell.tsx                Shared draggable panel shell: header, Back/Close, positioning
  annotate-controls.tsx    Annotation controls rendered inside the shell (former Toolbar
                           body: tools, colors, size, head/fill/font/zoom options, timer,
                           mask; Style/Link/Save in screenshot mode)
  render.ts                Canvas rendering for all annotation types
  geometry.ts              Bounds, hit tests, and selection/eraser targeting
  text-bubble.ts           Shared text-bubble layout, wrapping, tails, fonts
  free-text.ts             Free text (Text tool): fonts, layout, resize, DOM composer
  zoom-lens.ts             Zoom lens drawing (snapshot + vector annotations)
  lens-mark.ts             A fixed lens: its stored picture, decoding, drawing
  lens-layer.ts            Small moving canvas for the lens under the cursor or being dragged
  number-mark.ts           Number marks: size, next number, drawing
  page-sections.ts         Finds the block of the page's layout under the pointer
  screenshot.tsx           Screenshot selector, framed stage, full-resolution export
  page-space.ts            Page <-> viewport coordinates and canvas transforms for scrolling;
                           screen space without Premium; image space for the screenshot editor
  icons.ts                 SVG path definitions for tool icons
src/offscreen/
  offscreen.html           Offscreen document entry (loads the IIFE recorder bundle)
  index.html               Unused near-duplicate of offscreen.html; not copied by the build
  recorder.ts              Tab track (capped size) straight into MediaRecorder, audio
                           mixing, camera preview frames, countdown arming, WebM chunks,
                           then the fix-up and the download request or share hand-off
  webm-fix.ts              Completes MediaRecorder's WebM: sizes, Duration, SeekHead, Cues
  share.ts                 Premium share jobs: upload + local-copy choice, never lose a file
  uploader.ts              Single or multipart upload with progress (XHR), retries
src/permissions/
  permissions.html         Visible one-time camera/microphone grant page (offscreen
                           documents cannot show permission prompts)
  permissions.ts           Requests each enabled device, then reports back
src/sidepanel/             Side panel, every build: Saved tab (sidepanel.tsx: with
                           Premium, links to screenshots and recordings (links-panel.tsx)
                           with playback (player-dialog.tsx); then "On this computer",
                           this session's saved recordings and screenshots, Show in
                           folder (recordings-panel.tsx)), Settings tab
                           (settings-panel.tsx, with the step slider; Keep a copy with
                           Premium); the premium build adds Screenshot style
                           (style-panel.tsx; sign-in/upgrade without Premium)
src/shared/
  types.ts                 Annotation types, tool ids, recording status/stages/error
                           codes, and the extension's message contracts (what crosses
                           to the API or website is re-exported from @capann/contract)
  features.ts              Edition gate, premiumActive(account), API_URL / SITE_URL / PRICING_URL
  screenshot-style.ts      Screenshot frame style: presets, storage, layout, drawFrame
  premium/store.ts         chrome.storage.local: session, copy preference, link history
                           (the API client itself is @capann/api-client)
scripts/
  build.mjs                esbuild bundler (TypeScript + React -> JavaScript), 5 entry points
  gen-icons.js             Old icon generator, retired: icons/ now holds the brand icon
                           (apps/website/public/brand/capann-icon-*.png; capann-logo.png
                           is the 192px one)
  smoke-test.mjs           Playwright automated testing
  premium-e2e.mjs          Premium client (@capann/api-client + uploader.ts) against wrangler dev
learn/                     Accurate handbook: architecture, annotations, recording,
                           making-changes. Read this before large changes.
```

`learn/` sits at the repository root; `apps/api/` and `packages/` are described
under [Repository Layout](#repository-layout).

### Runtime Flow

1. The user invokes Capann from the action or `Alt+Shift+S`. That invocation is what grants `tabCapture` for that tab.
2. The service worker messages the tab's content script; the in-page **chooser** opens.
3. `overlay.tsx` creates `#capann-host`, attaches a Shadow DOM, and mounts `OverlayApp` (host starts `visibility: hidden` until recording state is known, so persisted annotations never flash into a capture). It also creates `#capann-recording-host`, a separate always-visible host for the recording chip. The website's `/samples` page tells whether Capann is installed by looking for `#capann-host` (`apps/website/src/capann-detect.js`), so keep that id, or change both together.
4. `OverlayApp` owns two sibling views inside `CapannShell`: **Annotate** and **Record**.
5. Annotate uses two stacked canvases — bottom for committed objects, top for pointer input, previews, and selection handles.
6. Record pre-warms the offscreen recorder; Start counts down on screen (3/5/10 s), then mints a `tabCapture` stream ID, hands it to the offscreen document, and that document composes/encodes. The recorder streams camera preview frames to the chip, which draws the circular bubble (bottom right, or the corner it was dragged to) as part of the captured tab.
7. On save, the recorder creates a Blob URL and asks the service worker to `chrome.downloads.download` it. For a paid Premium session the stop command carries a share request instead, and the recorder hands the Blob to a share job (see [Premium Share Links](#premium-share-links)).

### Key Technical Details

**Manifest V3**: Service worker background (not persistent). Requires Chrome 116+ for the `tabCapture` route.

**Canvas Architecture**:
- Two overlapping HTML5 canvases injected into each tab, scaled by devicePixelRatio, **viewport-sized and fixed** (never page-sized — see `learn/canvas.md` for the memory cost)
- Annotations are stored in **page coordinates** and scroll with the page: pointer input goes through `pagePoint`, drawing goes through `setPageTransform`, and a scroll listener redraws both layers (`src/content/page-space.ts`). Only window scroll is tracked. Laser, spotlight, and the zoom lens stay in screen space (`setScreenTransform`)
- **Screen space (without Premium)**: the same functions ignore the scroll (`setScrollWithPage(false)`, `pageScroll()` = 0,0), so marks stay fixed on screen. The space is per document; see [the document space](#capture-invariant-do-not-break)
- **Image space**: while a screenshot is edited, `setImageSpace` makes the same functions map to the screenshot's own pixels, shown scaled to fit. Composers position through `screenPoint` and scale with `spaceScale`, and comment placement keeps bubbles inside the image
- **Zero-sized until needed**: both canvases are 0 × 0 while the tab has no marks, draw mode is off, and neither Mark screen nor the screenshot editor is open (`canvasesNeeded` in `OverlayApp.tsx`), since blank ones cost about 28 MB a tab. Anything new that draws on them in another state must be added there
- Bottom canvas: persisted annotations; top canvas: current stroke/shape and selection frames
- Top canvas only receives pointer events (`pointer-events: auto`) while a capturing tool is active, so the page stays usable otherwise
- Capturing tools: pencil, highlighter, arrow, rectangle, ellipse, text (comment), write (free text), number, eraser, select, plus spotlight in Section mode and zoom in Fixed mode (`capturesPointer`). Laser, cursor spotlight, and Follow zoom are non-capturing and must never block clicks.
- **Draw a document only through `drawAnnotations`** (canvas, Save PNG, screenshot export, all of them): the marks, then one dim layer with every lit section cut out, then fixed lenses above it. Drawing objects one by one would dim the page once per section

**Text Bubbles**:
- Clicking with the text tool opens a DOM composer in the Shadow DOM, anchored to the click point
- `Enter` sends, `Shift+Enter` adds a newline, clicking away sends, `Esc` cancels
- Bubbles are 140–280px wide and grow vertically; the composer scrolls after about six lines while committed notes render every line
- The composer and canvas share `text-bubble.ts` layout, so a note does not move or reflow on commit
- The tail and the composer's send button use the panel surface, not the palette color; only the send arrow is violet. The tail flips sides near viewport edges; hovering with the text tool draws only a subtle outline, never a scale effect
- Clicking a committed note with the text tool edits it in place; empty commits delete an existing note (undoable)
- Body and tail are one outline (`bubbleOutlinePath`), filled and stroked once, so there is no seam at the tail base
- With the Select tool, a selected comment shows a knob on its tail tip. Dragging it re-aims the pointer while the bubble stays put: the first drag pins the bubble (`TextAnnotation.bubble`), and the tail then leaves from whichever edge faces the tip. Comments without `bubble` keep automatic above/below placement against the whole page (`pageViewport`), so they do not flip while scrolling. A new comment whose on-screen placement differed from that (near a screen edge) is pinned where it was shown

**Free text**: a `freetext` annotation is lines typed as-is (no wrapping) at a top-left `position`, in one of four system font stacks (`free-text.ts`). The composer is a transparent textarea using the same layout, so text does not move on commit. Resizing scales the font; free text does not rotate.

**PNG Export**: `savePng` captures through `captureTab` (hide the shadow host synchronously, wait for it to be painted, capture, restore), then draws annotations **exactly once** onto the screenshot, offset by the scroll via `setPageTransform`. The screenshot is annotation-free by construction; if the hide step is ever missing, the capture already contains the annotations and they get drawn a second time.

**Storage**: `chrome.storage.session`, keyed by tab ID (`capann_tab_<id>`): `{ objects, space }`. Cleared on browser close and immediately on Clear. Preserve the "survives reload, not restart" behavior unless explicitly asked otherwise. Settings (`capann_settings`), the screenshot style, and the panel's remembered choices (`capann_remembered`) are in `chrome.storage.local`, so they survive a restart.

**Message Passing**: typed boundaries, all discriminated unions in `src/shared/types.ts`:
- `BackgroundToContentMessage` / `ContentToBackgroundMessage`
- `BackgroundToRecorderMessage` / `RecorderToBackgroundMessage`
- `WebsiteToExtensionMessage` (premium only): the website → service worker, checked against `siteUrl`

Any change to a message shape must update every participant. The website
messages are a contract with the separate website codebase.

**Permissions**: `<all_urls>`, `storage`, `downloads`, `tabCapture`, `offscreen`, `sidePanel` (every edition; it shows no install warning). There is no `tabs` permission: Capann never reads a tab's address, title, or icon (tab ids and `chrome.tabs` messaging, querying, capture, and events don't need it), and the Chrome Web Store rejected a build that asked for it unused. There is no `activeTab` either: `<all_urls>` already covers every page, and the right to record a tab comes from `tabCapture` itself when the presenter clicks the icon or presses a shortcut (tested with a real toolbar click). Add a permission only with the code that uses it. No `<all_urls>` alternative works — annotations and PNG capture must function on whatever the presenter is sharing. It also covers the API origin, which is what exempts the worker, offscreen document, and side panel from CORS.

### Recording Internals

**Order is load-bearing.** A `tabCapture` stream ID can be redeemed once and expires within seconds, so the sequence is fixed:

```
offscreen ready -> countdown (arm) -> hide overlay -> mint stream ID -> send ID -> getUserMedia (tab)
```

The countdown (3/5/10 s) runs before the hide, inside `#capann-host`, so the
same hide removes it; the stream ID is never minted until it ends, because an
ID minted before it would expire during it.

**The countdown is the warm-up.** `record-arm` (page → worker →
`offscreen-arm`) has the recorder start everything that doesn't need the tab:
the camera and microphone (a webcam can take a second or more), the camera
preview, and once per document an encoder warm-up (a short throwaway
recording; the first MediaRecorder in a document is otherwise slow to start).
At zero `start()` adopts them and only redeems the tab stream and starts the
recorder: about 0.2 s, measured, against 1.6 s cold without a camera. A
countdown that ends without a start sends `record-disarm`; a start that asks
for other devices, a failed start, and a 20 s TTL also release the armed
media, so the camera never stays on.

Minting before the recorder is ready is the main source of intermittent failures.

**The free limit.** Before anything else, `startRecording` reads the cached
account (`recordsWithoutLimit`, the same `paid` claim a stop uses to share) and,
without Premium, puts `limitMs` (3 minutes) on `offscreen-start`; it is read
first because nothing may wait between minting the stream ID and handing it
over. The recorder enforces it with one timeout for the time left, cleared on
pause and set again on resume (a single timeout isn't throttled like a
repeating timer in the hidden document, and the time is checked again when it
fires). At the limit it stops like a stop without a share request: the file is
finished and saved locally, and the `saving` status has `limitReached`. The
`recording` and `paused` statuses carry `limitMs` for the chip. A recording that
ends at the limit never becomes a link, even if a stop with a share request
arrives after it.

- `record-prewarm` creates the offscreen document and waits for its `offscreen-ready` signal before enabling Start.
- The worker refuses concurrent starts (`startInFlight`), ignores status from stale sessions, and closes the offscreen document on any startup failure so a timed-out start cannot leave the tab muted or a recorder running.
- The recorder checks `navigator.permissions.query()` **before** calling `getUserMedia()`. Offscreen documents cannot prompt, so an unpermitted device would otherwise hang forever; the device is skipped instead.
- **No canvas, no timer in the video path.** MediaRecorder records the tab's own video track, capped at 1920×1200 and 30 fps (`TAB_VIDEO_LIMITS`; the 320×180 minimum makes Chrome scale the tab down keeping its shape instead of letterboxing it). The old canvas, redrawn from a 33ms timer, cost a full-size copy per frame, and Chrome may throttle timers in the never-shown offscreen document (down to once a minute): recordings had video that thinned out and stopped while the audio carried on. The camera preview for the chip is driven by the camera's own frames (`MediaStreamTrackProcessor`), with a timer only as a fallback.
- **Startup doesn't wait for MediaRecorder's start event.** The file covers everything from `start()`, but with audio Chrome can hold the event about a second on a still tab, so the chip would appear late. `start()` returning "recording" confirms startup; a 5s watchdog fails a recorder whose start event never comes.
- Every startup await is bounded (tab stream 8s, camera/mic 6s in parallel, video 6s, audio 3s, recorder start 5s).
- Chrome allows one offscreen document per extension; the worker pings any existing one, closes it if stale, and retries once on "Only a single offscreen document may be created".
- Tab audio is muted by Chrome during capture, so the recorder pipes it back to local playback.
- Chunks stay in memory in the offscreen document; discard drops them without downloading.
- **Every recording is fixed up before it is saved or shared.** MediaRecorder writes WebM as a live stream (no Duration, no Cues, unknown sizes), so players show no length and VLC can't seek. After Stop the recorder sends a `saving` status ("Saving video…" in the Record view) and `webm-fix.ts` rewrites the container: real Segment and Cluster sizes, Duration, a SeekHead, and a cue at every video keyframe. The frames are untouched and the new Blob is assembled from slices of the old one, so nothing is copied in memory; any surprise keeps the file as recorded.
- **`saved` means the file is in Downloads**: the worker sends it when the download completes (`downloads.onChanged`), not when it starts.
- **Keep Chrome's download bubble.** Chrome can hold a download that already has every byte until the presenter answers its bubble (whether to keep the file, a scan). Hiding the bubble (`downloads.setUiOptions`) was tried and removed: the question had nowhere to show, so the save never finished.
- **A stalled save stops blocking Start.** The worker checks a recording's download every 2 s (`watchRecordingDownload`); after 5 checks in a row without progress (about 10 s) it sends `FILE_SAVE_STALLED`. That is a heads-up, not a failure. The Record view says Chrome may be waiting and enables Start, the Recordings tab shows "Waiting for Chrome" (`waiting` on the entry), and the download carries on. When it ends, `reportSaveResult` sends `saved` or `FILE_SAVE_FAILED`, but only if no newer recording has started since. A status meant for an old recording would end the current one on the page and bring the overlay back into the capture. While such a download reads its Blob, the offscreen document stays open (`offscreenDownloadsPending`), including when a permission grant would otherwise replace it.
- Saves are listed under "On this computer" in the side panel's Saved tab (`capann_recordings` in `chrome.storage.session`, `src/shared/recordings.ts`), so a recording can be followed and found after Capann's panel was closed. Saved screenshots and PNG exports are listed there too (`shot-<downloadId>`, `kind: "screenshot"`); `onDownloadFinished` never sends a recording status for one, since that status would end a recording in progress.
- **The offscreen document closes only when idle**: no recording, no share
  job, no fix-up in progress (`offscreen-ping` → `busy`), and no download still
  reading one of its Blobs (`offscreenDownloadsPending`). Closing it earlier
  would lose or cut off the file.

**Session logging**: each session gets an id and every stage transition logs
`[Capann] session=<id> stage=<stage> {...}`. Failures log the stage, browser error name, and message. The UI only ever shows friendly mapped messages — see the failure table in `learn/recording.md`.

**Recording stages**: `preparing-recorder`, `acquiring-tab-stream`, `preparing-video`, `starting-recorder`, `recording`, `paused`, `stopping`, `finalizing`, `idle`.

**Terminal statuses**: `saved` (the download completed), `sharing` (Premium: the file went to a share job), `discarded`, `error`. Before them, `saving` (not terminal): the capture is over and the file is being finished; Start waits.

**Recording error codes**: `TAB_CAPTURE_UNAVAILABLE`, `TAB_STREAM_ACQUISITION_FAILED`, `NO_VIDEO_TRACK`, `RECORDER_STARTUP_FAILED`, `OFFSCREEN_SETUP_FAILED`, `PERMISSION_DENIED_CAMERA`, `PERMISSION_DENIED_MICROPHONE`, `PERMISSION_DENIED_TAB_AUDIO`, `PROTECTED_PAGE`, `RECORDING_STOPPED_UNEXPECTEDLY`, `FILE_SAVE_FAILED`, `FILE_SAVE_STALLED` (a heads-up: the download is waiting on Chrome).

**Protected pages**: `chrome://`, `edge://`, extension pages, and the Web Store cannot be annotated or captured.

## Design System

Capann uses a dark, translucent, frosted-glass design system optimized for screen sharing.

### Design Tokens

`packages/design/capann.css` (`@capann/design`) is the canonical reference:
the tokens for both themes (dark default, light), the foundation (type,
layout, radius, elevation, glass, motion, toolbar geometry), and the
components (website: `cp-button`, `cp-icon-button`, `cp-glass`, `cp-title`,
`cp-lead`, `cp-list`, `cp-keycap`; toolbar: `cp-panel`, `cp-tool`, `cp-swatch`, `cp-slider`,
`cp-chip`, `cp-action`, `cp-float-chip`). It replaced `design-tokens.md`.
The website imports it; the extension's inline styles mirror it (its Shadow
DOM doesn't load the file yet), so change both together. Don't add colours,
radii, or fonts outside it without flagging them there.

**The website redesign** (branch `website-redesign`, one phase at a time) has its
own tokens: `packages/design/tokens.json`, generated into `tokens.css`, with
`base.css` for the page basics and the logo, and `components.css` for the frame
(nav, phone menu, footer) and the core components (it took over `cp-link`,
`cp-notice`, `cp-dialog` and `cp-plan` from `capann.css`). Edit `tokens.json` only, then run
`npm run design:tokens`. The website loads them after `capann.css`, so pages move
over one by one; the extension's toolbar values in `capann.css` are not part of
the redesign. Details are in `apps/website/AGENTS.md`.

**Colour roles:** violet is the one accent (primary action, active tool,
focus); mint is recording, success, and Save; red (`#FCA5A5` on dark) is an
error or time running out (the timer's last two minutes, a link's last day).
Nothing else is coloured: a heads-up (paused, starting, a device unavailable)
is plain text. Cream was retired.

The toolbar's core values:

```css
/* Surfaces */
--surface-base: #1C1C20;       /* panels, dialogs */
--surface-elevated: #26262B;   /* hover / pressed state on icon buttons */
--surface-translucent: rgba(28,28,32,0.72); /* glass chips */
--surface-panel: rgba(28,28,32,0.88);       /* the toolbar panel's glass */

/* Borders */
--border-hairline: rgba(255,255,255,0.08);
--border-hairline-strong: rgba(255,255,255,0.15);

/* Accent colors */
--accent-violet: #A78BFA;   /* primary — active tool, focus ring, drag handle */
--accent-mint: #86EFAC;     /* save / success actions */
--text-error: #FCA5A5;      /* errors, time running out */

/* Text */
--text-primary: #F5F5F7;
--text-muted: #8B8B93;

/* Radius */
--radius-panel: 28px;   /* the website's floating nav, dialogs */
--toolbar-radius: 24px; /* the toolbar panel (280px wide) */
--radius-icon: 12px;    /* icon buttons */
--radius-pill: 999px;   /* action buttons, color swatches */

/* Motion */
--dur-morph: 180ms;
--ease-morph: cubic-bezier(0.2, 0.8, 0.2, 1); /* fast, not bouncy */
--stagger-row: 50ms;    /* delay between toolbar rows fading in on expand */
```

### Typography
- **Font family**: Manrope, Inter, or system-ui fallback
- **Weights**: 400 (body), 500 (labels/active state)
- **Base size**: 13px for toolbar labels, never below 11px
- **Tabular numerals** for countdown timer and size values

### Translucency
```css
background: var(--surface-translucent);
backdrop-filter: blur(20px);
-webkit-backdrop-filter: blur(20px);
border: 1px solid var(--border-hairline);
```
Page content ghosts through the panel — this matters functionally, not just aesthetically, since the presenter needs to still see what's under the toolbar.

### Panel Structure

There is no separate collapsed circular button any more. `CapannShell` is one draggable panel with a header (title, optional Back, Close, mode actions) and a body. Annotate and Record are sibling views in that same shell, so they share position, header, and drag behavior.

The drag position is owned by `OverlayApp`, not the shell. Each view mounts a different `CapannShell`, so shell-local position state would be discarded on every view switch and snap the panel home. Holding it in the parent keeps the panel where the user put it across chooser → Annotate → Record; closing the panel clears it, and the next open docks top-right again.

**Annotate body** (`annotate-controls.tsx`):
1. **Main tools** (7-col grid): pencil, highlighter, arrow, rectangle, ellipse, Text (free text), Number. Active tool gets `--accent-violet` at ~18% fill with a violet icon. Clicking the active tool turns draw mode off.
2. **Extra tools** (same 7-col grid): Comment, select, laser, spotlight, zoom, eraser, Screenshot. In the screenshot editor, laser, spotlight, zoom, and Screenshot are hidden (`LIVE_ONLY_TOOLS`).
3. **Contextual options**, only when relevant (one shared `OptionRow`): arrow head style (triangle / chevron / stick / bender), shape fill toggle, Font (Text tool or a selected text, each choice shown in its own face), Light up (Cursor / Section) for Spotlight, and Lens (Follow / Fixed), Zoom (1.5× / 2× / 3×) plus Lens size (S / M / L).
4. **Color swatches**: `#EF4444`, `#0A0A0C`, `#FACC15`, `#22C55E`, `#FFFFFF`, plus a custom color picker. Black (`#0A0A0C`) is the default for a new install. Active swatch gets a ring in `--text-primary`.
5. **Size slider**: track `rgba(255,255,255,0.12)`, fill `--accent-violet`.
6. **Timer and mask chips** (owned by `OverlayApp`, not the controls): 5/10/15-minute countdown and Screen/Blackout/Whiteout cycling.
7. **Actions**: "Clear" (ghost, hairline border) and "Save PNG" (`--accent-mint` fill, dark text `#0A2E1B`). On a screenshot: "Style" and "Link" (ghost) and "Save" (mint); there is no Copy; the timer/mask add-ons are hidden there. Style and Link are absent in the free build and show a lock without Premium.
8. **Scroll nudge** (premium build, no Premium): after the page scrolls with marks on screen, a one-time note under the controls offers Premium (Upgrade when signed in, otherwise the Record view's sign-in); "Not now" hides it for the page. Never shown during an annotated recording.

**Side panel** (`src/sidepanel/`, every build): an extension page with the same tokens. In the premium build a tab bar separates **Screenshot** (frame style; sign-in and upgrade without Premium), **Saved** (links to screenshots and recordings with playback, then "On this computer": this session's saved recordings and screenshots, "Saving video…", then Show in folder, or "Moved or deleted"), and **Settings** (the countdown; with Premium, Keep a copy and what is paid for, with Cancel Premium); the free build shows Saved (only what's on this computer) and Settings. A stored `links` or `recordings` section from before opens Saved. Whoever opens it names the tab: `open-side-panel` / `premium-open-links` → `openSidePanel` (background/side-panel.ts) writes the section to `chrome.storage.session`, which the panel follows. **Settings** uses a step slider: a track with a dot per step, a thumb that snaps, and the steps labelled underneath (drag, click, arrows, Home/End).

**Panel footer**: every panel view ends with "Settings" (muted text with a gear) on a hairline, which opens the side panel's Settings tab. It is left out of the Annotate view during an annotated recording, where the panel is in the video.

**Countdown overlay** (`src/content/countdown.tsx`): the page dims (`rgba(10,10,12,0.45)`) and the seconds left sit on a card with the toolbar's glass, with Cancel (`Esc`). The number fades in each second (none under reduced motion).

**Annotate header title**: hovering (or keyboard-focusing) a tool previews its name (`TOOL_LABELS`) and what it does (`TOOL_CAPTIONS`, both in `shared/types.ts`) without picking it, each change fading in over `--dur-morph` with `--ease-morph` (`capann-title-in` in `shell.tsx`; none under reduced motion); otherwise the header shows the active tool the same way, or "Mark screen" and "Pick a tool to start drawing" when none is active. Tool buttons use `aria-label` and `aria-pressed`, with no `title` tooltip repeating the header. The screenshot editor does the same, falling back to "Screenshot". The caption has its own full-width line, so it isn't squeezed by the header actions. The panel's accessible name stays fixed (`CapannShell`'s `label`); the title and caption are polite live regions.

**Annotate header actions**: Undo and Redo (muted when their stack is empty), plus Duplicate and Delete (trash) while an annotation is selected. All four share one 26px `HeaderIcon` button so their hover, disabled, and focus treatment cannot drift apart.

**Record body**: camera / microphone / tab-audio toggles (on by default when available), a Start action, an "Allow" affordance when a device still needs permission, and concise status or unavailable-device notices.

**Recording chip**: once capture starts, a separate host (`#capann-recording-host`) shows a left-edge pill with elapsed time, pause/resume, stop & save, and discard, plus the camera preview, which can be dragged to any corner. It is intentionally recorded; the annotation host stays hidden. The recorder streams small camera preview frames to the chip instead of compositing its own bubble.

**Motion**: rows stagger in on view change (`--stagger-row`); keep transitions fast and non-bouncy. The shell drags via its header background — buttons handle their own clicks.

## Build System

- **TypeScript**: Type-safe development
- **React 19**: UI component library for shell, controls, and overlay
- **esbuild**: Fast bundling with JSX automatic runtime (dev & production)
- Outputs to `dist/` directory
- **Builds are production, watch is development**: every `build*` script minifies, uses production React, and leaves out source maps, because the content script loads in every tab (0.42 MB instead of 5 MB). Only `watch*` gives readable code, React's development checks, and inline source maps, so debug with it and never ship its output
- Type checking via `tsc --noEmit` before bundling

Five entry points, all bundled as IIFE targeting `chrome116`:

| Entry | Output |
|---|---|
| `src/background/service-worker.ts` | `dist/background/service-worker.js` |
| `src/content/overlay.tsx` | `dist/content/overlay.js` |
| `src/offscreen/recorder.ts` | `dist/offscreen/recorder.js` |
| `src/permissions/permissions.ts` | `dist/permissions/permissions.js` |
| `src/sidepanel/sidepanel.tsx` | `dist/sidepanel/sidepanel.js` |

`build.mjs` also writes the edition's manifest (see [Branch Strategy](#branch-strategy)) and copies `icons/`, `src/offscreen/offscreen.html` → `dist/offscreen.html`, `src/permissions/permissions.html` → `dist/permissions.html`, and `src/sidepanel/sidepanel.html` → `dist/sidepanel.html`.

Do not switch the offscreen, permission, or side panel bundles to ESM: their HTML loads them as classic scripts so listeners register as soon as the document parses.

## Development Workflow

All from the repository root:

```bash
npm install          # One install for every workspace
npm run build        # Type check + bundle to apps/extension/dist/ (edition from capann.config.json)
npm run build:free   # ...as the free edition
npm run build:premium # ...as the premium edition
npm run build:dev    # ...as premium with every Premium gate open ("Dev build"; never ship it)
npm run watch        # Auto-rebuild on file changes (also watch:free / watch:premium / watch:dev)
npm run typecheck    # Type check every workspace (extension, api, packages)
npm run test:wiring  # Recorder/worker wiring against the built extension
```

Load unpacked extension from `apps/extension/dist/` in Chrome (`chrome://extensions` → Developer Mode → Load unpacked). Reload the extension in `chrome://extensions` after each rebuild; then reload the target tab, since content scripts do not re-inject into open pages.

To exercise Premium locally, run the API (`npm run api:dev -- --port 8799`, with `apps/api/.dev.vars` from `.dev.vars.example`) and build with `npm run build:backend` (premium, pointed at `http://127.0.0.1:8799` and `http://localhost:5173`). `npm run api:test` and `npm run test:premium` run the API's and the client's end-to-end suites against it.

## Code Patterns & Conventions

- **Fusion discipline**: in `OverlayApp.tsx` and `service-worker.ts`, never replace a behavior belonging to one feature just because a new feature needs something similar. Rewire both paths — see [Fusion Code](#fusion-code-the-change-rule).
- **Tool System**: Drawing logic lives in `OverlayApp.tsx`; toolbar/controls only emit prop callbacks
- **State ownership**: `OverlayApp` owns annotations, tool, color, size, history, timer, mask, recording status, and the panel's drag position. Tool, color, size, the tool options, and the record toggles are remembered through `useRememberedChoices` (`remembered.ts`); a new control whose last value should carry over joins that object, not a new storage key. `CapannShell` is controlled — it renders the position it is given so the panel survives chooser/Annotate/Record switches; closing the panel clears the position.
- **History-aware mutations**: route every edit to saved annotations through the shared commit path so undo/redo and persistence stay consistent. One completed gesture equals one history entry.
- **Marks are immutable**: every edit makes a new annotation object. Bounds, stroke paths, and text layout are cached per object, and the renderer skips marks off screen (`drawAnnotations`); see `learn/canvas.md`
- **Transient state stays transient**: previews, selection frames, and drag state belong in React state or refs, never in the saved schema
- **Event handling**: pointer events captured on the top canvas, converted to annotation objects
- **Pointer discipline**: only capturing tools may set `pointer-events: auto`. Laser, the cursor spotlight, and Follow zoom must remain click-through; ask `capturesPointer`, since it depends on the mode too.
- **Shadow DOM isolation**: all UI injected via shadow root to prevent CSS conflicts
- **Type safety**: strong typing for annotations, tools, recording status, and every message
- **Styling**: inline styles (no CSS framework) using the tokens above
- **React**: hooks at top level, complete dependency arrays, and cleanup of listeners, timers, and animation frames in effects

## Skills

- **ai-slop-design** (`.agents/skills/ai-slop-design/SKILL.md`): Always use this skill when designing, building, restyling, or reviewing any web page or UI layout (the website in `apps/website/`, the extension's panels, the side panel) or its copy. It lists the patterns that make a design read as AI-generated (eyebrow labels, two-tone headlines, hero badges, card grids everywhere, borders plus shadows, decorative gradients and glows, animation everywhere, chatty copy, arrows on every link) and Capann's brand rules; run its checklist and fix every broken rule before showing a design. Break a rule only where the content genuinely needs it.
- **react-js** (`.agents/skills/react-js/SKILL.md`, skill name `react-optimise-skill`): Always invoke this skill when writing, editing, reviewing, or debugging React code in this repo (`OverlayApp.tsx`, `shell.tsx`, `annotate-controls.tsx`, and any other `.tsx` component). Covers hook-rule violations, stale closures, missing `useEffect` cleanup, object/array identity bugs, unnecessary re-renders, and other React correctness/performance/quality checks to run before finalizing changes.

## Testing

- `npm run test:wiring`: recorder/worker wiring against the built extension (either edition)
- `npm run api:test` and `npm run test:premium`: the API's and the extension client's end-to-end suites against `wrangler dev`
- `scripts/smoke-test.mjs` (Playwright) is out of date: it is hard-wired to another machine's paths and an old tool selector

Manual checks worth running for any non-trivial change:
1. `npm run typecheck && npm run build`
2. Annotate: draw each tool, undo/redo, reload the tab and confirm persistence, then Save PNG. In the saved image every object appears exactly once and the Capann panel is not visible.
3. Text and zoom: write a text, change its font, color, and size, edit it in place; select Zoom and confirm the lens magnifies, follows scrolling, and lets clicks through.
4. Screenshot: select an area, annotate it, change the style in the side panel (the frame updates live, with Premium), Link and Save; then Back and confirm the page's own annotations are unchanged. Without Premium the export has no frame.
5. Countdown and Settings: Start shows the countdown (5 s by default) and recording begins at zero; Esc and Cancel stop it with nothing captured. Change it in the side panel's Settings tab (open it from "Settings" at the bottom of the panel) and the next Start follows. In the free build the side panel shows only Settings.
6. Premium gates: without Premium, marks stay fixed while the page scrolls (and the nudge appears in the premium build); with Premium they scroll with the page, and upgrading mid-document doesn't move them. Play a link from the side panel's Links tab: the video seeks and Esc closes it.
7. Record: start with all inputs; confirm the annotation overlay/panel is absent from the video, the chip is visible with a live timer, pause/resume/stop/discard work from the chip, and the camera preview can be dragged to each corner.
8. Record with camera/mic denied: confirm recording still starts and the unavailable notice appears

## Implemented Features

- Undo/redo with a 50-state cap, plus duplicate and delete
- Select tool with move and resize handles
- Bender (curved) arrow connectors and arrow head styles
- Comment-style text bubbles with in-place editing
- Custom color picker alongside the core palette
- Countdown timer (5/10/15) and Screen/Blackout/Whiteout mask
- In-page Record / Annotate chooser in a shared draggable shell
- Tab recording to local WebM with a camera bubble (any corner), mic, tab audio, and an in-page recording chip
- A countdown before recording (3/5/10 s) and a Settings tab in the side panel (every build)
- Premium: email sign-in, upgrade, upload-to-link with auto-copy, "Save a copy?" choice, and a links side panel
- One-time camera/microphone grant page
- PNG export composited with annotations
- Free text (Text tool) with Sans/Serif/Mono/Hand fonts, color, and size
- Zoom lens (1.5×/2×/3×, S/M/L) that follows the cursor and stays click-through, or is fixed in place as a mark
- Number tool, colored comment dots, and a spotlight on chosen sections of the page
- Screenshot: drag-to-select, annotate on a frozen image, frame style in the side panel (Premium), Copy/Save
- Premium gates on annotation: scrolling marks (screen space without Premium) and screenshot styling
- Session playback: an HTML5 player, a modal on the side panel's Saved tab and a page of its own on the website's `/view-my-links`
- Screenshot links (Premium): Link in the screenshot editor shares a PNG as a 7-day link

## Premium Backend

`apps/api/` is the Cloudflare Worker (TypeScript, Wrangler), a workspace with its
own `package.json`, `tsconfig.json`, and tests. It shares nothing with the
extension at runtime except `@capann/contract`, which defines every request and
response shape, error code, route path, and limit the two agree on.

- **Email**: sign-in links go through Resend (`apps/api/src/email.ts`); when Resend's daily or monthly quota is used up, through Cloudflare Email Sending instead (the `EMAIL` binding, off until a sending domain is in Cloudflare). See `learn/backend.md`.
- **Identity**: no accounts. A user is an email address proven by short-lived HS256 tokens
  with a purpose claim (`login`, `links`, `session`, `upload`); each route accepts only its purposes.
- **State**: KV `sub:<email>` (the address's subscriptions and days by id, written by the
  Bachs webhook and by Cancel), R2 `recordings/<uuid>.<ext>` (videos, and screenshots as `.png`, PNG only, up to 25 MiB through `POST /api/upload`)
  plus an `owners/<sha256(email)>/` index, and a `RateLimiter` Durable Object for
  rate limits (3 emails per address, 10 per IP, per 15 min) and single-use login links.
- **Retention**: R2 lifecycle deletes both prefixes after 7 days (`apps/api/r2-lifecycle.json`);
  the Worker also refuses anything older than 7 days, because lifecycle deletion lags.
- **Uploads re-check KV**, not the session's `paid` claim, which can be 30 days stale.
- **Clients**: the extension (see below) and the website: `/verify`,
  `/view-my-links` (with `/verify?…&next=checkout`, the checkout link, `&days=N` for days),
  and `/upgraded` (`apps/website/src/pages/`), and the pricing section's Pay-per-day.
- **Bachs** (docs.bachs.io; append `.md` to a page) is isolated in `apps/api/src/bachs.ts`:
  checkout sessions, cancelling at the period's end, webhook signature, and the five
  events it needs (`customer.subscription.created/updated/deleted`, `invoice.paid`, and
  `checkout.completed` for Pay-per-day). Access follows the subscription's status, or lasts
  the days bought. Days go to the address the checkout was made for (`capann_email` in its
  metadata), which was checked for a subscription first. Webhooks can repeat or arrive out of order: keep the rules in `applySubscriptionEvent`
  (older events ignored, ended is final, only `BACHS_PRODUCT_ID` starts Premium) and
  `applyDayPass` (each checkout counts once, days add up, no grace period). Checkout always
  sends the price from the contract and `customer_bears_fee: false`; never rely on the
  product's price in Bachs. The API key's prefix picks sandbox or live. Only sandbox
  payments have gone through it so far.
- Run `npm run typecheck` (every workspace) and `npm run api:test` after backend changes.
  Change a route's request or response shape in `@capann/contract` first: the
  extension and the website then fail to typecheck until they are updated too.

## Premium Share Links

The extension half of Premium (premium build only; everything is behind `PREMIUM_ENABLED`).

- **Who holds what.** The session token lives in `chrome.storage.local` and is
  used only by the service worker, the side panel, and (passed in the stop
  command) the offscreen document, which has no `chrome.storage`. The page gets
  an `AccountSummary` without the token. API calls never come from the content
  script: it is not CORS-exempt.
- **Sign-in.** Record view → `premium-sign-in` → magic link → the website's
  `/verify` exchanges the token and sends `{ kind: "capann-session", token }`
  via `chrome.runtime.sendMessage(extensionId, …)`. The worker accepts it only
  from `siteUrl` and confirms the token with `GET /api/auth/session` before
  storing it.
- **Paid check.** The stop uses the cached `paid` claim; the server re-checks on
  upload. A 402 falls back to a local save and marks the session unpaid; a 401
  signs out. The Record view re-checks `paid` when it opens and on window focus,
  which is how an upgrade made in the checkout tab appears.
- **Stop → share.** `sendRecorderCommand("stop")` adds `share: { token,
  copyPreference }`. `finalize()` then sends the terminal `sharing` status and
  starts a job in `offscreen/share.ts`. A recording that ends on its own (tab
  closed) has no stop command and is saved locally.
- **Share jobs** live in the offscreen document, not the worker: the worker can
  be stopped after ~30 s idle, shorter than a presenter may take to answer "Save
  a copy?". Each job publishes `ShareJobStatus` with its own `tabId`; the
  worker relays it to the tab and saves the link to history.
- **Never lose a recording.** A failed upload saves the local copy whatever was
  chosen. The Blob is released only after the upload succeeded or the copy
  reached Downloads. Start is disabled ("Finishing your link…") until then.
- **Clipboard.** The page copies the link with `navigator.clipboard` as soon as
  it exists. That needs the tab focused; otherwise the card shows a Copy button.
  There is no `clipboardWrite` permission on purpose (it adds an install warning).
- **Playback.** **Play** on a link opens it in a `<video>` (**View** on a
  screenshot's link shows the image instead): a modal in the
  Saved tab, and on the website a player page at `/view-my-links?play=<id>`
  (behind the same links token). The link itself streams with byte ranges. See
  [Premium Features](#premium-features) for the WebM duration fix.
- **Side panel.** Links are the top of the shared side panel's Saved tab. `premium-open-links`
  calls `openSidePanel(sender, "saved")` (background/side-panel.ts), which runs
  `sidePanel.open()` synchronously in the message handler (it needs the click's
  user gesture) and falls back to opening `sidepanel.html#links` in a tab.

## Explicitly Out of Scope

- **Screen or window recording.** Would require an explicit source picker and `desktopCapture.chooseDesktopMedia` from a visible extension page, since the service worker needs a `targetTab` and that stream cannot be consumed by an offscreen document. Do not implement unless asked directly.
- **Uploading or sharing recordings in the free tier.** Free recordings stay local; cloud links are Premium only, through `apps/api/`.
- **`clipboardWrite` permission.** Auto-copy uses the page's clipboard and falls back to a Copy button; the permission would add an install warning.

## Future Considerations

- **Persistent storage option** (`chrome.storage.local`) for annotations that survive browser restart
- **More shape types** (lines, polygons, freeform paths)
- **Cursor spotlight (auto)**: Soft radial dim-and-glow that follows the mouse automatically, no click needed. Distinct from the manual laser pointer — this stays on the whole time and quietly draws the eye, useful for dense screens (spreadsheets, code) where you're not actively drawing.
- **Click-ripple**: Brief ring animation on every click, so remote viewers see exactly where you clicked, not just where the cursor drifted.
- **Snap-to-shape**: A rough freehand circle/rectangle straightens into a clean one on release. Cheap to build, disproportionately raises perceived polish.
- **Export as short GIF** (not just PNG): Captures the annotation sequence (not just the end state), useful for async follow-ups ("here's what I pointed out, review on your own time").
- **Touch/stylus optimization**: Pressure sensitivity and palm rejection
- **Collaborative annotation**: Multi-user annotations via WebRTC or extension messaging
