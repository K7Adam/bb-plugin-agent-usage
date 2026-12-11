// The usage model the app displays: one entry per provider account, merged
// across hosts, with its limit windows. Pure module: runs under node --test.

import type { HostIssue } from "../usage-dedupe.ts";
import type { UsageStatus } from "../usage-types.ts";
import type { Headline } from "../settings-schema.ts";
import { severity, severityRank, type Severity, type Thresholds } from "./tone.ts";

export interface UsageWindow {
  label: string;
  usedPercent: number;
  resetsAt: string | null;
  /** The window kind the provider reports ("five-hour", "daily", "weekly", "custom"), when it does. */
  kind?: string;
  cost?: { usedUsdCents: number; limitUsdCents: number } | null;
}

/** What bb's ProviderIcon needs to draw a provider. */
export interface ProviderRef {
  id: string;
  logoUrl?: string | null;
  icon?: { glyph: string } | string | null;
  strings?: { iconTint?: { light: string; dark: string } | null } | null;
}

export interface ProviderEntry {
  key: string;
  providerId: string;
  displayName: string;
  hostId: string;
  hostName: string | null;
  status: UsageStatus;
  message: string | null;
  planLabel: string | null;
  accountEmail: string | null;
  windows: UsageWindow[];
  accountKey: string | null;
  /** Other hosts that report this same account (merged into this entry). */
  alsoOnHosts: string[];
  /** Hosts where this provider is not signed in or failed, shown here instead of as a second chip. */
  issuesOnHosts: HostIssue[];
  provider: ProviderRef;
}

export interface Snapshot {
  providers: ProviderEntry[];
  /** When the providers were read; 0 before the first good read. */
  fetchedAt: number;
  error: string | null;
  /** The last poll failed: providers and fetchedAt are from the read before it. */
  stale: boolean;
}

/** The provider fields of a `providers.list` entry this app reads. */
export interface ListedProvider {
  id: string;
  displayName: string;
  logoUrl?: string | null;
  icon?: { glyph: string } | string | null;
  strings?: { iconTint?: { light: string; dark: string } | null } | null;
}

export function toProviderRef(provider: ListedProvider): ProviderRef {
  return {
    id: provider.id,
    logoUrl: provider.logoUrl,
    icon: provider.icon ?? null,
    strings: provider.strings ?? null,
  };
}

const WEEKLY = /week|7\s*[-‑]?\s*day|7d\b/i;

export function remaining(window: UsageWindow): number {
  return Math.max(0, Math.min(100, Math.round(100 - window.usedPercent)));
}

export function headline(provider: Pick<ProviderEntry, "windows">, mode: Headline = "weekly"): UsageWindow | null {
  if (mode === "first") return provider.windows[0] ?? null;
  if (mode === "tightest") {
    let best: UsageWindow | null = null;
    for (const window of provider.windows) {
      if (best === null || remaining(window) < remaining(best)) best = window;
    }
    return best;
  }
  return (
    provider.windows.find((window) => window.kind === "weekly") ??
    provider.windows.find((window) => WEEKLY.test(window.label)) ??
    provider.windows[0] ??
    null
  );
}

/** Providers that get a ring: a headline window or a failure, minus filtered ones. */
export function chipsOf(
  providers: readonly ProviderEntry[],
  config: { headlineMode: Headline; providers: ReadonlySet<string> | null },
): ProviderEntry[] {
  return providers.filter(
    (provider) =>
      (provider.status !== "ok" || headline(provider, config.headlineMode) !== null) &&
      (config.providers === null || config.providers.has(provider.providerId)),
  );
}

export interface ProviderTab {
  providerId: string;
  displayName: string;
  provider: ProviderRef;
  /** The worst severity of this provider's entries, shown as a dot on its tab. */
  severity: Severity | null;
}

/** Popup tab model: one tab per unique providerId (like the built-in panel). */
export function providerTabs(providers: readonly ProviderEntry[], thresholds: Thresholds): ProviderTab[] {
  const seen = new Map<string, ProviderTab>();
  for (const provider of providers) {
    const sev = severity(provider, thresholds);
    const found = seen.get(provider.providerId);
    if (found === undefined) {
      seen.set(provider.providerId, {
        providerId: provider.providerId,
        displayName: provider.displayName,
        provider: provider.provider,
        severity: sev,
      });
    } else if (severityRank(sev) > severityRank(found.severity)) {
      seen.set(provider.providerId, { ...found, severity: sev });
    }
  }
  return [...seen.values()];
}
