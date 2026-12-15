// Regression test for the record-start -> offscreen-start command, and for
// the free recording limit (the worker sends it, the recorder enforces it).
//
// Run `npm run build` first, then: node scripts/record-wiring-test.mjs
//
// Loads the built bundles with a stubbed chrome runtime. The bug this guards
// against: startRecording received the whole { kind: "record-start", ... }
// envelope, and a spread of it overwrote the offscreen command's kind with
// "record-start", so the recorder ignored the command and the worker reported
// OFFSCREEN_SETUP_FAILED after a 5 second timeout.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const swPath = process.env.SW_PATH ?? path.join(root, "dist/background/service-worker.js");
const recorderPath = process.env.RECORDER_PATH ?? path.join(root, "dist/offscreen/recorder.js");

let swCode;
let recorderCode;
try {
  swCode = readFileSync(swPath, "utf8");
  recorderCode = readFileSync(recorderPath, "utf8");
} catch {
  console.error("Build output missing. Run `npm run build` first.");
  process.exit(1);
}
// Only the premium manifest lets the website connect; free is manifest.json.
const edition = JSON.parse(readFileSync(path.join(root, "dist/manifest.json"), "utf8"))
  .externally_connectable
  ? "premium"
  : "free";
console.log(`Testing the ${edition} build`);

// FREE_RECORDING_MINUTES in @capann/contract.
const FREE_LIMIT_MS = 3 * 60_000;

function assert(cond, message) {
  if (!cond) throw new Error(`FAIL: ${message}`);
  console.log(`  ok - ${message}`);
}

