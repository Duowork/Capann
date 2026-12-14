import type {
  RecordingErrorCode,
  RecordingStage,
  RecordingStatus,
  BackgroundToRecorderMessage,
  ShareRequest,
} from "../shared/types";
import { chooseCopy, shareBusy, startShareJob } from "./share";
import { fixWebm } from "./webm-fix";

const OFFSCREEN_TARGET = "offscreen" as const;

type StartMessage = {
  kind: "offscreen-start";
  sessionId: string;
  streamId: string;
  tabId: number;
  camera: boolean;
  microphone: boolean;
  tabAudio: boolean;
  limitMs?: number;
};

let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let tabStream: MediaStream | null = null;
let cameraStream: MediaStream | null = null;
let microphoneStream: MediaStream | null = null;
let outputStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let stopCameraPreview: (() => void) | null = null;
/** Fails a recorder whose start event never comes (see start()). */
let startWatchdog = 0;
/** True from stop until the finished file is handed over (see finalize). */
let finishing = false;
let statusTimer = 0;
let accumulatedMs = 0;
let activeStart = 0;
let discardRequested = false;
let missingInputs: string[] = [];
let currentSessionId: string | null = null;
let currentTabId = -1;
// Set by a Premium stop: the finished file becomes a share job instead of a
// download. Cleared on every start, so it never leaks into the next recording.
// A recording that ends on its own (the tab closed) has no stop command, so it
// is always saved locally.
let shareRequest: ShareRequest | null = null;
// Without Premium the worker sends a limit: the recording stops and is saved
// once this much has been recorded (pauses aside). See armLimit().
let limitMs: number | null = null;
let limitTimer = 0;
/** This recording was stopped by its limit, not by a stop command. */
let limitReached = false;

// Signal readiness immediately when the offscreen document loads.
void chrome.runtime
  .sendMessage({
    kind: "offscreen-ready",
    target: OFFSCREEN_TARGET,
  })
  .catch(() => undefined);

class RecorderStartupError extends Error {
  constructor(
    readonly code: RecordingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RecorderStartupError";
  }
}

// Offscreen documents never show permission prompts, so Chrome leaves
// getUserMedia() pending forever when camera or microphone access has not been
// granted. Every startup step is bounded so the worker always gets an answer.
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function queryPermission(
  name: "camera" | "microphone",
): Promise<PermissionState> {
  try {
    return (await navigator.permissions.query({ name })).state;
  } catch {
    // No Permissions API entry: let getUserMedia decide (with a timeout).
    return "granted";
  }
}

function emit(status: RecordingStatus): void {
  void chrome.runtime
    .sendMessage({ kind: "record-status", status, target: OFFSCREEN_TARGET })
    .catch(() => undefined);
}

function emitProgress(sessionId: string, stage: RecordingStage): void {
  void chrome.runtime
    .sendMessage(
      { kind: "offscreen-progress", sessionId, stage, target: OFFSCREEN_TARGET },
    )
    .catch(() => undefined);
}

function currentStatus(paused = false): RecordingStatus {
  const flags = {
    camera: Boolean(cameraStream?.getVideoTracks().length),
    microphone: Boolean(microphoneStream?.getAudioTracks().length),
    tabAudio: Boolean(tabStream?.getAudioTracks().length),
    unavailable: missingInputs,
    sessionId: currentSessionId!,
  };
  const limit = limitMs === null ? {} : { limitMs };
  if (paused) return { state: "paused", elapsedMs: accumulatedMs, ...flags, ...limit };
  // `startedAt` is a timestamp on the same clock as the chip's Date.now(),
  // shifted back by every active millisecond. Do not use the raw wall-clock
  // start: that would count paused time. Also do not rebuild this from
  // `accumulatedMs` alone on every tick — that would push the timestamp
  // forward once per second and make the chip's elapsed time appear frozen.
  const elapsedMs = accumulatedMs + (performance.now() - activeStart);
  return {
    state: "recording",
    startedAt: Date.now() - elapsedMs,
    ...flags,
    ...limit,
  };
}

/** Recorded time so far, pauses aside. */
function recordedMs(): number {
  return accumulatedMs + (recorder?.state === "recording" ? performance.now() - activeStart : 0);
}

