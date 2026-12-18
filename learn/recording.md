# Recording workflow

Capann's recording UI is in the page overlay. The Chrome action opens the Record / Annotate chooser; choosing Record displays camera, microphone, and tab-audio options before capture. Those inputs are enabled by default when available.

## Free in every edition, up to 3 minutes

Recording is free in both the free and premium editions. Without Premium a recording stops and is saved after 3 minutes of recorded time (pauses aside): the worker puts `limitMs` on `offscreen-start` unless Premium is active, and the recorder stops itself at the limit exactly as a stop without a share request does, with `limitReached` on its `saving` status. The chip's time turns red for the last 30 seconds, and the Record view says "Free recordings stop at 3 minutes." under Start, and "It stopped at 3 minutes, the free limit." after one did. Premium has no limit. Premium (a paid account in the premium build; `premiumActive` in `src/shared/features.ts`) adds shareable links with playback, marks that scroll with the page, screenshot styling, and later the browser-AI layer. In the premium build, a paid user's stop uploads the recording and copies a 7-day link instead of downloading it; everyone else, and every recording that ends without a stop command, is saved locally exactly as described here. See [Premium share links](premium.md).

Once recording starts, the annotation overlay and panel disappear, but a compact recording chip stays on the left edge. It shows elapsed time, pause/resume, stop & save, discard, and a circular camera preview, bottom right by default. The chip is a **separate shadow host** (`#capann-recording-host`) and is intentionally part of the tab capture, so it appears in the saved video. The annotation host (`#capann-host`) remains hidden for the whole capture.

Capann records **the tab it is running on**. There is no source picker: Chrome's `desktopCapture` picker cannot be used from a service worker without a `targetTab`, and a `targetTab`-scoped stream cannot be consumed by the extension's offscreen document. Tab capture IDs from `tabCapture` are the supported route (Chrome 116+).

## Camera and microphone permission

Camera and microphone access belongs to the extension origin, and **offscreen documents cannot show a permission prompt**. When permission is missing, Chrome leaves `getUserMedia()` pending forever; this used to surface as "The recording component did not respond" after the 20s command timeout.

The recorder therefore checks `navigator.permissions.query()` first and skips an unpermitted device instead of calling `getUserMedia()`, so recording always starts with the inputs that are available.

To grant access, the Record view shows "Camera and microphone need permission" with an **Allow** action when an enabled option is not granted. That sends `record-request-permission`; the service worker opens `permissions.html` in a small popup window. The page requests each enabled device (Chrome shows the prompt there), then sends `permission-granted` with the resulting states. Because a new grant only applies to documents loaded afterwards, the worker closes the offscreen document and notifies the tab; the panel prepares a fresh recorder, which can now capture the camera and microphone. The page closes itself on success.

A denied or dismissed grant never blocks recording: Start still works, the device is skipped, and the existing "unavailable" notice explains it.

## Capture flow

1. When the Record view opens, `OverlayApp.tsx` sends `record-prewarm`. The service worker creates `offscreen.html` and waits for its `offscreen-ready` signal before enabling Start (`preparing-recorder`).
2. On Start, `OverlayApp.tsx` commits active text, exits drawing mode, and synchronously hides `#capann-host` (annotations, panel, timer/mask chips, and text composer) before sending `record-start` in the same click. The separate `#capann-recording-host` is not hidden: its chip and camera preview are meant to be recorded.
3. The service worker:
   a. Confirms the recorder is ready. If it is not, it awaits readiness first, so the stream ID is minted only when something can redeem it (`preparing-recorder`).
   b. Hides the annotation host on the tab again as a safety net.
   c. Calls `chrome.tabCapture.getMediaStreamId({ targetTabId })` and then immediately sends the ID to the offscreen recorder, with no awaits in between (`acquiring-tab-stream`). IDs expire within seconds.
