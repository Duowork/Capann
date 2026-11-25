/**
 * countdown.tsx — the countdown before a recording starts.
 *
 * Start in the Record view counts down on screen first (3, 5, or 10 seconds,
 * from Settings), so the presenter can get ready. It dims the page and shows
 * the seconds left on the toolbar's glass, readable over any page. Cancel (or
 * Esc) stops it; OverlayApp owns the count and starts the capture at zero.
 *
 * It lives in #capann-host like the rest of the overlay, and it is gone before
 * the capture sequence begins (see OverlayApp's fusion note), so it is never
 * in the video.
 */

import { useEffect, useRef } from "react";

export function RecordingCountdown({
  seconds,
  onCancel,
}: {
  /** Seconds left; the number on screen. */
  seconds: number;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Focus Cancel, so Enter or Space cancels too and a screen reader announces
  // the dialog (its description says when recording starts).
  useEffect(() => {
    cancelRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="capann-countdown-title"
      aria-describedby="capann-countdown-hint"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483647,
        display: "grid",
        placeItems: "center",
        background: "rgba(10,10,12,0.45)",
        pointerEvents: "auto",
      }}
    >
      <style>{`
        .capann-countdown-number {
          animation: capannCountIn 280ms cubic-bezier(0.2,0.8,0.2,1) both;
        }
        @keyframes capannCountIn {
          from { opacity: 0; transform: scale(1.18); }
          to { opacity: 1; transform: none; }
        }
        .capann-countdown-cancel:hover { background: rgba(255,255,255,0.14) !important; }
        .capann-countdown-cancel:focus-visible {
          outline: 2px solid #A78BFA;
          outline-offset: 2px;
        }
        @media (prefers-reduced-motion: reduce) {
          .capann-countdown-number { animation: none; }
        }
      `}</style>
      <div
        style={{
          boxSizing: "border-box",
          minWidth: 220,
          padding: "22px 32px 20px",
          borderRadius: 28,
          background: "rgba(28,28,32,0.88)",
          border: "1px solid rgba(255,255,255,0.1)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          boxShadow: "0 18px 52px rgba(0,0,0,.28)",
          color: "#F5F5F7",
          font: "400 13px/1.45 Manrope, Inter, system-ui, sans-serif",
          textAlign: "center",
        }}
      >
        <p id="capann-countdown-title" style={{ margin: 0, color: "#8B8B93" }}>
          Recording starts in
        </p>
        <span
          key={seconds}
          className="capann-countdown-number"
          aria-hidden="true"
          style={{
            display: "block",
            margin: "6px 0 16px",
            font: "500 96px/1 Manrope, Inter, system-ui, sans-serif",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {seconds}
        </span>
        <p id="capann-countdown-hint" style={VISUALLY_HIDDEN}>
          {seconds} {seconds === 1 ? "second" : "seconds"}. Press Escape to cancel.
        </p>
        <button
          ref={cancelRef}
          type="button"
          className="capann-countdown-cancel"
          onClick={onCancel}
          aria-keyshortcuts="Escape"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            height: 32,
            padding: "0 8px 0 14px",
            border: 0,
            borderRadius: 999,
            background: "rgba(255,255,255,0.08)",
            color: "#F5F5F7",
            font: "500 13px/1 Manrope, Inter, system-ui, sans-serif",
            cursor: "pointer",
          }}
        >
          Cancel
          <kbd
            aria-hidden="true"
            style={{
              padding: "3px 6px",
              borderRadius: 6,
              background: "rgba(255,255,255,0.1)",
              color: "#8B8B93",
              font: "500 11px/1 Manrope, Inter, system-ui, sans-serif",
            }}
          >
            Esc
          </kbd>
        </button>
      </div>
    </div>
  );
}

const VISUALLY_HIDDEN: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
};
