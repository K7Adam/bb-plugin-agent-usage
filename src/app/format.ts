// Text for the usage displays: reset times, window labels, money, age and
// status messages. Pure module: runs under node --test. Every function that
// depends on the clock takes `now` so tests can fix it.

import type { HostIssue } from "../usage-dedupe.ts";
import type { UsageStatus } from "../usage-types.ts";
import type { ProviderEntry } from "./model.ts";

/** Compact reset text like the built-in panel: "4h 39m", "6d 11h", "—". */
export function resetShort(resetsAt: string | null, now = Date.now()): string {
  if (resetsAt === null) return "—";
  const ms = new Date(resetsAt).getTime() - now;
  if (!Number.isFinite(ms)) return "—";
  if (ms <= 0) return "now";
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days}d` : `${days}d ${hours % 24}h`;
}

/** Long reset text for the expanded row, like the built-in panel. */
export function resetLong(resetsAt: string | null, now = Date.now()): string | null {
  if (resetsAt === null) return null;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  const ms = date.getTime() - now;
  if (ms <= 0) return "Resetting now";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `Resets in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest === 0 ? `Resets in ${hours} hr` : `Resets in ${hours} hr ${rest} min`;
  }
  const withinWeek = ms < 10080 * 6e4;
  return `Resets ${date.toLocaleString(undefined, {
    weekday: withinWeek ? "short" : undefined,
    month: withinWeek ? undefined : "short",
    day: withinWeek ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function abbreviation(part: string): string | null {
  if (/^(five[- ]?hour|5[- ]?h(ours?)?)\b/i.test(part)) return "5h";
  if (/^(week(ly)?|7[- ]?d(ays?)?)\b/i.test(part)) return "7d";
  if (/^(daily?|1[- ]?d(ays?)?)\b/i.test(part)) return "1d";
  if (/^month/i.test(part)) return "Monthly";
  return null;
}

/** Shorten window labels like the built-in panel ("Weekly · X" → "7d · X"). */
export function shortLabel(label: string): string {
  const parts = label
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean);
  const normalized = parts.map((part) => abbreviation(part) ?? part);
  // Put the duration first ("Gemini Models · Weekly" → "7d · Gemini Models")
  const durationIndex = parts.findIndex((part) => abbreviation(part) !== null);
  if (durationIndex > 0) {
    normalized.unshift(...normalized.splice(durationIndex, 1));
  }
  return normalized.join(" · ");
}

export function usd(cents: number, whole: boolean): string {
  const amount = cents / 100;
  return `$${whole ? amount.toFixed(0) : amount.toFixed(2)}`;
}

export function ago(fetchedAt: number, now = Date.now()): string {
  const ms = now - fetchedAt;
  if (ms < 5_000) return "just now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return `${Math.floor(ms / 1000)}s ago`;
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

/** Per status: the sentence for a provider entry and the short note for another host. */
/** "ok" has no text, and a status a newer bb adds falls back to a neutral one. */
const STATUS_TEXT: Partial<Record<UsageStatus, { entry: string; host: string }>> = {
  not_installed: { entry: "Not installed on this machine.", host: "not installed" },
  unauthenticated: { entry: "Not signed in.", host: "not signed in" },
  expired: { entry: "Session expired — sign in again.", host: "session expired" },
  error: { entry: "Usage could not be read.", host: "usage not read" },
};

export function issueText(issue: HostIssue): string {
  return `${issue.host}: ${STATUS_TEXT[issue.status]?.host ?? "usage not read"}`;
}

export function statusText(provider: Pick<ProviderEntry, "status" | "message">): string {
  if (provider.status === "error") return provider.message ?? "Usage could not be read.";
  return STATUS_TEXT[provider.status]?.entry ?? "Usage not reported.";
}
