/**
 * cancel-dialog.tsx — "Are you sure you want to cancel?" (Premium).
 *
 * Cancel Premium, in the side panel's Settings, asks the page beside it
 * (`premium-cancel-confirm`), and this shows the question over that page in a
 * host of its own (`#capann-dialog-host`), made when asked and removed when
 * closed. "Yes, I'm sure" asks the worker to cancel (`premium-cancel`): a
 * subscription stops at the end of its month, days at once. "No, keep it", Esc,
 * or a click outside closes it. The side panel hears `cancel-dialog-closed`.
 *
 * It must never be in a recording. It isn't shown while this tab is being
 * recorded (the answer is `shown: false`, and the side panel asks in the same
 * dialog of its own), and it closes before a recording of this tab starts
 * (`recording-prepare-hide`, sent before the stream ID is minted).
 */

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import type { Plan } from "@capann/contract";
import type {
  BackgroundToContentMessage,
  CancelDialogResponse,
  ContentToBackgroundMessage,
  PremiumActionResult,
  RecordingStatus,
} from "../shared/types";

const FONT = "Manrope, Inter, system-ui, sans-serif";
const CANCEL_FAILED = "Capann couldn't cancel. Try again.";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
export const formatPlanDate = (iso: string) => dateFormat.format(new Date(iso));

const BUTTON: CSSProperties = {
  boxSizing: "border-box",
  height: 36,
  padding: "0 16px",
  borderRadius: 999,
  font: `500 13px/1 ${FONT}`,
  cursor: "pointer",
};

/**
 * The question, as a native modal <dialog>: focus stays inside, the rest is
 * inert, and Esc closes it. Shown over the page by `registerCancelDialog`, and
 * over the whole side panel when the page can't show it.
 */
export function CancelPremiumDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    // The safe answer. (React's autoFocus sets no attribute, so showModal
    // would pick the first button, "Yes, I'm sure".)
    keepRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const keep = () => {
    if (!busy) dialogRef.current?.close();
  };

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = (await chrome.runtime
      .sendMessage({ kind: "premium-cancel" } satisfies ContentToBackgroundMessage)
      .catch(() => null)) as PremiumActionResult | null;
    if (result?.ok) {
      dialogRef.current?.close();
      return;
    }
    setBusy(false);
    setError(result && !result.ok ? result.error : CANCEL_FAILED);
  };

  const what =
    plan.kind === "monthly"
      ? `Premium stays until ${formatPlanDate(plan.endsAt)}, and you won't be charged again.`
      : "Premium ends now. Days left aren't refunded.";

  return (
    <dialog
      ref={dialogRef}
      className="capann-cancel"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="capann-cancel-title"
      aria-describedby="capann-cancel-what"
      onClose={onClose}
      onCancel={(event) => {
        // Esc: the same as "No, keep it", except while cancelling.
        if (busy) event.preventDefault();
      }}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) keep();
      }}
      style={{
        boxSizing: "border-box",
        width: "min(380px, calc(100vw - 32px))",
        margin: "auto",
        padding: "22px 22px 20px",
        border: 0,
        borderRadius: 24,
        background: "#1C1C20",
        color: "#F5F5F7",
        font: `400 13px/1.45 ${FONT}`,
      }}
    >
      <style>{`
        .capann-cancel::backdrop { background: rgba(10,10,12,0.55); }
        .capann-cancel button:focus-visible { outline: 2px solid #A78BFA; outline-offset: 2px; }
        .capann-cancel-yes:hover { background: rgba(255,255,255,0.06) !important; }
        .capann-cancel-no:hover { background: #B9A2FB !important; }
      `}</style>
      <h2 id="capann-cancel-title" style={{ margin: 0, font: `500 16px/1.35 ${FONT}` }}>
        Are you sure you want to cancel?
      </h2>
      <p id="capann-cancel-what" style={{ margin: "6px 0 0", color: "#8B8B93" }}>
        {what}
      </p>
      <p role="alert" style={{ margin: error ? "10px 0 0" : 0, color: "#FCA5A5", fontSize: 12 }}>
        {error}
      </p>
      <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 18 }}>
        <button
          type="button"
          className="capann-cancel-yes"
          aria-disabled={busy || undefined}
          onClick={() => void confirm()}
          style={{
            ...BUTTON,
            border: "1px solid rgba(255,255,255,0.15)",
            background: "transparent",
            color: "#F5F5F7",
            cursor: busy ? "wait" : "pointer",
          }}
        >
          {busy ? "Cancelling…" : "Yes, I'm sure"}
        </button>
        <button
          type="button"
          ref={keepRef}
          className="capann-cancel-no"
          aria-disabled={busy || undefined}
          onClick={keep}
          style={{
            ...BUTTON,
            border: 0,
            background: "#A78BFA",
            color: "#17131F",
            opacity: busy ? 0.65 : 1,
            cursor: busy ? "wait" : "pointer",
          }}
        >
          No, keep it
        </button>
      </div>
    </dialog>
  );
}

/** Whether this tab is being recorded (or a recording of it is starting). */
async function recordingHere(): Promise<boolean> {
  try {
    const status = (await chrome.runtime.sendMessage({
      kind: "get-recording-status",
    } satisfies ContentToBackgroundMessage)) as RecordingStatus;
    return status.state === "starting" || status.state === "recording" || status.state === "paused";
  } catch {
    // The worker can't say: don't risk the video.
    return true;
  }
}

let openDialog: { close: () => void } | null = null;

function show(plan: Plan): void {
  if (openDialog) return;
  const host = document.createElement("div");
  host.id = "capann-dialog-host";
  host.style.all = "initial";
  document.documentElement.append(host);
  const container = document.createElement("div");
  host.attachShadow({ mode: "open" }).append(container);
  const root = createRoot(container);

  const close = () => {
    if (openDialog !== current) return;
    openDialog = null;
    // Off the screen at once (a recording may be about to start); unmounted
    // once React has finished handling the event that closed it.
    host.style.display = "none";
    setTimeout(() => {
      root.unmount();
      host.remove();
    }, 0);
    void chrome.runtime
      .sendMessage({ kind: "cancel-dialog-closed" } satisfies ContentToBackgroundMessage)
      .catch(() => undefined);
  };
  const current = { close };
  openDialog = current;
  root.render(<CancelPremiumDialog plan={plan} onClose={close} />);
}

/** Premium build only: answers the side panel's Cancel Premium on this page. */
export function registerCancelDialog(): void {
  chrome.runtime.onMessage.addListener(
    (message: BackgroundToContentMessage, _sender, sendResponse: (reply: CancelDialogResponse) => void) => {
      if (message?.kind === "recording-prepare-hide") {
        // A recording of this tab is about to start. OverlayApp answers this one.
        openDialog?.close();
        return false;
      }
      if (message?.kind !== "premium-cancel-confirm") return false;
      void recordingHere().then((recording) => {
        if (!recording) show(message.plan);
        sendResponse({ shown: !recording });
      });
      return true;
    },
  );
}
