/**
 * settings-panel.tsx — the side panel's Settings tab (every build).
 *
 * Recording: how long Capann counts down before a recording starts (3, 5, or
 * 10 seconds), saved in `chrome.storage.local` (shared/settings.ts); the page
 * follows it live. Links (premium build, with Premium): whether a recording
 * that becomes a link is also saved to Downloads ("Keep a copy"), the same
 * preference the "Save a copy?" dialog's "Don't ask again" sets. Premium
 * (premium build, with Premium): what is paid for, and Cancel Premium, which
 * asks "Are you sure you want to cancel?" over the page (content/cancel-dialog.tsx),
 * or over this panel when the page can't. Annotation settings will join them
 * under their own heading.
 *
 * Settings are choices made once. What the panel's controls were last set to
 * (tool, color, which inputs to record) is remembered by the page itself
 * (content/remembered.ts) and has no place here.
 */

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import type { Plan } from "@capann/contract";
import { CancelPremiumDialog, formatPlanDate } from "../content/cancel-dialog";
import { usePremiumAccount } from "../content/premium-panel";
import { PREMIUM_ENABLED, premiumActive } from "../shared/features";
import {
  COUNTDOWN_CHOICES,
  saveSettings,
  useCapannSettings,
} from "../shared/settings";
import type { CountdownSeconds } from "../shared/settings";
import type {
  AccountSummary,
  BackgroundToContentMessage,
  CancelDialogResponse,
  ContentToBackgroundMessage,
  CopyPreference,
} from "../shared/types";
import { Segmented } from "./segmented";

const MUTED: CSSProperties = { margin: 0, color: "var(--text-muted)", fontSize: 11 };

export function SettingsPanel() {
  const settings = useCapannSettings();
  // Shown at once while dragging; storage catches up a moment later.
  const [countdown, setCountdown] = useState<CountdownSeconds>(settings.countdownSeconds);
  useEffect(() => setCountdown(settings.countdownSeconds), [settings.countdownSeconds]);

  const changeCountdown = (seconds: CountdownSeconds) => {
    setCountdown(seconds);
    void saveSettings({ countdownSeconds: seconds });
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section aria-labelledby="settings-recording" style={{ display: "grid", gap: 14 }}>
        <h2 id="settings-recording" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
          Recording
        </h2>
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <p id="settings-countdown" style={{ margin: 0, fontSize: 12, fontWeight: 500 }}>
                Countdown
              </p>
              <span style={{ ...MUTED, marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>
                {countdown} seconds
              </span>
            </div>
            <p style={{ ...MUTED, marginTop: 2 }}>Time to get ready after you press Start.</p>
          </div>
          <StepSlider
            labelledBy="settings-countdown"
            steps={COUNTDOWN_CHOICES}
            value={countdown}
            onChange={changeCountdown}
            format={(seconds) => `${seconds}s`}
            valueText={(seconds) => `${seconds} seconds`}
          />
        </div>
      </section>
      {PREMIUM_ENABLED && <PremiumSettings />}
    </div>
  );
}

/** Shown only with Premium: without it, there is no link to keep and nothing to cancel. */
function PremiumSettings() {
  // Re-checked when Settings opens and on focus, so a plan changed elsewhere shows.
  const { account, setAccount } = usePremiumAccount(true);
  if (!account || !premiumActive(account)) return null;
  return (
    <>
      <LinkSettings account={account} setAccount={setAccount} />
      {account.plan && <PlanSettings plan={account.plan} />}
    </>
  );
}

const COPY_CHOICES: { id: CopyPreference; label: string }[] = [
  { id: "ask", label: "Ask" },
  { id: "always", label: "Always" },
  { id: "never", label: "Never" },
];

function LinkSettings({
  account,
  setAccount,
}: {
  account: AccountSummary;
  setAccount: (account: AccountSummary) => void;
}) {
  const changeCopy = (preference: CopyPreference) => {
    // Shown at once; the worker saves it, and the account follows storage.
    setAccount({ ...account, copyPreference: preference });
    void chrome.runtime
      .sendMessage({
        kind: "premium-copy-preference",
        preference,
      } satisfies ContentToBackgroundMessage)
      .catch(() => undefined);
  };

  return (
    <section aria-labelledby="settings-links" style={{ display: "grid", gap: 14 }}>
      <h2 id="settings-links" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
        Links
      </h2>
      <div style={{ display: "grid", gap: 10 }}>
        <div>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 500 }}>Keep a copy</p>
          <p style={{ ...MUTED, marginTop: 2 }}>
            Also save the video to your Downloads folder when a recording becomes a link.
          </p>
        </div>
        <Segmented
          label="Keep a copy"
          options={COPY_CHOICES}
          value={account.copyPreference}
          onChange={changeCopy}
        />
      </div>
    </section>
  );
}

function planWords(plan: Plan): string {
  const date = formatPlanDate(plan.endsAt);
  if (plan.kind === "days") return `Pay-per-day, ends on ${date}.`;
  return plan.renews
    ? `Monthly, renews on ${date}.`
    : `Monthly, ends on ${date}. You won't be charged again.`;
}

/**
 * What Premium is paid for, and Cancel Premium while there is something to
 * cancel. The question goes to the page beside the panel; when that page
 * can't show it (a chrome:// tab, a tab opened before Capann, or a recording
 * of it), it opens over this panel instead.
 */