// Service worker: simulate a start and inspect the command on the wire.
async function testWorker() {
  console.log("\nWorker -> recorder command");
  let onMessage = null;
  let contextsOpen = false;
  let offscreenCommand = null;
  // What the offscreen document answers to offscreen-ping (a Premium share
  // job keeps it busy after the recording ended).
  let offscreenBusy = false;
  const localStore = {};
  const tabMessages = [];
  const started = Date.now();

  const chrome = {
    runtime: {
      onInstalled: { addListener() {} },
      onMessage: { addListener(fn) { onMessage = fn; } },
      onMessageExternal: { addListener() {} },
      getURL: (p) => `chrome-extension://test/${p}`,
      getManifest: () => ({ version: "test" }),
      lastError: undefined,
      getContexts: async () => (contextsOpen ? [{ contextType: "OFFSCREEN_DOCUMENT" }] : []),
      sendMessage(message, callback) {
        // Pings are lifecycle checks, not commands; keep the last command.
        if (message.kind === "offscreen-ping") {
          if (callback) setTimeout(() => callback({ ok: true, busy: offscreenBusy }), 0);
          return Promise.resolve();
        }
        offscreenCommand = message;
        // Every command in this harness answers ok so the worker's bounded
        // send helpers resolve immediately.
        if (callback) {
          setTimeout(() => callback({ ok: true }), 0);
        }
        return Promise.resolve();
      },
    },
    storage: {
      session: { setAccessLevel: async () => {} },
      local: {
        get: async (key) => (key in localStore ? { [key]: localStore[key] } : {}),
        set: async (items) => Object.assign(localStore, items),
        remove: async (key) => { delete localStore[key]; },
      },
    },
    action: {
      onClicked: { addListener() {} },
      setBadgeText: async () => {},
      setTitle: async () => {},
      setBadgeBackgroundColor: async () => {},
    },
    commands: { onCommand: { addListener() {} } },
    tabs: {
      query: async () => [],
      sendMessage: async (id, message) => {
        tabMessages.push({ id, message });
      },
      captureVisibleTab: async () => "",
      onRemoved: { addListener() {} },
      onUpdated: { addListener() {} },
    },
    windows: {
      create: async () => ({ id: 1 }),
      remove: async () => {},
      onRemoved: { addListener() {} },
    },
    offscreen: {
      Reason: { USER_MEDIA: "USER_MEDIA", BLOBS: "BLOBS", AUDIO_PLAYBACK: "AUDIO_PLAYBACK" },
      createDocument: async () => {
        contextsOpen = true;
        // The recorder signals readiness right after it loads.
        setTimeout(() => onMessage({ kind: "offscreen-ready", target: "offscreen" }, {}, () => {}), 0);
      },
      closeDocument: async () => { contextsOpen = false; },
    },
    tabCapture: {
      getMediaStreamId: (_opts, cb) => setTimeout(() => cb("fake-stream-id"), 0),
    },
    downloads: {
      download: async () => 1,
      search: async () => [],
      show: () => undefined,
      onChanged: { addListener: () => undefined },
    },
  };

  const sandbox = {
    chrome,
    console: { log() {}, error() {}, warn() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    Promise,
    Error,
    URL,
    Blob,
    fetch: async () => ({}),
    crypto: { randomUUID: () => "uuid" },
  };
  createContext(sandbox);
  runInContext(swCode, sandbox);

  assert(typeof onMessage === "function", "worker registered its message listener");

  const response = await new Promise((resolve) => {
    const keepOpen = onMessage(
      { kind: "record-start", camera: true, microphone: true, tabAudio: true },
      { tab: { id: 7 } },
      resolve,
    );
    assert(keepOpen === true, "record-start is handled asynchronously");
    setTimeout(() => resolve({ __timeout: true }), 4000);
  });

  const elapsed = Date.now() - started;
  assert(!response.__timeout, `start answered in ${elapsed}ms (the bug hung for 5s)`);
  assert(!!offscreenCommand, "worker sent an offscreen command");
  assert(
    offscreenCommand.kind === "offscreen-start",
    `command kind is "offscreen-start" (got "${offscreenCommand.kind}")`,
  );
  assert(offscreenCommand.target === "offscreen", 'command target is "offscreen"');
  assert(
    offscreenCommand.sessionId && offscreenCommand.streamId === "fake-stream-id",
    "command carries session and stream id",
  );
  assert(
    offscreenCommand.camera === true &&
      offscreenCommand.microphone === true &&
      offscreenCommand.tabAudio === true,
    "command carries all three device toggles",
  );
  assert(
    Object.keys(offscreenCommand).every((key) =>
      ["kind", "sessionId", "streamId", "tabId", "target", "camera", "microphone", "tabAudio", "limitMs"].includes(key),
    ),
    "no stray envelope fields",
  );
  assert(
    offscreenCommand.limitMs === FREE_LIMIT_MS,
    `without Premium the start carries the free limit (got ${offscreenCommand.limitMs})`,
  );
  assert(response.ok === true, "content script got ok:true");

  // Move the worker into a live recording state without a real recorder.
  onMessage(
    {
      kind: "record-status",
      status: {
        state: "recording",
        startedAt: Date.now(),
        camera: true,
        microphone: true,
        tabAudio: true,
        unavailable: [],
        sessionId: offscreenCommand.sessionId,
      },
    },
    {},
    () => {},
  );

  const sendContent = (message) =>
    onMessage(message, { tab: { id: 7 } }, () => {});

  sendContent({ kind: "record-pause" });
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-pause",
    "chip pause becomes offscreen-pause",
  );

  sendContent({ kind: "record-resume" });
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-resume",
    "chip resume becomes offscreen-resume",
  );

  tabMessages.length = 0;
  const frame = "data:image/jpeg;base64,AAAA";
  onMessage(
    {
      kind: "recorder-camera-frame",
      sessionId: offscreenCommand.sessionId,
      dataUrl: frame,
      target: "offscreen",
    },
    {},
    () => {},
  );
  await new Promise((r) => setTimeout(r, 20));
  const relayed = tabMessages.find(
    (entry) => entry.message.kind === "camera-preview-frame",
  );
  assert(
    relayed?.id === 7 && relayed.message.dataUrl === frame,
    "camera frame is relayed to the recording tab",
  );

  sendContent({ kind: "record-discard" });
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-discard",
    "chip discard becomes offscreen-discard",
  );

  sendContent({ kind: "record-stop" });
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-discard",
    "stop after discard is ignored (one terminal command per recording)",
  );

  // A stop clicked while the recorder is still starting must survive the
  // post-start check, then be delivered on the first live status. This closes
  // the race where the click lands between those two points.
  const firstSession = offscreenCommand.sessionId;
  onMessage(
    {
      kind: "record-status",
      status: { state: "discarded", sessionId: firstSession },
    },
    {},
    () => {},
  );
  await new Promise((r) => setTimeout(r, 60));

  const secondStart = await new Promise((resolve) => {
    onMessage(
      { kind: "record-start", camera: true, microphone: false, tabAudio: false },
      { tab: { id: 7 } },
      resolve,
    );
    setTimeout(() => resolve({ ok: false, error: "timeout" }), 4000);
  });
  assert(secondStart.ok === true, "second recording starts after a terminal status");
  const secondSession = offscreenCommand.sessionId;
  assert(
    secondSession && secondSession !== firstSession,
    "second recording gets a fresh session id",
  );

  sendContent({ kind: "record-stop" });
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-start",
    "startup stop is held instead of sent to a recorder that is not live",
  );

  onMessage(
    {
      kind: "record-status",
      status: {
        state: "recording",
        startedAt: Date.now(),
        camera: true,
        microphone: false,
        tabAudio: false,
        unavailable: [],
        sessionId: secondSession,
      },
    },
    {},
    () => {},
  );
  await new Promise((r) => setTimeout(r, 20));
  assert(
    offscreenCommand.kind === "offscreen-stop",
    "held startup stop is delivered on the first live status",
  );
  assert(
    offscreenCommand.share === undefined,
    "stop without a paid session carries no share request (local download)",
  );

  onMessage(
    {
      kind: "record-status",
      status: { state: "saved", filename: "test.webm", sessionId: secondSession },
    },
    {},
    () => {},
  );
  await new Promise((r) => setTimeout(r, 60));

  // Premium: a paid session turns the stop into a share, and the recorder
  // document must outlive the recording while its share job is busy.
  localStore.capann_session = {
    token: "session-token",
    email: "a@example.com",
    paid: true,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    checkedAt: Date.now(),
  };
  const third = await new Promise((resolve) => {
    onMessage(
      { kind: "record-start", camera: false, microphone: false, tabAudio: false },
      { tab: { id: 7 } },
      resolve,
    );
    setTimeout(() => resolve({ ok: false, error: "timeout" }), 4000);
  });
  assert(third.ok === true, "third recording starts");
  const thirdSession = offscreenCommand.sessionId;
  if (edition === "premium") {
    assert(
      offscreenCommand.kind === "offscreen-start" && offscreenCommand.limitMs === undefined,
      "premium: a paid session's start has no time limit",
    );
  } else {
    assert(
      offscreenCommand.limitMs === FREE_LIMIT_MS,
      "free: even a stored paid session keeps the free limit",
    );
  }
  onMessage(
    {
      kind: "record-status",
      status: {
        state: "recording",
        startedAt: Date.now(),
        camera: false,
        microphone: false,
        tabAudio: false,
        unavailable: [],
        sessionId: thirdSession,
      },
    },
    {},
    () => {},
  );
  sendContent({ kind: "record-stop" });
  await new Promise((r) => setTimeout(r, 40));
  assert(offscreenCommand.kind === "offscreen-stop", "paid stop is sent");
  if (edition === "premium") {
    assert(
      offscreenCommand.share?.token === "session-token" &&
        offscreenCommand.share.copyPreference === "ask",
      "premium: paid stop carries the share request (token + copy choice)",
    );
  } else {
    assert(
      offscreenCommand.share === undefined,
      "free: even a stored paid session never shares",
    );
  }

  offscreenBusy = edition === "premium";
  onMessage(
    {
      kind: "recorder-final-status",
      status:
        edition === "premium"
          ? { state: "sharing", filename: "test.webm", sessionId: thirdSession }
          : { state: "saved", filename: "test.webm", sessionId: thirdSession },
    },
    {},
    () => {},
  );
  await new Promise((r) => setTimeout(r, 60));
  if (edition === "premium") {
    assert(contextsOpen, "premium: busy recorder document stays open after 'sharing'");
    offscreenBusy = false;
    onMessage({ kind: "recorder-share-finished", sessionId: thirdSession, target: "offscreen" }, {}, () => {});
    await new Promise((r) => setTimeout(r, 60));
  }
  assert(!contextsOpen, "recorder document closes once idle");
}

