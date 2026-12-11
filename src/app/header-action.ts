// The thread-header usage display: one ring per provider, the thread's own
// provider first, and the text the header thread action shows. Pure module:
// runs under node --test.

import type { PluginThreadAction } from "@get-bb/plugin-sdk/app";

import {
  formatHeaderActionDetail,
  formatHeaderActionLabel,
  orderHeaderRings,
  type HeaderActionEntry,
} from "../header-order.ts";
import { statusText } from "./format.ts";
import { chipsOf, headline, remaining, type ProviderEntry, type Snapshot } from "./model.ts";
import type { OverlaySettings } from "./overlay-config.ts";
import { COLORS, tone } from "./tone.ts";

/** Entries shown before folding into "+n" on a compact header. */
export const HEADER_COMPACT_RINGS = 3;
/** Window event the header thread action sends to open or close its panel. */
export const HEADER_PANEL_EVENT = "agent-usage:toggle-header-panel";

export interface HeaderRingData extends HeaderActionEntry {
  provider: ProviderEntry;
  color: string;
}

export function headerRings(chips: readonly ProviderEntry[], config: OverlaySettings): HeaderRingData[] {
  return chips.map((provider) => {
    const window = headline(provider, config.headlineMode);
    const left = provider.status !== "ok" || window === null ? 0 : remaining(window);
    const failed = provider.status !== "ok" || window === null;
    return {
      providerId: provider.providerId,
      displayName: provider.displayName,
      provider,
      failed,
      left,
      color: failed ? COLORS.muted : tone(left, config),
      summary:
        failed || window === null
          ? `${provider.displayName}: ${statusText(provider)}`
          : `${provider.displayName}: ${window.label}, ${left}% left`,
    };
  });
}

/** The rings a header shows, the number folded into "+n", and every ring in reading order. */
export function headerLayout(
  snapshot: Snapshot | null,
  config: OverlaySettings,
  options: { currentProviderId: string | null; compact: boolean },
): { all: HeaderRingData[]; shown: HeaderRingData[]; hidden: number; ordered: HeaderRingData[] } {
  const all = headerRings(chipsOf(snapshot?.providers ?? [], config), config);
  // The thread's provider first. Then on a phone what is closest to running
  // out, on a desktop the pill's order so every ring stays in its place.
  const { shown, hidden } = orderHeaderRings(all, { ...options, limit: HEADER_COMPACT_RINGS });
  const ordered = [...shown, ...all.filter((ring) => !shown.includes(ring))];
  return { all, shown, hidden, ordered };
}

export interface HeaderActionInput {
  config: OverlaySettings;
  snapshot: Snapshot | null;
  loading: boolean;
  currentProviderId: string | null;
}

/** The `experimental_threadAction` header button: a short label, the detail and its tone. */
export function buildHeaderActionItem(
  { config, snapshot, loading, currentProviderId }: HeaderActionInput,
  run: PluginThreadAction["run"],
): PluginThreadAction {
  const compact = config.form === "mobile";
  const { shown, hidden, ordered } = headerLayout(snapshot, config, { currentProviderId, compact });
  const worst = ordered.reduce((min, entry) => (entry.failed ? min : Math.min(min, entry.left)), 100);
  return {
    label: formatHeaderActionLabel(shown, hidden, { loading, compact }),
    detail: formatHeaderActionDetail(ordered, currentProviderId),
    icon: "Gauge",
    variant: ordered.some((entry) => !entry.failed) && worst <= config.critBelow ? "destructive" : "default",
    run,
  };
}