function PlanSettings({ plan }: { plan: Plan }) {
  const [asking, setAsking] = useState<"page" | "panel" | null>(null);
  const cancellable = plan.kind === "days" || plan.renews;

  // The page's dialog closed (either answer): the note goes.
  useEffect(() => {
    const onMessage = (message: ContentToBackgroundMessage) => {
      if (message?.kind === "cancel-dialog-closed") setAsking((now) => (now === "page" ? null : now));
      return false;
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);

  const ask = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let shown = false;
    if (tab?.id !== undefined) {
      try {
        const reply = (await chrome.tabs.sendMessage(tab.id, {
          kind: "premium-cancel-confirm",
          plan,
        } satisfies BackgroundToContentMessage)) as CancelDialogResponse | undefined;
        shown = reply?.shown === true;
      } catch {
        // No Capann on that page.
      }
    }
    setAsking(shown ? "page" : "panel");
  };

  return (
    <section aria-labelledby="settings-premium" style={{ display: "grid", gap: 8 }}>
      <h2 id="settings-premium" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
        Premium
      </h2>
      <p aria-live="polite" style={{ margin: 0, fontSize: 12 }}>
        {planWords(plan)}
      </p>
      {cancellable && (
        <button
          type="button"
          onClick={() => void ask()}
          style={{
            justifySelf: "start",
            padding: 0,
            border: 0,
            background: "none",
            color: "var(--text-muted)",
            fontSize: 12,
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          Cancel Premium
        </button>
      )}
      <p role="status" style={{ ...MUTED, display: asking === "page" ? undefined : "none" }}>
        {asking === "page" ? "Answer on the page." : ""}
      </p>
      {asking === "panel" && <CancelPremiumDialog plan={plan} onClose={() => setAsking(null)} />}
    </section>
  );
}

/** Space the thumb needs at each end of the track. */
const THUMB = 18;

/**
 * A slider that only stops at a few steps, evenly spaced whatever their
 * values: a track with a dot per step, a thumb that snaps to the nearest one,
 * and the steps labelled underneath. Drag it, click a step or its label, or
 * use the arrow keys (Home and End jump to the ends).
 */
export function StepSlider<T extends number>({
  labelledBy,
  steps,
  value,
  onChange,
  format,
  valueText,
}: {
  labelledBy: string;
  steps: readonly T[];
  value: T;
  onChange: (value: T) => void;
  format: (value: T) => string;
  valueText: (value: T) => string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const index = Math.max(0, steps.indexOf(value));
  const last = steps.length - 1;
  const at = (i: number) => `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${i / last})`;

  const choose = (i: number) => {
    const next = steps[Math.min(last, Math.max(0, i))]!;
    if (next !== value) onChange(next);
  };

  const nearest = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= THUMB) return index;
    const fraction = (clientX - rect.left - THUMB / 2) / (rect.width - THUMB);
    return Math.round(Math.min(1, Math.max(0, fraction)) * last);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    choose(nearest(event.clientX));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) choose(nearest(event.clientX));
  };
  const onPointerEnd = () => {
    draggingRef.current = false;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      PageDown: index - 1,
      Home: 0,
      End: last,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    choose(moves[event.key]!);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-labelledby={labelledBy}
      aria-valuemin={steps[0]}
      aria-valuemax={steps[last]}
      aria-valuenow={value}
      aria-valuetext={valueText(value)}
      className="step-slider"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
      style={{ position: "relative", paddingBottom: 22, cursor: "pointer", touchAction: "none" }}
    >
      <div ref={trackRef} style={{ position: "relative", height: THUMB }}>
        {/* Rail and its violet fill up to the thumb. */}
        <div
          style={{
            position: "absolute",
            left: THUMB / 2,
            right: THUMB / 2,
            top: "50%",
            height: 4,
            marginTop: -2,
            borderRadius: 999,
            background: "rgba(255,255,255,0.12)",
          }}
        >
          <div
            className="step-slider-fill"
            style={{
              height: "100%",
              width: `${(index / last) * 100}%`,
              borderRadius: 999,
              background: "var(--accent-violet)",
            }}
          />
        </div>
        {steps.map((step, i) => (
          <span
            key={step}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: at(i),
              top: "50%",
              width: 8,
              height: 8,
              borderRadius: 999,
              transform: "translate(-50%, -50%)",
              background: i <= index ? "var(--accent-violet)" : "rgba(255,255,255,0.24)",
            }}
          />
        ))}
        <span
          aria-hidden="true"
          className="step-slider-thumb"
          style={{
            position: "absolute",
            left: at(index),
            top: "50%",
            width: THUMB,
            height: THUMB,
            borderRadius: 999,
            transform: "translate(-50%, -50%)",
            background: "var(--text-primary)",
            boxShadow: "0 1px 4px rgba(0,0,0,0.45)",
          }}
        />
      </div>
      {steps.map((step, i) => (
        <span
          key={step}
          aria-hidden="true"
          style={{
            position: "absolute",
            left: at(i),
            bottom: 0,
            transform: "translateX(-50%)",
            fontSize: 11,
            fontWeight: 500,
            fontVariantNumeric: "tabular-nums",
            color: i === index ? "var(--text-primary)" : "var(--text-muted)",
            transition: "color 180ms var(--ease-morph)",
          }}
        >
          {format(step)}
        </span>
      ))}
    </div>
  );
}