4. The offscreen document (`src/offscreen/recorder.ts`):
   a. Redeems the ID with `getUserMedia()` using `chromeMediaSource: "tab"` constraints (`acquiring-tab-stream`), capped at 1920×1200 and 30 fps (`TAB_VIDEO_LIMITS`). With only a maximum Chrome letterboxes the tab into that box; the 320×180 minimum (a different shape) makes it scale the tab down keeping its shape instead. Uncapped, a Retina tab arrives at 3360×2100, which VP9 can't encode in real time.
   b. Records the tab's own video track and mixes microphone audio with tab audio, routing captured tab audio back to local playback (`preparing-video`). There is no canvas and no timer in the video path: the old compositor copied every frame onto a canvas from a 33ms timer, and Chrome may throttle timers in the never-shown offscreen document (down to once a minute), so videos thinned out and stopped while the audio went on. The camera bubble is **not** in the recorder's video; the recorder streams small preview frames (`recorder-camera-frame`) to the page chip, which crops them into a circular bubble (bottom right until the presenter drags it to another corner). Because the chip is in the tab, the bubble is part of the capture and the video matches what the presenter sees — and there is exactly one bubble. The preview is driven by the camera's own frames (`MediaStreamTrackProcessor`), with a timer only where that is missing. Hovering the bubble reveals a size control that cycles S → M → L; M is the default.
   c. Creates `MediaRecorder` and confirms startup as soon as `start()` returns "recording" (`starting-recorder`): the file covers everything from there. Its `start` event can come about a second later (with audio, Chrome holds it until it can mux a video frame, and a still tab sends few), so waiting for it made the chip appear late; a 5s watchdog fails a recorder whose event never comes. Every startup await is bounded (tab stream 8s, camera/mic 6s in parallel, video 6s, audio 3s) so the worker always gets a response.
   d. Records WebM chunks in memory. On Stop it reports `saving` (the Record view shows "Saving video…") and fixes the file up with `webm-fix.ts`: MediaRecorder writes WebM as a live stream with no Duration, no seek index, and unknown sizes, so players show no length and VLC can't seek. The fix writes the real sizes, the Duration, a SeekHead, and a cue at every video keyframe, assembling the new Blob from slices of the old one (nothing copied in memory); any surprise keeps the file as recorded. Then it creates a Blob URL and sends `recorder-download-request`. The worker starts the download and reports `saved` only when it completes (`downloads.onChanged`); the offscreen document, which holds the Blob, closes after that. Chrome's download bubble stays visible: Chrome can hold a finished download until the presenter answers it (whether to keep the file, a scan). If the download makes no progress for about 10 s, the worker sends `FILE_SAVE_STALLED`. The Record view then says Chrome may be waiting and enables Start again, while the download carries on. Its late `saved` or `FILE_SAVE_FAILED` reaches the page only if no newer recording has started since (`reportSaveResult`). Discard drops chunks without downloading. If the stop command carried a Premium share request, the recorder instead reports the terminal `sharing` status and hands the fixed Blob to a share job ([Premium share links](premium.md)); the document then stays open until that job and any copy download finish.
   e. Every save is listed under "On this computer" in the side panel's Saved tab for the browser session (`src/shared/recordings.ts`): "Saving video…" (or "Waiting for Chrome" after a stall), then the file with Show in folder, so a recording can be found after Capann's panel was closed.
5. Recording state/chunks are temporary and do not survive a browser restart.

Camera, microphone, or tab audio may be unavailable independently. The recorder keeps going with available inputs and reports unavailable sources in the Record view. Tab video is required; if it fails, capture stops with a recoverable error and no file is created.

## Why the stream ID is created last

A `tabCapture` ID can only be redeemed once and expires quickly. Creating it before the offscreen document is ready is the main source of "it worked yesterday" failures, so the order is fixed:

```
offscreen ready -> countdown -> hide overlay -> mint ID -> send ID -> getUserMedia
```

Start doesn't capture at once: the page counts down first (`countdown.tsx`; 5
seconds by default, 3 or 10 from the side panel's Settings tab). `requestRecording`
in `OverlayApp.tsx` runs the count and calls the unchanged `startRecording` at
zero. The countdown sits in `#capann-host`, so the usual hide removes it, and the
ID is minted only after it, since one minted before would expire during it. Esc,
Cancel, or leaving the Record view stops it, and no capture starts.

The countdown is also the warm-up. When it begins, the page sends `record-arm`
and the recorder (`offscreen-arm`) starts what doesn't need the tab: camera and
microphone, the camera preview, and once per document a short throwaway
recording that wakes the encoder. At zero, `start()` adopts them (`takeArmed`)
and only redeems the tab stream and starts MediaRecorder, about 0.2 s. Without
the warm-up a first recording took 1.6 s even with no camera, and a webcam adds
a second or more. A countdown that ends without a start sends `record-disarm`;
different devices at start, a failed start (`cleanup()` releases `adopting`),
and a 20 s TTL release the armed media too, so the camera never stays on.