// The limit is one timeout for the time left, set again on every resume. A
// single timeout isn't throttled like a repeating timer in this never-shown
// document, and the time is checked again when it fires, early or late.
function armLimit(): void {
  window.clearTimeout(limitTimer);
  if (limitMs === null || recorder?.state !== "recording") return;
  limitTimer = window.setTimeout(reachLimit, Math.max(0, limitMs - recordedMs()));
}

function reachLimit(): void {
  const active = recorder;
  if (limitMs === null || active?.state !== "recording") return;
  if (recordedMs() < limitMs - 20) {
    armLimit();
    return;
  }
  // A stop without a share request: the file is finished and saved locally,
  // and the `saving` status says why it stopped.
  accumulatedMs += performance.now() - activeStart;
  limitReached = true;
  shareRequest = null;
  active.stop();
}

// Chrome's tab-capture stream ID is issued by the service worker and redeemed
// here with the legacy `chromeMediaSource: "tab"` constraints.
//
// The size is capped: uncapped, a Retina tab arrives at its full pixel size
// (3360×2100 on a 16" MacBook), which VP9 can't encode in real time, so frames
// were dropped. With only a maximum, Chrome letterboxes the tab into exactly
// that box; a minimum with a different shape makes it scale the tab down
// within the box instead, keeping its shape (1680×963 at 2× → 1920×1100).
const TAB_VIDEO_LIMITS = {
  minWidth: 320,
  minHeight: 180,
  maxWidth: 1920,
  maxHeight: 1200,
  maxFrameRate: 30,
};

function tabConstraints(
  streamId: string,
  audio: boolean,
): MediaStreamConstraints {
  const video = {
    mandatory: {
      chromeMediaSource: "tab",
      chromeMediaSourceId: streamId,
      ...TAB_VIDEO_LIMITS,
    },
  } as MediaTrackConstraints;

  if (!audio) return { video, audio: false };

  const audioConstraints = {
    mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId },
  } as MediaTrackConstraints;
  return { video, audio: audioConstraints };
}

