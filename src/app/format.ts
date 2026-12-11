// Text for the usage displays: window names, reset times, ages and status
// reasons. Pure module: runs under node --test. Every function that depends on
// the clock takes `now`, and every one that formats a date takes the locale and
// time zone, so tests can fix them.

import type { HostIssue } from "../usage-dedupe.ts";
import type { UsageStatus } from "../usage-types.ts";
import type { ProviderEntry, UsageWindow } from "./model.ts";

export interface DateOptions {
  locale?: string;
  timeZone?: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const KIND_DURATION: Record<string, string> = { "five-hour": "5h", daily: "1d", weekly: "7d" };

/** The duration a label part names ("Weekly limit" → "7d"), or null. */
function durationOf(part: string): string | null {
  if (/^(five[- ]?hours?|5[- ]?h(ours?)?)\b/i.test(part)) return "5h";
  if (/^(week(ly)?|7[- ]?d(ays?)?)\b/i.test(part)) return "7d";
  if (/^(daily|day|1[- ]?d(ays?)?)\b/i.test(part)) return "1d";
  if (/^month(ly)?\b/i.test(part)) return "Monthly";
  return null;
}

/** "Gemini Models" → "Gemini", "fable" → "Fable". */
function modelName(part: string): string {
  const trimmed = part.replace(/\s+(models?|limits?|quota)$/i, "").trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * The short name of a limit window: the model it applies to, then its
 * duration, like bb's own usage card ("Fable · 7d", "Gemini · 5h", "1d").
 * A label without a known duration stays as it is.
 */
export function windowName(window: Pick<UsageWindow, "label" | "kind"> & { model?: string | null }): string {
  const parts = window.label
    .split(/\s*[·:]\s*/u)
    .map((part) => part.trim())
    .filter(Boolean);
  const fromKind = window.kind === undefined ? undefined : KIND_DURATION[window.kind];
  const labelDuration = parts.map(durationOf).find((value) => value !== null) ?? null;
  const duration = fromKind ?? labelDuration;
  if (duration === null) return window.label;
  const model =
    typeof window.model === "string" && window.model.trim() !== ""
      ? modelName(window.model)
      : (parts.filter((part) => durationOf(part) === null).map(modelName).join(" ") || null);
  // A label that only names the window ("Current session") adds nothing to its duration.
  const named = model !== null && fromKind !== undefined && labelDuration === null && window.model == null ? null : model;
  return named === null ? duration : `${named} · ${duration}`;
}

/** When a window resets, relative: "in 45 min", "in 2 h", "in 1 d 16 h"; null when unknown. */
export function resetIn(resetsAt: string | null, now = Date.now()): string | null {
  if (resetsAt === null) return null;
  const ms = new Date(resetsAt).getTime() - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return "now";
  if (ms < HOUR) return `in ${Math.max(1, Math.round(ms / MINUTE))} min`;
  if (ms < DAY) return `in ${Math.round(ms / HOUR)} h`;
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  return hours === 0 ? `in ${days} d` : `in ${days} d ${hours} h`;
}

function sameDay(a: Date, b: Date, timeZone: string | undefined): boolean {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return day.format(a) === day.format(b);
}

/** When a window resets, absolute: "14:00" today, "Sat 14:00" within a week, "24 Dec" later. */
export function resetAt(resetsAt: string | null, now = Date.now(), options: DateOptions = {}): string | null {
  if (resetsAt === null) return null;
  const date = new Date(resetsAt);
  const ms = date.getTime() - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return "now";
  const { locale, timeZone } = options;
  const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", timeZone };
  if (sameDay(date, new Date(now), timeZone)) return date.toLocaleTimeString(locale, time);
  if (ms < 6 * DAY) return date.toLocaleString(locale, { weekday: "short", ...time });
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone });
}

/** "as of 14:05" for a reading that is older than it should be. */
export function asOfText(at: number, options: DateOptions = {}): string {
  return `as of ${new Date(at).toLocaleTimeString(options.locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: options.timeZone,
  })}`;
}

export function ago(at: number, now = Date.now()): string {
  const ms = now - at;
  if (ms < 5_000) return "just now";
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return `${Math.floor(ms / 1000)} s ago`;
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

export function usd(cents: number, whole: boolean): string {
  const amount = cents / 100;
  return `$${whole ? amount.toFixed(0) : amount.toFixed(2)}`;
}

/** Per status: the short reason a ring and a row show, and the note for another host. */
/** "ok" has no text, and a status a newer bb adds falls back to a neutral one. */
const STATUS_TEXT: Partial<Record<UsageStatus, { reason: string; host: string }>> = {
  not_installed: { reason: "Not installed", host: "not installed" },
  unauthenticated: { reason: "Not signed in", host: "not signed in" },
  expired: { reason: "Session expired, sign in again", host: "session expired" },
  error: { reason: "Usage could not be read", host: "usage not read" },
};

export function issueText(issue: HostIssue): string {
  return `${issue.host}: ${STATUS_TEXT[issue.status]?.host ?? "usage not read"}`;
}

/** The short reason a provider has no usage to show. */
export function statusText(provider: Pick<ProviderEntry, "status" | "message">): string {
  if (provider.status === "error" && provider.message) return provider.message;
  return STATUS_TEXT[provider.status]?.reason ?? "Usage not reported";
}