The worker also refuses to run two starts at once (`startInFlight`), ignores status messages from sessions other than the current one, and closes the offscreen document on any startup failure so a timed-out start cannot leave the tab muted or a recorder running.

## Startup stages (console trace format)

Each recording session gets a unique `sessionId` (e.g., `1702345678901-abc123`). The service worker and offscreen document log every stage transition:

```
[Capann] session=<id> stage=preparing-recorder
[Capann] session=<id> stage=preparing-recorder {"ready":true}
[Capann] session=<id> stage=acquiring-tab-stream
[Capann] session=<id> stage=acquiring-tab-stream {"hasStreamId":true}
[Capann] session=<id> stage=preparing-video
[Capann] session=<id> stage=starting-recorder {"ok":true}
```

On failure, the exact stage, browser error name, and message are logged:

```
[Capann] session=<id> stage=acquiring-tab-stream code=TAB_CAPTURE_UNAVAILABLE error=RecordingStartupError: Extension has not been invoked for the current page (see activeTab permission).
```

The in-page UI receives only concise, friendly status messages (see "Failure mapping" below).

## Failure mapping

| Internal code | Stage | User-facing message |
|---------------|-------|---------------------|
| `TAB_CAPTURE_UNAVAILABLE` | `acquiring-tab-stream` | "Capann can't record this tab. Open Capann on a regular webpage or web app, then try again." |
| `TAB_STREAM_ACQUISITION_FAILED` | `acquiring-tab-stream` | "Chrome started capturing the tab but Capann couldn't use it. Try again." |
| `NO_VIDEO_TRACK` | `preparing-video` | "That tab can't be recorded. Choose another webpage or web app." |
| `RECORDER_STARTUP_FAILED` | `starting-recorder` | "Capann could see the tab but couldn't start the recording. Try again." |
| `OFFSCREEN_SETUP_FAILED` | `preparing-recorder` | "Capann couldn't prepare recording. Try again." |
| `PERMISSION_DENIED_CAMERA` | (non-blocking) | "Camera unavailable — your recording will continue without the camera bubble." |
| `PERMISSION_DENIED_MICROPHONE` | (non-blocking) | "Microphone unavailable — your recording will continue without microphone audio." |
| `PERMISSION_DENIED_TAB_AUDIO` | (non-blocking) | "Tab audio unavailable — your recording will continue without audio from this tab." |
| `PROTECTED_PAGE` | (any) | "This page can't be recorded — Chrome protects browser pages. Open a website or web app, then try again." |
| `RECORDING_STOPPED_UNEXPECTEDLY` | (runtime) | "Recording ended unexpectedly — your video wasn't saved. Start a new recording when you're ready." |
| `FILE_SAVE_FAILED` | (finalize) | "Recording is ready, but couldn't be saved — check your download permissions, then record again." |
| `FILE_SAVE_STALLED` | (finalize; a heads-up in plain text) | "Chrome hasn't saved your video yet. Check Chrome's downloads: it may be waiting for you to keep the file." |

On any startup failure, the session is invalidated, acquired tracks are stopped, timers and canvas resources are cleared, the offscreen document is closed, the action badge is reset, the overlay is restored, and no download is created.

## Controls and status

- Open Capann through the Chrome action or `Alt+Shift+S` on the tab you want to record. That invocation is what grants `tabCapture` for the tab.
- Start from the in-page Record view. Once recording starts, the annotation overlay stays hidden for the duration, even if its UI is dismissed or the tab navigates. The **recording chip** remains on the left edge with:
  - elapsed active recording time and a pulsing record dot (violet while paused),
  - pause / resume,
  - stop & save,
  - discard (trash).
- The chip is rendered in `#capann-recording-host`, separate from `#capann-host`. It is intentionally part of the tab, so the chip and the camera preview are recorded. The camera preview appears only when the camera option was on and the recorder got a camera stream. The bubble is circular; hovering it reveals a Phosphor expand control that cycles S → M → L (M by default), and the size is captured with the tab. Dragging the bubble moves it; on release it glides to the nearest screen corner. Its size and corner are remembered (`remembered.ts`). The dock renders after the bubble, so the controls stay on top when the bubble sits in a left corner.
- Elapsed time is active time, not wall-clock time: paused spans are excluded. The recorder emits a stable `startedAt` shifted by accumulated active time, and the chip ticks locally between one-second status updates.
- The Chrome action badge/title shows recording or paused state. Click the action to stop and save.
- `Alt+Shift+T` pauses or resumes while recording; otherwise it cycles the annotation tool.
- `Alt+Shift+C` discards while recording; otherwise it clears annotations.
- `Alt+Shift+S` opens Capann when idle; while recording it follows the action behavior and stops/saves.

