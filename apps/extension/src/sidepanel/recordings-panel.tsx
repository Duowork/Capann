/**
 * recordings-panel.tsx — "On this computer" in the side panel's Saved tab
 * (every build).
 *
 * Recordings and screenshots saved to this computer in this browser session
 * (shared/recordings.ts, written by the worker): "Saving video…" while the
 * recorder finishes the file and Chrome writes it ("Waiting for Chrome" if
 * Chrome holds the download for an answer in its bubble), then the saved file with
 * Show in folder. It is where a recording can be found after Capann's panel
 * was closed mid-save. The files themselves are in Downloads; this list only
 * points at them (the size and "moved or deleted" come from chrome.downloads).
 */

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { FolderOpenIcon } from "@phosphor-icons/react";
import { normalizeRecordings, RECORDINGS_KEY } from "../shared/recordings";
import type { LocalRecording } from "../shared/recordings";

const MUTED: CSSProperties = { margin: 0, color: "var(--text-muted)", fontSize: 11 };

const BUTTON: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "6px 10px",
  borderRadius: 10,
  border: 0,
  background: "var(--surface-elevated)",
  color: "var(--text-primary)",
  fontSize: 12,
  fontWeight: 500,
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

/** This session's recordings, following the worker's updates. */
function useRecordings(): LocalRecording[] | null {
  const [recordings, setRecordings] = useState<LocalRecording[] | null>(null);
  useEffect(() => {
    let active = true;
    void chrome.storage.session.get(RECORDINGS_KEY).then((stored) => {
      if (active) setRecordings(normalizeRecordings(stored[RECORDINGS_KEY]));
    });
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && RECORDINGS_KEY in changes)
        setRecordings(normalizeRecordings(changes[RECORDINGS_KEY]!.newValue));
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);
  return recordings;
}

/** What Chrome knows about each download: the real name, size, and whether it still exists. */
function useDownloads(ids: number[]): Map<number, chrome.downloads.DownloadItem> {
  const [items, setItems] = useState(() => new Map<number, chrome.downloads.DownloadItem>());
  const key = ids.join(",");
  const refresh = useCallback(() => {
    const wanted = key ? key.split(",").map(Number) : [];
    void Promise.all(wanted.map((id) => chrome.downloads.search({ id }))).then((results) => {
      const next = new Map<number, chrome.downloads.DownloadItem>();
      for (const [item] of results) if (item) next.set(item.id, item);
      setItems(next);
    });
  }, [key]);
  useEffect(() => {
    refresh();
    // A file deleted in Finder shows up when the panel is looked at again.
    const onChanged = () => refresh();
    chrome.downloads.onChanged.addListener(onChanged);
    window.addEventListener("focus", onChanged);
    return () => {
      chrome.downloads.onChanged.removeListener(onChanged);
      window.removeEventListener("focus", onChanged);
    };
  }, [refresh]);
  return items;
}

export function RecordingsPanel() {
  const recordings = useRecordings();
  const downloads = useDownloads(
    (recordings ?? []).flatMap((item) => (item.downloadId === undefined ? [] : [item.downloadId])),
  );

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>On this computer</h2>
        <p style={{ ...MUTED, marginTop: 2 }}>
          Saved to your Downloads folder, yours to keep. This list clears when Chrome closes.
        </p>
      </div>
      {recordings === null ? null : recordings.length === 0 ? (
        <p style={{ ...MUTED, fontSize: 12 }}>Recordings and screenshots you save appear here.</p>
      ) : (
        <ul style={{ display: "grid", gap: 8, margin: 0, padding: 0 }}>
          {recordings.map((recording) => (
            <RecordingRow
              key={recording.id}
              recording={recording}
              download={
                recording.downloadId === undefined ? undefined : downloads.get(recording.downloadId)
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function RecordingRow({
  recording,
  download,
}: {
  recording: LocalRecording;
  download: chrome.downloads.DownloadItem | undefined;
}) {
  const saved = recording.state === "saved";
  const screenshot = recording.kind === "screenshot";
  const missing = saved && download !== undefined && !download.exists;
  // The file's real name (Chrome may add " (1)"), when it is still a .webm or .png.
  const name =
    download?.filename && /\.(webm|png)$/i.test(download.filename)
      ? basename(download.filename)
      : recording.filename;
  const details = [
    screenshot ? "Screenshot" : null,
    recording.durationMs !== undefined ? formatDuration(recording.durationMs) : null,
    saved && download?.fileSize ? formatBytes(download.fileSize) : null,
    recording.id.startsWith("copy-") ? "Copy of a shared link" : null,
  ].filter(Boolean);

  return (
    <li
      className="row"
      style={{
        listStyle: "none",
        minWidth: 0,
        padding: 12,
        borderRadius: 16,
        background: "var(--surface-base)",
        border: "1px solid var(--border-hairline)",
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <strong style={{ fontWeight: 500, fontSize: 13 }}>
          {dateFormat.format(new Date(recording.createdAt))}
        </strong>
        {details.length > 0 && (
          <span style={{ ...MUTED, marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>
            {details.join(" · ")}
          </span>
        )}
      </div>
      <p
        title={name}
        style={{ ...MUTED, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
      >
        {name}
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, minHeight: 28 }}>
        {recording.state === "saving" && recording.waiting ? (
          <p role="status" style={{ ...MUTED, fontSize: 12 }}>
            Waiting for Chrome. Check its downloads: it may be asking you to keep the file.
          </p>
        ) : recording.state === "saving" ? (
          <p role="status" style={{ ...MUTED, display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
            <span aria-hidden="true" className="spinner" />
            {screenshot ? "Saving screenshot…" : "Saving video…"}
          </p>
        ) : recording.state === "failed" ? (
          <p role="alert" style={{ ...MUTED, color: "var(--danger)", fontSize: 12 }}>
            {screenshot ? "Couldn't save this screenshot." : "Couldn't save this recording."}
          </p>
        ) : missing ? (
          <p style={{ ...MUTED, fontSize: 12 }}>Moved or deleted from Downloads.</p>
        ) : (
          <button
            type="button"
            onClick={() => recording.downloadId !== undefined && chrome.downloads.show(recording.downloadId)}
            style={BUTTON}
          >
            <FolderOpenIcon size={14} weight="fill" aria-hidden="true" />
            Show in folder
          </button>
        )}
      </div>
    </li>
  );
}
