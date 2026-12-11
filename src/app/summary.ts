// The rings a compact or full display shows, the "+n" badge, and the text the
// trigger's accessible name and tip carry. Pure module: runs under node --test.

import { orderHeaderRings } from "../header-order.ts";
import { chipsOf, type ProviderEntry, type Snapshot } from "./model.ts";
import type { OverlaySettings } from "./overlay-config.ts";
import { ringState, ringValueText, type RingState } from "./ring.ts";

export interface RingEntry {
  provider: ProviderEntry;
  providerId: string;
  ring: RingState;
  failed: boolean;
  left: number;
  /** What this ring says, as in its meter or the trigger's name. */
  text: string;
}

export interface RingSummary {
  /** Every ring in reading order: the provider in focus first. */
  ordered: RingEntry[];
  shown: RingEntry[];
  /** Rings folded into the "+n" badge. */
  hidden: number;
  /** A folded ring is critical or exhausted. */
  hiddenAlarm: boolean;
}

/** Rings a compact display shows before the rest folds into "+n": the provider in focus. */
export const COMPACT_RINGS = 1;

function isAlarm(ring: RingState): boolean {
  return ring.level === "critical" || ring.level === "exhausted";
}

/**
 * The provider in focus (the thread's or the composer's) leads and is never
 * folded. A compact display shows only it plus "+n"; a full one shows every
 * ring in the usual order so each keeps its place.
 */
export function summarizeRings(
  snapshot: Snapshot | null,
  config: OverlaySettings,
  options: { focusProviderId: string | null; compact: boolean; now: number },
): RingSummary {
  const all = chipsOf(snapshot?.providers ?? [], config).map((provider): RingEntry => {
    const ring = ringState(provider, snapshot, config, options.now);
    return {
      provider,
      providerId: provider.providerId,
      ring,
      failed: ring.level === "failed",
      left: ring.left,
      text: ringValueText(provider.displayName, provider, ring, options.now),
    };
  });
  const { shown, hidden } = orderHeaderRings(all, {
    currentProviderId: options.focusProviderId,
    compact: options.compact,
    limit: COMPACT_RINGS,
  });
  const rest = all.filter((entry) => !shown.includes(entry));
  return { ordered: [...shown, ...rest], shown, hidden, hiddenAlarm: rest.some((entry) => isAlarm(entry.ring)) };
}

/** The trigger's accessible name: every ring's text, the one in focus marked. */
export function summaryLabel(
  summary: RingSummary,
  options: { focusProviderId: string | null; focusLabel: string; loading: boolean },
): string {
  if (summary.ordered.length === 0) return options.loading ? "Provider usage, loading" : "Provider usage";
  const lines = summary.ordered.map((entry) =>
    entry.providerId === options.focusProviderId ? `${entry.text} (${options.focusLabel})` : entry.text,
  );
  return `Provider usage. ${lines.join(". ")}`;
}
