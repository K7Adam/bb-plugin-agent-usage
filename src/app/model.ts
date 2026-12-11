// The usage model the app displays: one entry per provider account, merged
// across hosts, with its limit windows. Pure module: runs under node --test.

import type { HostIssue } from "../usage-dedupe.ts";
import type { UsageStatus } from "../usage-types.ts";
import type { Headline } from "../settings-schema.ts";
import { ringWindow } from "./ring.ts";

export interface UsageWindow {
  label: string;
  usedPercent: number;
  resetsAt: string | null;
  /** The window kind the provider reports ("five-hour", "daily", "weekly", "custom"), when it does. */
  kind?: string;
  /** The model family the window applies to, null for every model. */
  model?: string | null;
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
  /** When this usage was last read successfully (epoch ms), null when unknown. */
  observedAt: number | null;
  /** The last refresh of this entry failed: its windows are from the reading before. */
  refreshError: string | null;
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

/** Providers that get a ring: a headline window or a failure, minus filtered ones. */
export function chipsOf(
  providers: readonly ProviderEntry[],
  config: { headlineMode: Headline; providers: ReadonlySet<string> | null },
): ProviderEntry[] {
  return providers.filter(
    (provider) =>
      (provider.status !== "ok" || ringWindow(provider, config.headlineMode) !== null) &&
      (config.providers === null || config.providers.has(provider.providerId)),
  );
}