// A recording's download that Chrome holds (waiting for an answer in its
// download bubble) must not keep the Record view on "Saving video…" forever,
// and the late result must never reach a newer recording. The worker's timers
// run 20x faster here, so its 10 second stall takes half a second.
async function testStalledSave() {
  console.log("\nStalled recording download");
  let onMessage = null;
  let onChanged = null;
  let contextsOpen = false;
  let offscreenCommand = null;
  const sessionStore = {};
  const tabMessages = [];
  const items = new Map();
  let nextDownloadId = 41;
  let completeOnStart = false;
  const fast = (fn, ms = 0, ...args) => setTimeout(fn, ms / 20, ...args);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const chrome = {
    runtime: {
      onInstalled: { addListener() {} },
      onMessage: { addListener(fn) { onMessage = fn; } },
      onMessageExternal: { addListener() {} },
      getURL: (p) => `chrome-extension://test/${p}`,
      getManifest: () => ({ version: "test" }),
      lastError: undefined,
      getContexts: async () => (contextsOpen ? [{ contextType: "OFFSCREEN_DOCUMENT" }] : []),
      sendMessage(message, callback) {
        if (message.kind !== "offscreen-ping") offscreenCommand = message;
        if (callback) setTimeout(() => callback({ ok: true, busy: false }), 0);
        return Promise.resolve();
      },
    },
    storage: {
      session: {
        setAccessLevel: async () => {},
        get: async (key) => (key in sessionStore ? { [key]: structuredClone(sessionStore[key]) } : {}),
        set: async (values) => Object.assign(sessionStore, structuredClone(values)),
      },
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
    },
    action: {
      onClicked: { addListener() {} },
      setBadgeText: async () => {},
      setTitle: async () => {},
      setBadgeBackgroundColor: async () => {},
    },
    commands: { onCommand: { addListener() {} } },
    tabs: {
      query: async () => [],
      sendMessage: async (id, message) => { tabMessages.push({ id, message }); },
      captureVisibleTab: async () => "",
      onRemoved: { addListener() {} },
      onUpdated: { addListener() {} },
    },
    windows: { create: async () => ({ id: 1 }), remove: async () => {}, onRemoved: { addListener() {} } },
    offscreen: {
      Reason: { USER_MEDIA: "USER_MEDIA", BLOBS: "BLOBS", AUDIO_PLAYBACK: "AUDIO_PLAYBACK" },
      createDocument: async () => {
        contextsOpen = true;
        setTimeout(() => onMessage({ kind: "offscreen-ready", target: "offscreen" }, {}, () => {}), 0);
      },
      closeDocument: async () => { contextsOpen = false; },
    },
    tabCapture: { getMediaStreamId: (_opts, cb) => setTimeout(() => cb("fake-stream-id"), 0) },
    downloads: {
      // Every byte arrives at once; Chrome then holds the download unless
      // `completeOnStart` (a normal save).
      download: async ({ url, filename }) => {
        const id = nextDownloadId++;
        items.set(id, {
          id, url, filename, danger: "safe", bytesReceived: 1000, totalBytes: 1000,
          state: completeOnStart ? "complete" : "in_progress",
        });
        return id;
      },
      search: async (query) =>
        [...items.values()]
          .filter((item) => (query.id === undefined || item.id === query.id) &&
            (query.state === undefined || item.state === query.state))
          .map((item) => ({ ...item })),
      show: () => undefined,
      onChanged: { addListener(fn) { onChanged = fn; } },
    },
  };
  const sandbox = {
    chrome,
    console: { log() {}, error() {}, warn() {} },
    setTimeout: fast,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    Promise,
    Error,
    URL,
    Blob,
    fetch: async () => ({}),
    crypto: { randomUUID: () => "uuid" },
  };
  createContext(sandbox);
  runInContext(swCode, sandbox);

  const recordings = () => sessionStore.capann_recordings ?? [];
  const statusesFor = (sessionId) =>
    tabMessages
      .filter(({ message }) => message.kind === "recording-status" && message.status.sessionId === sessionId)
      .map(({ message }) => message.status);

  // Start, go live, stop, and hand the worker a file to download.
  async function recordAndSave(filename) {
    const started = await new Promise((resolve) => {
      onMessage({ kind: "record-start", camera: false, microphone: false, tabAudio: false }, { tab: { id: 7 } }, resolve);
      setTimeout(() => resolve({ ok: false }), 4000);
    });
    assert(started.ok === true, `${filename}: recording starts`);
    const sessionId = offscreenCommand.sessionId;
    const live = { state: "recording", startedAt: Date.now(), camera: false, microphone: false, tabAudio: false, unavailable: [], sessionId };
    onMessage({ kind: "record-status", status: live }, {}, () => {});
    onMessage({ kind: "record-stop" }, { tab: { id: 7 } }, () => {});
    await wait(20);
    onMessage({ kind: "record-status", status: { state: "saving", filename, durationMs: 15_000, sessionId } }, {}, () => {});
    await wait(20);
    onMessage(
      { kind: "recorder-download-request", blobUrl: `blob:chrome-extension://test/${filename}`, filename, mimeType: "video/webm", sessionId, target: "offscreen" },
      {},
      () => {},
    );
    return sessionId;
  }
  const downloadOf = (filename) => [...items.values()].find((item) => item.filename === filename).id;
  const finish = async (downloadId) => {
    items.get(downloadId).state = "complete";
    onChanged({ id: downloadId, state: { current: "complete" } });
    await wait(100);
  };

  // A normal save: saved, and the watchdog never reports a stall.
  completeOnStart = true;
  const quick = await recordAndSave("quick.webm");
  await wait(1000);
  assert(statusesFor(quick).some((s) => s.state === "saved"), "a download that completes reports saved");
  assert(!statusesFor(quick).some((s) => s.code === "FILE_SAVE_STALLED"), "a completed download never reports a stall");
  completeOnStart = false;

  // Held by Chrome while the page is idle.
  const held = await recordAndSave("held.webm");
  await wait(1000);
  const stalled = statusesFor(held).at(-1);
  assert(stalled?.state === "error" && stalled.code === "FILE_SAVE_STALLED", "a held download stops the page waiting (FILE_SAVE_STALLED)");
  const heldEntry = recordings().find((r) => r.id === held);
  assert(heldEntry?.state === "saving" && heldEntry.waiting === true, "Recordings tab: still saving, waiting for Chrome");
  assert(contextsOpen, "the recorder document stays open while the download reads its file");

  onMessage({ kind: "permission-granted", tabId: 7, camera: true, microphone: false }, {}, () => {});
  await wait(100);
  assert(contextsOpen, "a permission grant doesn't close the document under a pending download");
  assert(
    tabMessages.some(({ message }) => message.kind === "recording-permission"),
    "the page still hears about the grant",
  );

  await finish(downloadOf("held.webm"));
  assert(statusesFor(held).at(-1)?.state === "saved", "finishing late reports saved to the idle page");
  assert(recordings().find((r) => r.id === held)?.state === "saved", "Recordings tab: saved");
  assert(!contextsOpen, "the recorder document closes once the download is done");

  // Held by Chrome, then a newer recording starts before it finishes.
  const old = await recordAndSave("old.webm");
  const oldDownload = downloadOf("old.webm");
  await wait(1000);
  assert(statusesFor(old).at(-1)?.code === "FILE_SAVE_STALLED", "second held download stalls");
  const started = await new Promise((resolve) => {
    onMessage({ kind: "record-start", camera: false, microphone: false, tabAudio: false }, { tab: { id: 7 } }, resolve);
    setTimeout(() => resolve({ ok: false }), 4000);
  });
  assert(started.ok === true, "a new recording starts while the old download is held");
  const current = offscreenCommand.sessionId;
  onMessage(
    { kind: "record-status", status: { state: "recording", startedAt: Date.now(), camera: false, microphone: false, tabAudio: false, unavailable: [], sessionId: current } },
    {},
    () => {},
  );
  await wait(20);
  const before = tabMessages.length;
  await finish(oldDownload);
  assert(
    !tabMessages.slice(before).some(({ message }) => message.kind === "recording-status"),
    "the old download's result never reaches the page mid-recording",
  );
  assert(recordings().find((r) => r.id === old)?.state === "saved", "Recordings tab: the old recording is saved");
  assert(contextsOpen, "the recorder document stays open for the live recording");
  onMessage({ kind: "record-status", status: { state: "discarded", sessionId: current } }, {}, () => {});
  await wait(100);
}

