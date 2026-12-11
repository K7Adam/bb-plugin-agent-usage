import assert from "node:assert/strict";
import test from "node:test";

import { ago, asOfText, issueText, resetAt, resetIn, statusText, usd, windowName } from "../src/app/format.ts";
import type { UsageStatus } from "../src/usage-types.ts";

const NOW = Date.parse("2026-12-11T12:00:00.000Z"); // a Friday
const at = (ms: number) => new Date(NOW + ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const UTC = { locale: "en-GB", timeZone: "UTC" };

test("resetIn counts down in minutes, hours and days", () => {
  assert.equal(resetIn(null, NOW), null);
  assert.equal(resetIn("not a date", NOW), null);
  assert.equal(resetIn(at(-1), NOW), "now");
  assert.equal(resetIn(at(0), NOW), "now");
  assert.equal(resetIn(at(30 * 1000), NOW), "in 1 min");
  assert.equal(resetIn(at(45 * MIN), NOW), "in 45 min");
  assert.equal(resetIn(at(2 * HOUR), NOW), "in 2 h");
  assert.equal(resetIn(at(DAY), NOW), "in 1 d");
  assert.equal(resetIn(at(DAY + 16 * HOUR), NOW), "in 1 d 16 h");
});

test("resetAt: time today, weekday within a week, date later", () => {
  assert.equal(resetAt(null, NOW, UTC), null);
  assert.equal(resetAt(at(-1), NOW, UTC), "now");
  assert.equal(resetAt(at(2 * HOUR), NOW, UTC), "14:00");
  assert.equal(resetAt(at(DAY + 2 * HOUR), NOW, UTC), "Sat 14:00");
  assert.equal(resetAt(at(13 * DAY), NOW, UTC), "24 Dec");
});

test("asOfText and ago describe the age of a reading", () => {
  assert.equal(asOfText(NOW - 2 * HOUR, UTC), "as of 10:00");
  assert.equal(ago(NOW - 4_000, NOW), "just now");
  assert.equal(ago(NOW - 42_000, NOW), "42 s ago");
  assert.equal(ago(NOW - 5 * MIN, NOW), "5 min ago");
  assert.equal(ago(NOW - 3 * HOUR, NOW), "3 h ago");
});

test("windowName: the model, then the duration, like bb's usage card", () => {
  assert.equal(windowName({ label: "Fable", kind: "weekly", model: "fable" }), "Fable · 7d");
  assert.equal(windowName({ label: "Current session", kind: "five-hour" }), "5h");
  assert.equal(windowName({ label: "Weekly limit", kind: "weekly" }), "7d");
  assert.equal(windowName({ label: "Weekly · Opus" }), "Opus · 7d");
  assert.equal(windowName({ label: "Gemini Models · Weekly" }), "Gemini · 7d");
  assert.equal(windowName({ label: "5 hours" }), "5h");
  assert.equal(windowName({ label: "Daily quota" }), "1d");
  assert.equal(windowName({ label: "7 days" }), "7d");
  assert.equal(windowName({ label: "Monthly" }), "Monthly");
  assert.equal(windowName({ label: "Credits" }), "Credits");
  assert.equal(windowName({ label: "Weekend promo" }), "Weekend promo");
});

test("usd prints whole or cent amounts", () => {
  assert.equal(usd(1234, true), "$12");
  assert.equal(usd(1234, false), "$12.34");
});

test("statusText and issueText cover every status", () => {
  // "something-new" stands for a status a newer bb could report.
  const text = (status: string, message: string | null = null) => statusText({ status: status as UsageStatus, message });
  assert.equal(text("not_installed"), "Not installed");
  assert.equal(text("unauthenticated"), "Not signed in");
  assert.equal(text("expired"), "Session expired, sign in again");
  assert.equal(text("error"), "Usage could not be read");
  assert.equal(text("error", "Rate limited"), "Rate limited");
  assert.equal(text("something-new"), "Usage not reported");
  assert.equal(issueText({ host: "OMEN", status: "not_installed" }), "OMEN: not installed");
  assert.equal(issueText({ host: "OMEN", status: "unauthenticated" }), "OMEN: not signed in");
  assert.equal(issueText({ host: "OMEN", status: "expired" }), "OMEN: session expired");
  assert.equal(issueText({ host: "OMEN", status: "error" }), "OMEN: usage not read");
});