async function getTabStream(message: StartMessage): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(
      tabConstraints(message.streamId, message.tabAudio),
    );
  } catch (error) {
    if (!message.tabAudio) {
      throw new RecorderStartupError(
        "TAB_STREAM_ACQUISITION_FAILED",
        error instanceof Error ? error.message : String(error),
      );
    }
    // The tab may expose no audio at all. Most failures here are video
    // failures, so retrying cannot hurt; a consumed ID just fails again.
    missingInputs.push("tab audio");
    try {
      return await navigator.mediaDevices.getUserMedia(
        tabConstraints(message.streamId, false),
      );
    } catch {
      throw new RecorderStartupError(
        "TAB_STREAM_ACQUISITION_FAILED",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

async function optionalMedia(
  constraints: MediaStreamConstraints,
  name: "camera" | "microphone",
  missing: string[],
): Promise<MediaStream | null> {
  // Skip rather than wait: an ungrants prompt can never be answered from an
  // offscreen document, so getUserMedia() would hang the whole startup.
  if ((await queryPermission(name)) !== "granted") {
    missing.push(name);
    return null;
  }
  try {
    return await withTimeout(
      navigator.mediaDevices.getUserMedia(constraints),
      6_000,
      `The ${name} did not start in time.`,
    );
  } catch {
    missing.push(name);
    return null;
  }
}

function recordingMimeType(): string | undefined {
  return [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ].find((type) => MediaRecorder.isTypeSupported(type));
}

// ── Getting ready during the countdown ──────────────────────────────────────
//
// Start counts down on the page first. Everything that doesn't need the tab
// stream happens then (`offscreen-arm`): the camera and microphone (a webcam
// can take a second or more to wake), the camera preview, and, once per
// document, an encoder warm-up (the first MediaRecorder in a document is slow
// to start). At zero, `start()` adopts what is ready and only does what must
// wait: redeem the tab stream ID, which can't exist before the overlay is
// hidden (the capture invariant) and expires within seconds.
//
// Armed media is released on cancel (`offscreen-disarm`), when a start asks
// for different devices, or after ARM_TTL_MS, so a lost countdown never leaves
// the camera on.

const ARM_TTL_MS = 20_000;

interface PreparedMedia {
  cameraStream: MediaStream | null;
  microphoneStream: MediaStream | null;
  /** The camera, already playing (the chip's preview frames come from it). */
  cameraVideo: HTMLVideoElement | null;
}

interface Armed {
  camera: boolean;
  microphone: boolean;
  missing: string[];
  media: Promise<PreparedMedia>;
  timer: number;
}

let armed: Armed | null = null;
/** Taken by a start and not yet adopted: released by cleanup() if it fails. */
let adopting: Armed | null = null;
let encoderWarmed = false;

async function playCamera(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  // The preview is optional; never let its playback hold up startup.
  await withTimeout(video.play(), 3_000, "The camera video did not start in time.").catch(
    () => undefined,
  );
  return video;
}

function arm(options: { camera: boolean; microphone: boolean }): void {
  disarm();
  const missing: string[] = [];
  const media = (async (): Promise<PreparedMedia> => {
    // Independent of each other: one unavailable device can't delay the other.
    const [cameraStream, microphoneStream] = await Promise.all([
      options.camera
        ? optionalMedia({ video: { aspectRatio: 16 / 9 }, audio: false }, "camera", missing)
        : Promise.resolve(null),
      options.microphone
        ? optionalMedia({ audio: true, video: false }, "microphone", missing)
        : Promise.resolve(null),
    ]);
    const cameraVideo = cameraStream ? await playCamera(cameraStream) : null;
    return { cameraStream, microphoneStream, cameraVideo };
  })();
  armed = { ...options, missing, media, timer: window.setTimeout(disarm, ARM_TTL_MS) };
  if (!encoderWarmed) {
    encoderWarmed = true;
    void warmEncoder().catch(() => undefined);
  }
}

function release(prepared: Armed): void {
  window.clearTimeout(prepared.timer);
  void prepared.media.then(({ cameraStream, microphoneStream, cameraVideo }) => {
    if (cameraVideo) cameraVideo.srcObject = null;
    for (const stream of [cameraStream, microphoneStream])
      stream?.getTracks().forEach((track) => track.stop());
  });
}

function disarm(): void {
  const current = armed;
  armed = null;
  if (current) release(current);
}

/** The armed media for a start with these devices, arming now if there is none. */
function takeArmed(options: { camera: boolean; microphone: boolean }): Armed {
  if (!armed || armed.camera !== options.camera || armed.microphone !== options.microphone)
    arm(options);
  const prepared = armed!;
  armed = null;
  window.clearTimeout(prepared.timer);
  return prepared;
}

/**
 * Starts and stops a short throwaway recording (video and audio, like the
 * real one), so the encoder is up when the real recorder starts. Without it
 * the first recording in a document takes most of a second to start.
 */
async function warmEncoder(): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let frame = 0;
  const timer = window.setInterval(() => {
    ctx.fillStyle = frame++ % 2 ? "#141417" : "#1c1c20";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, 33);
  const audio = new AudioContext();
  const silence = audio.createGain();
  silence.gain.value = 0;
  const tone = audio.createOscillator();
  const destination = audio.createMediaStreamDestination();
  tone.connect(silence).connect(destination);
  tone.start();
  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);
  try {
    const mimeType = recordingMimeType();
    const warm = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        warm.onstart = () => resolve();
        warm.onerror = () => reject(new Error("The encoder warm-up failed."));
        warm.start(100);
      }),
      5_000,
      "The encoder warm-up did not start in time.",
    );
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    await new Promise<void>((resolve) => {
      warm.onstop = () => resolve();
      warm.stop();
    });
  } finally {
    window.clearInterval(timer);
    tone.stop();
    stream.getTracks().forEach((track) => track.stop());
    void audio.close();
  }
}

function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.videoWidth > 0 && video.videoHeight > 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(
        new RecorderStartupError(
          "RECORDER_STARTUP_FAILED",
          "The selected tab did not provide video metadata in time.",
        ),
      );
    }, 8_000);
    const done = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    const failed = () => {
      window.clearTimeout(timeout);
      reject(
        new RecorderStartupError(
          "RECORDER_STARTUP_FAILED",
          "The selected tab video could not be played.",
        ),
      );
    };
    video.addEventListener("loadedmetadata", done, { once: true });
    video.addEventListener("error", failed, { once: true });
  });
}

