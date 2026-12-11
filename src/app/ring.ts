// What a provider's ring shows and says: the window that drives it, its level
// against the configured thresholds, whether the reading is stale, the order
// providers are listed in, and the text screen readers and tooltips get.
// Pure module: runs under node --test.

import type { Headline } from "../settings-schema.ts";
import { asOfText, resetAt, resetIn, statusText, windowName, type DateOptions } from "./format.ts";
import type { ProviderEntry, Snapshot, UsageWindow } from "./model.ts";

export type RingLevel = "ok" | "warn" | "critical" | "exhausted" | "failed";

export interface Thresholds {
  warnBelow: number;
  critBelow: number;
}

export interface RingState {
  level: RingLevel;
  /** Percent of the driving window that is left; 0 for a failed read. */
  left: number;
  /** The window that drives the ring, null for a failed read. */
  window: UsageWindow | null;
  /** Why a failed read has no numbers. */
  reason: string | null;
  /** When the reading was taken, set only when it is older than it should be. */
  asOf: number | null;
}

export function remaining(window: Pick<UsageWindow, "usedPercent">): number {
  return Math.max(0, Math.min(100, Math.round(100 - window.usedPercent)));
}

function resetTime(window: UsageWindow): number {
  const time = window.resetsAt === null ? Number.NaN : Date.parse(window.resetsAt);
  return Number.isNaN(time) ? -Infinity : time;
}

const WEEKLY = /week|7\s*[-‑]?\s*day|7d\b/i;

/**
 * The window that drives a provider's ring. "tightest" (the default) is the one
 * with the least left, so the ring answers "can I keep working on this provider";
 * on a tie the one that resets later blocks longer. "weekly" and "first" are opt-in.
 */
export function ringWindow(provider: Pick<ProviderEntry, "windows">, mode: Headline = "tightest"): UsageWindow | null {
  if (mode === "first") return provider.windows[0] ?? null;
  if (mode === "weekly") {
    return (
      provider.windows.find((window) => window.kind === "weekly") ??
      provider.windows.find((window) => WEEKLY.test(window.label)) ??
      provider.windows[0] ??
      null
    );
  }
  let best: UsageWindow | null = null;
  for (const window of provider.windows) {
    if (
      best === null ||
      remaining(window) < remaining(best) ||
      (remaining(window) === remaining(best) && resetTime(window) > resetTime(best))
    ) {
      best = window;
    }
  }
  return best;
}

/** The level of a window with `left` percent remaining. */
export function levelOf(left: number, thresholds: Thresholds): Exclude<RingLevel, "failed"> {
  if (left <= 0) return "exhausted";
  if (left <= thresholds.critBelow) return "critical";
  if (left <= thresholds.warnBelow) return "warn";
  return "ok";
}

/** A reading counts as stale after two refresh intervals, and never before 10 minutes. */
export function staleAfterMs(minutes: number): number {
  return Math.max(2 * minutes * 60_000, 10 * 60_000);
}

export interface RingContext extends Thresholds {
  headlineMode: Headline;
  /** The refresh interval in minutes; 0 when polling is off. */
  minutes: number;
}

/** The ring of one provider in a snapshot. */
export function ringState(
  provider: ProviderEntry,
  snapshot: Pick<Snapshot, "fetchedAt" | "stale"> | null,
  context: RingContext,
  now = Date.now(),
): RingState {
  const window = provider.status === "ok" ? ringWindow(provider, context.headlineMode) : null;
  if (window === null) {
    return { level: "failed", left: 0, window: null, reason: statusText(provider), asOf: null };
  }
  const left = remaining(window);
  const readAt = provider.observedAt ?? snapshot?.fetchedAt ?? 0;
  const stale =
    readAt > 0 && (provider.refreshError !== null || snapshot?.stale === true || now - readAt > staleAfterMs(context.minutes));
  return { level: levelOf(left, context), left, window, reason: null, asOf: stale ? readAt : null };
}

const URGENCY: Record<RingLevel, number> = { exhausted: 0, critical: 1, warn: 2, ok: 3, failed: 4 };

/**
 * The order the details list and a compact header use: the provider in focus
 * (the thread's, the composer's or the one clicked) first, then the most urgent,
 * failed reads last. Equal providers keep their given order.
 */
export function orderByUrgency<T extends { providerId: string; ring: RingState }>(
  entries: readonly T[],
  focusProviderId: string | null,
): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const focus = Number(b.entry.providerId === focusProviderId) - Number(a.entry.providerId === focusProviderId);
      if (focus !== 0) return focus;
      const level = URGENCY[a.entry.ring.level] - URGENCY[b.entry.ring.level];
      if (level !== 0) return level;
      if (a.entry.ring.level !== "failed") {
        const left = a.entry.ring.left - b.entry.ring.left;
        if (left !== 0) return left;
      }
      return a.index - b.index;
    })
    .map(({ entry }) => entry);
}

/** "Fable 7d" for speech: the window name without the separator. */
function spokenWindow(window: UsageWindow): string {
  return windowName(window).replace(" · ", " ");
}

/**
 * What a ring says: "Claude, 37% left, resets in 2 h". A provider with several
 * windows names the one that drives it ("Claude, Fable 7d, 3% left, ...").
 */
export function ringValueText(
  name: string,
  provider: Pick<ProviderEntry, "windows">,
  ring: RingState,
  now = Date.now(),
  options: DateOptions = {},
): string {
  if (ring.window === null) return `${name}, ${(ring.reason ?? "no usage").toLowerCase()}`;
  const parts = [name];
  if (provider.windows.length > 1) parts.push(spokenWindow(ring.window));
  parts.push(ring.level === "exhausted" ? "used up, 0% left" : `${ring.left}% left`);
  const reset = resetIn(ring.window.resetsAt, now);
  if (reset !== null) parts.push(reset === "now" ? "resetting now" : `resets ${reset}`);
  if (ring.asOf !== null) parts.push(asOfText(ring.asOf, options));
  return parts.join(", ");
}

/** One row of the details list: "Fable · 7d · 3% left · resets Sat 14:00". */
export function windowRowText(window: UsageWindow, now = Date.now(), options: DateOptions = {}): string {
  const reset = resetAt(window.resetsAt, now, options);
  return [
    windowName(window),
    `${remaining(window)}% left`,
    reset === null ? "no reset time" : reset === "now" ? "resetting now" : `resets ${reset}`,
  ].join(" · ");
}
