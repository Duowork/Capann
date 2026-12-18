/**
 * sidepanel.tsx — Capann in Chrome's side panel (every build).
 *
 * Tabs keep the panel's jobs apart:
 *
 * - Screenshot (premium build): the screenshot frame style (style-panel.tsx),
 *   or sign-in and upgrade without a paid account (styling and links are
 *   Premium)
 * - Saved (every build): with Premium, links to screenshots and recordings,
 *   with playback (links-panel.tsx); then what was saved to this computer
 *   this session, recordings and screenshots, "Saving video…" until each is
 *   written (recordings-panel.tsx)
 * - Settings (every build): preferences such as the recording countdown
 *   (settings-panel.tsx)
 *
 * Which tab opens is decided by whoever opened the panel ("Style", "My
 * links", or "Settings" at the bottom of Capann's panel): the worker
 * writes it to `chrome.storage.session` (background/side-panel.ts), and the
 * panel follows that key while open. When Chrome won't open the side panel,
 * the same page opens in a tab with the section in its hash.
 */

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PREMIUM_ENABLED } from "../shared/features";
import { SIDE_PANEL_SECTION_KEY } from "../shared/screenshot-style";
import type { SidePanelSection } from "../shared/types";
import { LinksPanel } from "./links-panel";
import { RecordingsPanel } from "./recordings-panel";
import { SettingsPanel } from "./settings-panel";
import { ScreenshotStylePanel } from "./style-panel";

const TABS: { id: SidePanelSection; label: string }[] = [
  ...(PREMIUM_ENABLED ? [{ id: "screenshot" as const, label: "Screenshot" }] : []),
  { id: "saved", label: "Saved" },
  { id: "settings", label: "Settings" },
];

function available(value: unknown): SidePanelSection | null {
  // Links and Recordings were merged into Saved; a stored older choice lands there.
  if (value === "links" || value === "recordings") return "saved";
  return TABS.some((tab) => tab.id === value) ? (value as SidePanelSection) : null;
}

/** Links first (Premium build), then the files saved to this computer. */
function SavedPanel() {
  if (!PREMIUM_ENABLED) return <RecordingsPanel />;
  return (
    <LinksPanel>
      <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--border-hairline)" }}>
        <RecordingsPanel />
      </div>
    </LinksPanel>
  );
}

function SidePanelApp() {
  const [section, setSection] = useState<SidePanelSection>(
    () => available(location.hash.slice(1)) ?? TABS[0]!.id,
  );

  useEffect(() => {
    if (!location.hash) {
      void chrome.storage.session.get(SIDE_PANEL_SECTION_KEY).then((stored) => {
        const requested = available(stored[SIDE_PANEL_SECTION_KEY]);
        if (requested) setSection(requested);
      });
    }
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "session" || !(SIDE_PANEL_SECTION_KEY in changes)) return;
      const requested = available(changes[SIDE_PANEL_SECTION_KEY]!.newValue);
      if (requested) setSection(requested);
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  const choose = (next: SidePanelSection) => {
    setSection(next);
    // Remember the choice, so reopening the panel shows the same tab.
    void chrome.storage.session.set({ [SIDE_PANEL_SECTION_KEY]: next });
  };

  return (
    <main style={{ padding: "18px 16px 32px", maxWidth: 520, margin: "0 auto" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <img src="icons/capann-logo.png" alt="" width={26} height={26} style={{ borderRadius: 8 }} />
        <h1 style={{ margin: 0, fontSize: 15, fontWeight: 500 }}>Capann</h1>
      </header>

      {TABS.length > 1 && (
        <nav
          role="tablist"
          aria-label="Capann side panel"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))`,
            gap: 4,
            marginTop: 14,
            padding: 3,
            borderRadius: 12,
            background: "var(--surface-base)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          {TABS.map((tab) => {
            const active = tab.id === section;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`panel-${tab.id}`}
                onClick={() => choose(tab.id)}
                style={{
                  height: 30,
                  borderRadius: 9,
                  border: 0,
                  fontSize: 12,
                  fontWeight: 500,
                  background: active ? "var(--surface-elevated)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                  transition: "background 180ms var(--ease-morph), color 180ms var(--ease-morph)",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      )}

      <section
        role={TABS.length > 1 ? "tabpanel" : undefined}
        id={`panel-${section}`}
        aria-labelledby={TABS.length > 1 ? `tab-${section}` : undefined}
        key={section}
        className="row"
        style={{ marginTop: 18 }}
      >
        {section === "settings" ? (
          <SettingsPanel />
        ) : section === "saved" ? (
          <SavedPanel />
        ) : PREMIUM_ENABLED ? (
          <ScreenshotStylePanel onOpenLinks={() => choose("saved")} />
        ) : null}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<SidePanelApp />);
