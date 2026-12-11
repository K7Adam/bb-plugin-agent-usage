import assert from "node:assert/strict";
import test from "node:test";

import { ago, issueText, resetLong, resetShort, shortLabel, statusText, usd } from "../src/app/format.ts";
import type { UsageStatus } from "../src/usage-types.ts";

const NOW = Date.parse("2026-12-11T12:00:00.000Z");
const at = (ms: number) => new Date(NOW + ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test("resetShort counts down in minutes, hours and days", () => {
  assert.equal(resetShort(null, NOW), "—");
  assert.equal(resetShort("not a date", NOW), "—");
  assert.equal(resetShort(at(-1), NOW), "now");
  assert.equal(resetShort(at(0), NOW), "now");
  assert.equal(resetShort(at(30 * 1000), NOW), "1m");
  assert.equal(resetShort(at(59 * MIN), NOW), "59m");
  assert.equal(resetShort(at(HOUR), NOW), "1h");
  assert.equal(resetShort(at(4 * HOUR + 39 * MIN), NOW), "4h 39m");
  assert.equal(resetShort(at(DAY), NOW), "1d");
  assert.equal(resetShort(at(6 * DAY + 11 * HOUR), NOW), "6d 11h");
});

test("resetLong reads like the built-in panel", () => {
  assert.equal(resetLong(null, NOW), null);
  assert.equal(resetLong("not a date", NOW), null);
  assert.equal(resetLong(at(0), NOW), "Resetting now");
  assert.equal(resetLong(at(12 * MIN), NOW), "Resets in 12 min");
  assert.equal(resetLong(at(3 * HOUR), NOW), "Resets in 3 hr");
  assert.equal(resetLong(at(3 * HOUR + 5 * MIN), NOW), "Resets in 3 hr 5 min");
  assert.match(resetLong(at(2 * DAY), NOW) ?? "", /^Resets \S/);
});

test("shortLabel abbreviates durations and puts them first", () => {
  assert.equal(shortLabel("5 hours"), "5h");
  assert.equal(shortLabel("Five-hour limit"), "5h");
  assert.equal(shortLabel("Week"), "7d");
  assert.equal(shortLabel("7 days"), "7d");
  assert.equal(shortLabel("1 day"), "1d");
  assert.equal(shortLabel("Monthly"), "Monthly");
  assert.equal(shortLabel("Opus · 7d"), "7d · Opus");
  assert.equal(shortLabel("Credits"), "Credits");
});

test("usd prints whole or cent amounts", () => {
  assert.equal(usd(1234, true), "$12");
  assert.equal(usd(1234, false), "$12.34");
});

test("ago describes the age of a snapshot", () => {
  assert.equal(ago(NOW - 4_000, NOW), "just now");
  assert.equal(ago(NOW - 42_000, NOW), "42s ago");
  assert.equal(ago(NOW - 5 * MIN, NOW), "5m ago");
  assert.equal(ago(NOW - 3 * HOUR, NOW), "3h ago");
});

test("statusText and issueText cover every status", () => {
  // "something-new" stands for a status a newer bb could report.
  const text = (status: string, message: string | null = null) => statusText({ status: status as UsageStatus, message });
  assert.equal(text("not_installed"), "Not installed on this machine.");
  assert.equal(text("unauthenticated"), "Not signed in.");
  assert.equal(text("expired"), "Session expired — sign in again.");
  assert.equal(text("error"), "Usage could not be read.");
  assert.equal(text("error", "Rate limited"), "Rate limited");
  assert.equal(text("something-new"), "Usage not reported.");
  assert.equal(issueText({ host: "OMEN", status: "not_installed" }), "OMEN: not installed");
  assert.equal(issueText({ host: "OMEN", status: "unauthenticated" }), "OMEN: not signed in");
  assert.equal(issueText({ host: "OMEN", status: "expired" }), "OMEN: session expired");
  assert.equal(issueText({ host: "OMEN", status: "error" }), "OMEN: usage not read");
});

test("shortLabel abbreviates Daily and Weekly labels", () => {
  assert.equal(shortLabel("Daily quota"), "1d");
  assert.equal(shortLabel("Weekly quota"), "7d");
  assert.equal(shortLabel("Weekly"), "7d");
  assert.equal(shortLabel("Gemini Models · Weekly"), "7d · Gemini Models");
  assert.equal(shortLabel("Weekly · Opus"), "7d · Opus");
  assert.equal(shortLabel("1 day"), "1d");
  assert.equal(shortLabel("Weekend promo"), "Weekend promo");
});
