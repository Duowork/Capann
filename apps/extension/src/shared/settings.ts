/**
 * Capann's settings: preferences the side panel's Settings tab edits, kept in
 * `chrome.storage.local` so they survive a browser restart. The page (content
 * script) and the side panel both read them and follow changes live.
 *
 * Every build has them (the free build's side panel shows only Settings).
 * Recording comes first; annotation settings will join them later.
 */

import { useEffect, useState } from "react";

export const SETTINGS_KEY = "capann_settings";

/** Seconds counted down on screen before a recording starts. */
export const COUNTDOWN_CHOICES = [3, 5, 10] as const;
export type CountdownSeconds = (typeof COUNTDOWN_CHOICES)[number];

export interface CapannSettings {
  countdownSeconds: CountdownSeconds;
}

export const DEFAULT_SETTINGS: CapannSettings = { countdownSeconds: 5 };

/** Anything stored (or nothing) → valid settings; unknown values fall back. */
export function normalizeSettings(value: unknown): CapannSettings {
  const stored = (value ?? {}) as Partial<Record<keyof CapannSettings, unknown>>;
  const countdown = stored.countdownSeconds;
  return {
    countdownSeconds: COUNTDOWN_CHOICES.includes(countdown as CountdownSeconds)
      ? (countdown as CountdownSeconds)
      : DEFAULT_SETTINGS.countdownSeconds,
  };
}

export async function loadSettings(): Promise<CapannSettings> {
  try {
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY]);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(patch: Partial<CapannSettings>): Promise<void> {
  const next = normalizeSettings({ ...(await loadSettings()), ...patch });
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
}

/** The current settings, starting from the defaults and following changes. */
export function useCapannSettings(): CapannSettings {
  const [settings, setSettings] = useState<CapannSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let active = true;
    void loadSettings().then((loaded) => {
      if (active) setSettings(loaded);
    });
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area !== "local" || !(SETTINGS_KEY in changes)) return;
      setSettings(normalizeSettings(changes[SETTINGS_KEY]!.newValue));
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);
  return settings;
}