/** Resolves once the tab has produced a frame: proof the capture works. */
async function waitForFirstFrame(track: MediaStreamTrack): Promise<void> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  try {
    await withTimeout(video.play(), 6_000, "The tab video did not start in time.");
    await waitForVideoMetadata(video);
  } catch (error) {
    if (error instanceof RecorderStartupError) throw error;
    throw new RecorderStartupError(
      "RECORDER_STARTUP_FAILED",
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    video.srcObject = null;
  }
}

const PREVIEW_INTERVAL_MS = 66;

/**
 * Streams small camera frames to the page's chip, which draws the bubble.
 * Driven by the camera's own frames (MediaStreamTrackProcessor) rather than a
 * timer, which Chrome may throttle in this never-shown document. Falls back
 * to a timer where the processor is missing. Returns a stop function.
 */
function startCameraPreview(
  stream: MediaStream,
  playing: HTMLVideoElement | null,
): () => void {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 270;
  const ctx = canvas.getContext("2d");
  const track = stream.getVideoTracks()[0];
  if (!ctx || !track) return () => undefined;
  let lastAt = 0;

  const send = (source: CanvasImageSource, width: number, height: number) => {
    const now = performance.now();
    const sessionId = currentSessionId;
    if (now - lastAt < PREVIEW_INTERVAL_MS || !sessionId || !width || !height) return;
    lastAt = now;
    const boxRatio = canvas.width / canvas.height;
    const cropWidth = width / height > boxRatio ? height * boxRatio : width;
    const cropHeight = width / height > boxRatio ? height : width / boxRatio;
    ctx.drawImage(
      source,
      (width - cropWidth) / 2,
      (height - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    void chrome.runtime
      .sendMessage({
        kind: "recorder-camera-frame",
        sessionId,
        dataUrl: canvas.toDataURL("image/jpeg", 0.62),
        target: OFFSCREEN_TARGET,
      })
      .catch(() => undefined);
  };

  const Processor = (globalThis as { MediaStreamTrackProcessor?: TrackProcessorConstructor })
    .MediaStreamTrackProcessor;
  if (Processor) {
    // A clone, so stopping the preview never ends the camera itself.
    const previewTrack = track.clone();
    const reader = new Processor({ track: previewTrack }).readable.getReader();
    let stopped = false;
    void (async () => {
      while (!stopped) {
        const { value: frame, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || !frame) break;
        try {
          send(frame, frame.displayWidth, frame.displayHeight);
        } finally {
          frame.close();
        }
      }
    })();
    return () => {
      stopped = true;
      void reader.cancel().catch(() => undefined);
      previewTrack.stop();
    };
  }

  const video = playing ?? document.createElement("video");
  if (!playing) {
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
  }
  const timer = window.setInterval(
    () => send(video, video.videoWidth, video.videoHeight),
    PREVIEW_INTERVAL_MS,
  );
  return () => window.clearInterval(timer);
}

interface TrackProcessorConstructor {
  new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> };
}

async function start(message: StartMessage): Promise<void> {
  currentSessionId = message.sessionId;
  currentTabId = message.tabId;
  shareRequest = null;
  limitMs = typeof message.limitMs === "number" && message.limitMs > 0 ? message.limitMs : null;
  limitReached = false;
  if (recorder && recorder.state !== "inactive")
    throw new Error("A recording is already active.");
  chunks = [];
  missingInputs = [];
  discardRequested = false;

  // Camera and microphone: ready from the countdown, or starting now, in
  // parallel with the tab stream.
  const taking = takeArmed({ camera: message.camera, microphone: message.microphone });
  adopting = taking;

  emitProgress(message.sessionId, "acquiring-tab-stream");

  // Tab video is mandatory.
  try {
    tabStream = await withTimeout(
      getTabStream(message),
      8_000,
      "The tab stream did not start in time.",
    );
  } catch (error) {
    if (error instanceof RecorderStartupError) throw error;
    throw new RecorderStartupError(
      "TAB_STREAM_ACQUISITION_FAILED",
      error instanceof Error ? error.message : String(error),
    );
  }
  if (!tabStream.getVideoTracks().length)
    throw new RecorderStartupError(
      "NO_VIDEO_TRACK",
      "The selected source did not include a video track.",
    );
  // Camera and microphone are optional (see "Getting ready" above).
  // Held locally: a discard during startup runs cleanup(), which releases
  // `adopting` and clears it while this await is pending.
  const prepared = await taking.media;
  missingInputs.push(...taking.missing);
  if (adopting === taking) adopting = null;
  cameraStream = prepared.cameraStream;
  microphoneStream = prepared.microphoneStream;

  emitProgress(message.sessionId, "preparing-video");

  // The tab's own video track is recorded as it is. There used to be a canvas
  // here, redrawn from a 33 ms timer, but it no longer composes anything (the
  // camera bubble lives in the page's chip) and it cost a full-size copy of
  // every frame. Worse, the timer belongs to a document Chrome never shows,
  // so Chrome may throttle it (down to once a minute after a while), and the
  // video thinned out or stopped while the audio carried on. MediaRecorder
  // takes frames from the track directly, as the tab produces them.
  const videoTrack = tabStream.getVideoTracks()[0]!;
  await waitForFirstFrame(videoTrack);

  // The chip draws the camera bubble in the page (so it is recorded where the
  // presenter sees it); this only sends it small preview frames.
  if (cameraStream) stopCameraPreview = startCameraPreview(cameraStream, prepared.cameraVideo);

  const mixedTracks: MediaStreamTrack[] = [videoTrack];
  const tabAudioTrack = tabStream.getAudioTracks()[0];
  if (tabAudioTrack || microphoneStream?.getAudioTracks().length) {
    try {
      audioContext = new AudioContext();
    } catch (error) {
      throw new RecorderStartupError(
        "RECORDER_STARTUP_FAILED",
        error instanceof Error ? error.message : String(error),
      );
    }
    const destination = audioContext.createMediaStreamDestination();
    if (tabAudioTrack) {
      const source = audioContext.createMediaStreamSource(
        new MediaStream([tabAudioTrack]),
      );
      source.connect(destination);
      source.connect(audioContext.destination);
    }
    const micTrack = microphoneStream?.getAudioTracks()[0];
    if (micTrack)
      audioContext
        .createMediaStreamSource(new MediaStream([micTrack]))
        .connect(destination);
    mixedTracks.push(...destination.stream.getAudioTracks());
    try {
      await withTimeout(
        audioContext.resume(),
        3_000,
        "The audio mixer did not start in time.",
      );
    } catch (error) {
      throw new RecorderStartupError(
        "RECORDER_STARTUP_FAILED",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  outputStream = new MediaStream(mixedTracks);
  const mimeType = recordingMimeType();
  try {
    recorder = new MediaRecorder(
      outputStream,
      mimeType ? { mimeType } : undefined,
    );
  } catch (error) {
    throw new RecorderStartupError(
      "RECORDER_STARTUP_FAILED",
      error instanceof Error ? error.message : String(error),
    );
  }
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onstop = () => {
    void finalize(discardRequested);
  };
  activeStart = performance.now();
  accumulatedMs = 0;

  emitProgress(message.sessionId, "starting-recorder");

  // The recording runs from start(): MediaRecorder is "recording" as soon as
  // it returns, and the file covers everything from then on. Its start event
  // can come a second later (with audio, Chrome holds it until it can mux a
  // video frame, and a still tab sends few), so startup doesn't wait for it:
  // the chip and timer appear at zero, not a second after. A recorder that
  // never really starts is still caught: by onerror, or by the watchdog.
  const activeRecorder = recorder;
  if (!activeRecorder)
    throw new RecorderStartupError("RECORDER_STARTUP_FAILED", "MediaRecorder was unavailable.");
  const endedUnexpectedly = () => {
    const sessionId = currentSessionId;
    if (!sessionId) return;
    const status: RecordingStatus = {
      state: "error",
      error: "Recording ended unexpectedly — your video wasn't saved. Start a new recording when you're ready.",
      code: "RECORDING_STOPPED_UNEXPECTEDLY",
      sessionId,
    };
    emit(status);
    void chrome.runtime.sendMessage({
      kind: "recorder-final-status",
      status,
      target: OFFSCREEN_TARGET,
    });
    void cleanup();
  };
  try {
    activeRecorder.start(1000);
  } catch (error) {
    throw new RecorderStartupError(
      "RECORDER_STARTUP_FAILED",
      error instanceof Error ? error.message : String(error),
    );
  }
  if (activeRecorder.state !== "recording")
    throw new RecorderStartupError("RECORDER_STARTUP_FAILED", "MediaRecorder did not start.");
  activeRecorder.onerror = endedUnexpectedly;
  startWatchdog = window.setTimeout(endedUnexpectedly, 5_000);
  activeRecorder.onstart = () => window.clearTimeout(startWatchdog);
  armLimit();

  emit(currentStatus());
  statusTimer = window.setInterval(() => emit(currentStatus()), 1000);
}

async function cleanup(): Promise<void> {
  if (adopting) release(adopting);
  adopting = null;
  clearInterval(statusTimer);
  window.clearTimeout(startWatchdog);
  window.clearTimeout(limitTimer);
  stopCameraPreview?.();
  stopCameraPreview = null;
  const activeRecorder = recorder;
  if (activeRecorder && activeRecorder.state !== "inactive") {
    activeRecorder.onstop = null;
    activeRecorder.onerror = null;
    try {
      activeRecorder.stop();
    } catch {
      // The recorder may already be stopping because a source ended.
    }
  }
  for (const stream of [
    tabStream,
    cameraStream,
    microphoneStream,
    outputStream,
  ])
    stream?.getTracks().forEach((track) => track.stop());
  tabStream = cameraStream = microphoneStream = outputStream = null;
  if (audioContext) await audioContext.close().catch(() => undefined);
  audioContext = null;
  recorder = null;
}

async function finalize(discard: boolean): Promise<void> {
  const sessionId = currentSessionId;
  const mimeType = recorder?.mimeType || "video/webm";
  const recorded = new Blob(chunks, { type: mimeType });
  chunks = [];
  const durationMs = accumulatedMs;
  const wasValid = recorded.size > 0;
  await cleanup();
  if (!sessionId) return;
  if (discard || !wasValid) {
    const status = discard
      ? { state: "discarded" as const, sessionId }
      : {
          state: "error" as const,
          error: "Capann could see the tab but couldn't start the recording. Try again.",
          code: "RECORDER_STARTUP_FAILED" as RecordingErrorCode,
          sessionId,
        };
    emit(status);
    void chrome.runtime.sendMessage({
      kind: "recorder-final-status",
      status,
      target: OFFSCREEN_TARGET,
    });
    return;
  }

  // Finish the file before it goes anywhere: MediaRecorder leaves out the
  // duration and the seek index (see webm-fix.ts). The page shows "Saving
  // video…" meanwhile; the worker keeps this document open (`finishing`).
  const filename = `capann-recording-${new Date().toISOString().replace(/[:.]/g, "-")}.webm`;
  finishing = true;
  emit({
    state: "saving",
    filename,
    durationMs,
    sessionId,
    ...(limitReached ? { limitReached: true } : {}),
  });
  let blob = recorded;
  try {
    blob = (await fixWebm(recorded, { durationMs })).blob;
  } catch (error) {
    // Never lose a recording to the fix-up: save it as recorded.
    console.error(`[Capann] session=${sessionId} stage=finalizing fix-up failed`, error);
  } finally {
    finishing = false;
  }

  if (shareRequest) {
    const request = shareRequest;
    shareRequest = null;
    // Final status first, then the job: both happen in this task, so the
    // worker's busy check (triggered by the final status) already sees the job.
    const status: RecordingStatus = { state: "sharing", filename, sessionId };
    void chrome.runtime.sendMessage({
      kind: "recorder-final-status",
      status,
      target: OFFSCREEN_TARGET,
    });
    startShareJob({ sessionId, tabId: currentTabId, blob, filename, request });
  } else {
    const blobUrl = URL.createObjectURL(blob);
    void chrome.runtime.sendMessage({
      kind: "recorder-download-request",
      blobUrl,
      filename,
      mimeType,
      sessionId,
      target: OFFSCREEN_TARGET,
    });
  }
}

type RecorderResponse = {
  ok: boolean;
  errorCode?: RecordingErrorCode;
  camera?: PermissionState;
  microphone?: PermissionState;
  /** A share job still needs this document (see share.ts). */
  busy?: boolean;
};

function respond(
  sendResponse: (response: RecorderResponse) => void,
  ok: boolean,
  errorCode?: RecordingErrorCode,
): void {
  sendResponse({ ok, errorCode });
}

function handleRecorderCommand(
  message: BackgroundToRecorderMessage,
  sendResponse: (response: RecorderResponse) => void,
): void {
  if (message.target !== OFFSCREEN_TARGET) return;

  if (message.kind === "offscreen-ping") {
    sendResponse({ ok: true, busy: shareBusy() || finishing });
    return;
  }

  if (message.kind === "offscreen-share-copy") {
    chooseCopy(message.sessionId, message.save);
    respond(sendResponse, true);
    return;
  }

  if (message.kind === "offscreen-permission-state") {
    void Promise.all([
      queryPermission("camera"),
      queryPermission("microphone"),
    ]).then(([camera, microphone]) =>
      sendResponse({ ok: true, camera, microphone }),
    );
    return;
  }

  if (message.kind === "offscreen-arm") {
    // A new countdown while recording would be a bug upstream; ignore it.
    if (!recorder || recorder.state === "inactive")
      arm({ camera: message.camera, microphone: message.microphone });
    respond(sendResponse, true);
    return;
  }

  if (message.kind === "offscreen-disarm") {
    disarm();
    respond(sendResponse, true);
    return;
  }

  const { sessionId } = message;

  if (message.kind === "offscreen-start") {
    void start(message as StartMessage)
      .then(() => respond(sendResponse, true))
      .catch(async (error: unknown) => {
        await cleanup();
        currentSessionId = null;
        const code =
          error instanceof RecorderStartupError
            ? error.code
            : "RECORDER_STARTUP_FAILED";
        console.error(
          `[Capann] session=${sessionId} stage=starting-recorder code=${code}`,
          error,
        );
        respond(sendResponse, false, code);
      });
    return;
  }
  if (message.kind === "offscreen-pause") {
    if (recorder?.state === "recording") {
      accumulatedMs += performance.now() - activeStart;
      recorder.pause();
      window.clearTimeout(limitTimer);
      clearInterval(statusTimer);
      emit(currentStatus(true));
    }
    respond(sendResponse, true);
    return;
  }
  if (message.kind === "offscreen-resume") {
    if (recorder?.state === "paused") {
      activeStart = performance.now();
      recorder.resume();
      armLimit();
      statusTimer = window.setInterval(() => emit(currentStatus()), 1000);
      emit(currentStatus());
    }
    respond(sendResponse, true);
    return;
  }
  if (message.kind === "offscreen-stop") {
    // A recording the limit already stopped is saved locally, whatever comes after.
    if (message.sessionId === currentSessionId && !limitReached)
      shareRequest = message.share ?? null;
    if (recorder && recorder.state !== "inactive") {
      if (recorder.state === "recording")
        accumulatedMs += performance.now() - activeStart;
      recorder.stop();
    }
    respond(sendResponse, true);
    return;
  }
  if (message.kind === "offscreen-discard") {
    discardRequested = true;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else void finalize(true);
    respond(sendResponse, true);
    return;
  }

  // The target matched but no command did (for example a message whose `kind`
  // was overwritten in transit). Answer explicitly instead of holding the
  // worker's response channel open until its timeout fires.
  respond(sendResponse, false, "RECORDER_STARTUP_FAILED");
}

chrome.runtime.onMessage.addListener(
  (
    message: BackgroundToRecorderMessage,
    _sender,
    sendResponse: (response: RecorderResponse) => void,
  ) => {
    if (message.target === OFFSCREEN_TARGET) {
      handleRecorderCommand(message, sendResponse);
      return true; // async response
    }
    return false;
  },
);
