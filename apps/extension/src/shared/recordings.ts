/**
 * Recordings and screenshots saved to this computer in this browser session:
 * "On this computer" in the side panel's Saved tab. The service worker writes
 * them; the side panel reads them.
 *
 * A recording is "saving" from Stop (while the recorder finishes the file and
 * Chrome writes it to Downloads) until its download completes, or `waiting`
 * as well if Chrome holds the download for an answer in its bubble. Kept in
 * `chrome.storage.session`, so the list clears when Chrome closes and survives
 * the worker being stopped, which can happen while a long file is written.
 * Premium's "save a copy" downloads are listed too (`copy-<downloadId>`), and
 * so are saved screenshots and PNG exports (`shot-<downloadId>`, `kind:
 * "screenshot"`). Only recordings ever report a status to the page.
 */

export const RECORDINGS_KEY = "capann_recordings";
const MAX_RECORDINGS = 40;

export type LocalRecordingState = "saving" | "saved" | "failed";

export interface LocalRecording {
  /**
   * The recording's session id, `copy-<downloadId>` for a Premium copy, or
   * `shot-<downloadId>` for a screenshot.
   */
  id: string;
  /** Absent on recordings (entries written before screenshots were listed). */
  kind?: "recording" | "screenshot";
  /** The name Capann asked for; Chrome may add " (1)" (see the download). */
  filename: string;
  state: LocalRecordingState;
  createdAt: number;
  durationMs?: number;
  downloadId?: number;
  /** The tab that recorded it, told when the save finishes. */
  tabId?: number;
  /**
   * While "saving": the download stopped making progress, so Chrome is
   * probably waiting for an answer in its download bubble.
   */
  waiting?: boolean;
}

export function normalizeRecordings(value: unknown): LocalRecording[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is LocalRecording =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as LocalRecording).id === "string" &&
          typeof (item as LocalRecording).filename === "string",
      )
    : [];
}

async function read(): Promise<LocalRecording[]> {
  const stored = await chrome.storage.session.get(RECORDINGS_KEY);
  return normalizeRecordings(stored[RECORDINGS_KEY]);
}

// Reads and writes go through one queue, so a download that finishes fast
// can't read the list before the write that recorded its id.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

/** Adds the recording, or merges into it; newest first. */
export function updateRecording(
  id: string,
  patch: Partial<Omit<LocalRecording, "id">>,
): Promise<LocalRecording | null> {
  return enqueue(async () => {
    const list = await read();
    const index = list.findIndex((item) => item.id === id);
    if (index === -1 && (patch.filename === undefined || patch.state === undefined)) return null;
    const next: LocalRecording =
      index === -1
        ? ({ ...patch, createdAt: patch.createdAt ?? Date.now(), id } as LocalRecording)
        : { ...list[index]!, ...patch };
    if (index === -1) list.unshift(next);
    else list[index] = next;
    await chrome.storage.session.set({ [RECORDINGS_KEY]: list.slice(0, MAX_RECORDINGS) });
    return next;
  });
}

export function findRecording(
  match: (recording: LocalRecording) => boolean,
): Promise<LocalRecording | undefined> {
  return enqueue(async () => (await read()).find(match));
}