## Code paths

- `src/content/OverlayApp.tsx`: chooser, input options, annotation-overlay visibility, and the Record view's status.
- `src/content/recording-chip.tsx`: floating recording controls and the circular camera preview (any corner). Mounted in `#capann-recording-host` by `overlay.tsx`, independent of `captureHidden`.
- `src/shared/types.ts`: `RecordOptions`, `RecordingStatus`, `RecordingStage`, `RecordingErrorCode`, `MediaPermissionState`, and message contracts (`record-prewarm`, `record-permission-state`, `record-request-permission`, `permission-granted`, `recording-permission`, `record-start`, `record-pause`, `record-resume`, `record-stop`, `record-discard`, `camera-preview-frame`, `recorder-camera-frame`, `offscreen-ping`, `offscreen-permission-state`, `offscreen-start`, `offscreen-progress`, `recorder-download-request`, `recorder-final-status`).
- `src/background/service-worker.ts`: `tabCapture.getMediaStreamId`, offscreen lifecycle, typed `sendMessage` request/response, startup stage logging, failure mapping, action badge, shortcuts, chip commands, camera-frame relay, download handling, status relay.
- `src/offscreen/recorder.ts`: message listener (no persistent port), media acquisition, camera preview frame streaming, audio mixing/playback, WebM chunks, progress reporting (`offscreen-progress`), download request or share hand-off, discard. Answers `offscreen-ping` with `busy` while a share job needs the document.
- `src/offscreen/offscreen.html`: offscreen document entry point. It loads `offscreen/recorder.js` as a classic script (the bundle is an IIFE), so the message listener registers as soon as the document parses.
- `src/permissions/permissions.html` and `.ts`: the visible one-time camera/microphone grant page.
- `scripts/build.mjs`: bundles the content overlay, offscreen recorder, and permission page, and copies both HTML entry points into `dist/`.

When changing this flow, preserve the ordering above: ready offscreen → hide the annotation host → mint the tab stream ID → hand it over immediately. Keep recording data local and temporary, keep the annotation host hidden for all active capture states (the chip host is the deliberate exception), and return a clear final status so the content script can restore the UI.

## Browser limitations

- Capture is limited to the tab where Capann was invoked. Chrome grants `tabCapture` per tab on an extension invocation (action click or command) and rejects other tabs with "Extension has not been invoked for the current page".
- Protected pages (`chrome://`, `edge://`, extension pages, Web Store) cannot be captured.
- When a tab is captured, Chrome mutes its normal audio output; Capann sends the captured audio back to the local output so the presenter still hears it.
- If the tab is closed or navigates to a protected page during recording, the capture ends. Capann finalizes the partial recording and reports "Recording ended unexpectedly — your video wasn't saved."
- The offscreen document is created on-demand and closed when idle. Chrome may suspend it under memory pressure; the service worker recreates it automatically on the next recording.
- Chrome allows only one offscreen document per extension. Before creating one, the service worker looks for *any* existing offscreen document, pings it, and closes it if it is stale (for example a document left behind by an older build, or one whose script failed to load). If Chrome still rejects the creation with "Only a single offscreen document may be created", the worker closes the leftover instance and retries once.
- The offscreen document sends `offscreen-ready` once its listener is registered. The service worker waits for that signal (10s cap) before sending any command.
- Tab stream IDs expire within seconds if not consumed, so the offscreen document must be ready before the ID is minted.
- Camera and microphone cannot be granted from an offscreen document; a visible extension page must obtain the grant first. A grant only affects documents loaded after it, so the recorder is recreated after a grant. Denied access degrades gracefully; it never blocks tab video.

## Future: Screen and window recording

Recording the whole screen or another application window is out of scope. Adding it would mean:

1. Adding an explicit source selector (Tab / Window / Screen) in the Record view.
2. Using `desktopCapture.chooseDesktopMedia` from a visible extension page rather than the service worker, because service-worker calls require a `targetTab` and the resulting stream cannot be used by an offscreen document.
3. Testing audio behaviour per platform (macOS requires explicit screen-recording permission per app; Windows uses the system audio stack).
4. Keeping tab capture as the default so existing users see no behaviour change unless they opt in.

Do not implement screen or window capture now.
