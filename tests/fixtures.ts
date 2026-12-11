// Shared builders for the app tests. Not a test file itself.

import type { ProviderEntry, UsageWindow } from "../src/app/model.ts";
import { parseOverlayConfig, type OverlaySettings } from "../src/app/overlay-config.ts";

export function entry(overrides: Partial<ProviderEntry> = {}): ProviderEntry {
  return {
    key: "host_1:devin-cli",
    providerId: "devin-cli",
    displayName: "Devin",
    hostId: "host_1",
    hostName: "OMEN",
    status: "ok",
    message: null,
    planLabel: null,
    accountEmail: null,
    windows: [],
    accountKey: null,
    observedAt: null,
    refreshError: null,
    alsoOnHosts: [],
    issuesOnHosts: [],
    provider: { id: "devin-cli" },
    ...overrides,
  };
}

export function window(label: string, usedPercent: number, resetsAt: string | null = null): UsageWindow {
  return { label, usedPercent, resetsAt };
}

/** The configuration the app derives from empty settings on a desktop. */
export function config(values: Record<string, unknown> = {}, form: "desktop" | "mobile" = "desktop"): OverlaySettings {
  return parseOverlayConfig(values, { dock: "", position: "bottom-right" }, form);
}