// Recorder: an unrecognized command must be answered, not left hanging.
async function testRecorder() {
  console.log("\nRecorder command handling");
  let onMessage = null;

  const chrome = {
    runtime: {
      onMessage: { addListener(fn) { onMessage = fn; } },
      sendMessage: async () => {},
      lastError: undefined,
    },
  };

  const sandbox = {
    chrome,
    window: { setTimeout, clearTimeout, setInterval, clearInterval },
    navigator: { permissions: { query: async () => ({ state: "granted" }) } },
    performance,
    console: { log() {}, error() {}, warn() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    Promise,
    Error,
    MediaRecorder: class {},
  };
  createContext(sandbox);
  runInContext(recorderCode, sandbox);

  assert(typeof onMessage === "function", "recorder registered its message listener");

  // The exact malformed message the old spread produced.
  const malformed = await new Promise((resolve) => {
    const handled = onMessage({ kind: "record-start", target: "offscreen" }, {}, resolve);
    assert(handled === true, "target-matched message returns true");
    setTimeout(() => resolve({ __timeout: true }), 1000);
  });
  assert(!malformed.__timeout, "unknown command answered immediately");
  assert(malformed.ok === false, "unknown command answers ok:false");
  assert(
    malformed.errorCode === "RECORDER_STARTUP_FAILED",
    "unknown command returns a real error code",
  );

  const ping = await new Promise((resolve) => {
    onMessage({ kind: "offscreen-ping", target: "offscreen" }, {}, resolve);
    setTimeout(() => resolve({ __timeout: true }), 1000);
  });
  assert(!ping.__timeout && ping.ok === true, "offscreen-ping still answers ok:true");
  assert(ping.busy === false, "offscreen-ping reports no share job (busy:false)");

  let responded = false;
  const foreign = onMessage({ kind: "record-start", target: "content" }, {}, () => { responded = true; });
  await new Promise((r) => setTimeout(r, 50));
  assert(foreign === false && !responded, "non-offscreen target is ignored");
}

// Recorder: a free recording stops and saves itself at its limit, counting
// recorded time only; without a limit it runs until stopped. Fake media: a
// MediaRecorder that only changes state, and a tab stream with one track.
async function testRecorderLimit() {
  console.log("\nRecorder time limit");
  let onMessage = null;
  const sent = [];

  class FakeStream {
    constructor(tracks = []) { this.tracks = tracks; }
    getTracks() { return this.tracks; }
    getVideoTracks() { return this.tracks.filter((track) => track.kind === "video"); }
    getAudioTracks() { return this.tracks.filter((track) => track.kind === "audio"); }
  }
  class FakeRecorder {
    static isTypeSupported() { return true; }
    constructor() { this.state = "inactive"; this.mimeType = "video/webm"; }
    start() { this.state = "recording"; setTimeout(() => this.onstart?.(), 0); }
    pause() { this.state = "paused"; }
    resume() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      setTimeout(() => {
        this.ondataavailable?.({ data: new Blob(["frames"]) });
        this.onstop?.();
      }, 0);
    }
  }
  const element = (tag) =>
    tag === "video"
      ? { play: async () => {}, videoWidth: 640, videoHeight: 360, addEventListener() {}, removeEventListener() {} }
      : { getContext: () => null };

  const sandbox = {
    chrome: {
      runtime: {
        onMessage: { addListener(fn) { onMessage = fn; } },
        sendMessage: async (message) => { sent.push(message); },
        lastError: undefined,
      },
    },
    window: { setTimeout, clearTimeout, setInterval, clearInterval },
    document: { createElement: element },
    navigator: {
      permissions: { query: async () => ({ state: "granted" }) },
      mediaDevices: { getUserMedia: async () => new FakeStream([{ kind: "video", stop() {} }]) },
    },
    MediaStream: FakeStream,
    MediaRecorder: FakeRecorder,
    Blob,
    URL,
    performance,
    console: { log() {}, error() {}, warn() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  createContext(sandbox);
  runInContext(recorderCode, sandbox);

  const command = (message) =>
    new Promise((resolve) => onMessage({ target: "offscreen", ...message }, {}, resolve));
  const start = (sessionId, limitMs) =>
    command({
      kind: "offscreen-start",
      sessionId,
      streamId: "fake-stream-id",
      tabId: 7,
      camera: false,
      microphone: false,
      tabAudio: false,
      ...(limitMs === undefined ? {} : { limitMs }),
    });
  const statuses = (sessionId) =>
    sent.filter((m) => m.kind === "record-status" && m.status.sessionId === sessionId).map((m) => m.status);
  const saving = (sessionId) => statuses(sessionId).find((status) => status.state === "saving");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1. Stops itself at the limit, saves the file, and says why.
  assert((await start("limit-a", 300)).ok === true, "a limited recording starts");
  const live = statuses("limit-a").find((status) => status.state === "recording");
  assert(live?.limitMs === 300, "its recording status carries the limit for the chip");
  await wait(150);
  assert(!saving("limit-a"), "still recording before the limit");
  await wait(450);
  const stopped = saving("limit-a");
  assert(stopped?.limitReached === true, "it stopped at the limit and the saving status says so");
  assert(
    stopped && stopped.durationMs >= 280 && stopped.durationMs < 450,
    `the file runs to the limit (${Math.round(stopped?.durationMs ?? -1)}ms of 300)`,
  );
  await wait(50);
  assert(
    sent.some((m) => m.kind === "recorder-download-request" && m.sessionId === "limit-a"),
    "the file is saved locally (download request)",
  );

  // 2. Paused time doesn't count toward the limit.
  assert((await start("limit-b", 300)).ok === true, "a second limited recording starts");
  await wait(100);
  await command({ kind: "offscreen-pause", sessionId: "limit-b" });
  await wait(400);
  assert(!saving("limit-b"), "no stop while paused, past the limit in wall-clock time");
  const pausedStatus = statuses("limit-b").find((status) => status.state === "paused");
  assert(pausedStatus?.limitMs === 300, "the paused status carries the limit too");
  await command({ kind: "offscreen-resume", sessionId: "limit-b" });
  await wait(100);
  assert(!saving("limit-b"), "after resuming, it doesn't stop early");
  await wait(300);
  const resumed = saving("limit-b");
  assert(resumed?.limitReached === true, "it stops once the recorded time reaches the limit");
  assert(
    resumed && resumed.durationMs >= 280 && resumed.durationMs < 450,
    `recorded time, not wall-clock time (${Math.round(resumed?.durationMs ?? -1)}ms of 300)`,
  );
  await wait(50);

  // 3. Without a limit (Premium) it runs until it is stopped.
  assert((await start("premium-c")).ok === true, "an unlimited recording starts");
  const unlimited = statuses("premium-c").find((status) => status.state === "recording");
  assert(unlimited && !("limitMs" in unlimited), "its status has no limit");
  await wait(500);
  assert(!saving("premium-c"), "no stop without a limit");
  await command({ kind: "offscreen-stop", sessionId: "premium-c" });
  await wait(50);
  const manual = saving("premium-c");
  assert(manual && manual.limitReached === undefined, "a stop command's save isn't marked as the limit");
}

await testWorker();
await testStalledSave();
await testRecorder();
await testRecorderLimit();
console.log("\nRECORD WIRING TEST PASSED");
