import assert from "node:assert/strict";
import test from "node:test";

import {
  levelOf,
  orderByUrgency,
  remaining,
  ringState,
  ringValueText,
  ringWindow,
  staleAfterMs,
  windowRowText,
  type RingContext,
  type RingState,
} from "../src/app/ring.ts";
import { entry } from "./fixtures.ts";

const NOW = Date.parse("2026-12-11T12:00:00.000Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(NOW + ms).toISOString();
const UTC = { locale: "en-GB", timeZone: "UTC" };

const context = (overrides: Partial<RingContext> = {}): RingContext => ({
  warnBelow: 20,
  critBelow: 5,
  headlineMode: "tightest",
  minutes: 5,
  ...overrides,
});

test("remaining rounds and clamps the share left", () => {
  assert.equal(remaining({ usedPercent: 33.4 }), 67);
  assert.equal(remaining({ usedPercent: 120 }), 0);
  assert.equal(remaining({ usedPercent: -5 }), 100);
});

test("ringWindow: the tightest window drives the ring by default", () => {
  const session = { label: "Current session", kind: "five-hour", usedPercent: 40, resetsAt: at(2 * HOUR) };
  const weekly = { label: "Weekly limit", kind: "weekly", usedPercent: 70, resetsAt: at(3 * DAY) };
  const fable = { label: "Fable", kind: "weekly", model: "fable", usedPercent: 97, resetsAt: at(2 * DAY) };
  const provider = entry({ windows: [session, weekly, fable] });
  assert.equal(ringWindow(provider), fable);
  assert.equal(ringWindow(provider, "weekly"), weekly);
  assert.equal(ringWindow(provider, "first"), session);
  assert.equal(ringWindow(entry()), null);
});

test("ringWindow: on a tie the window that resets later wins", () => {
  const soon = { label: "5h", usedPercent: 90, resetsAt: at(HOUR) };
  const late = { label: "Weekly", usedPercent: 90, resetsAt: at(4 * DAY) };
  assert.equal(ringWindow(entry({ windows: [soon, late] })), late);
  assert.equal(ringWindow(entry({ windows: [late, soon] })), late);
});

test("ringWindow weekly prefers the reported kind over a label match", () => {
  const biWeekly = { label: "Bi-weekly credits", usedPercent: 10, resetsAt: null, kind: "custom" };
  const weekly = { label: "Quota B", usedPercent: 60, resetsAt: null, kind: "weekly" };
  assert.equal(ringWindow(entry({ windows: [biWeekly, weekly] }), "weekly"), weekly);
  const labelled = { label: "Weekly quota", usedPercent: 60, resetsAt: null };
  const daily = { label: "Daily quota", usedPercent: 1, resetsAt: null };
  assert.equal(ringWindow(entry({ windows: [daily, labelled] }), "weekly"), labelled);
});

test("levelOf: warn and critical below the configured share left, exhausted at 0", () => {
  const thresholds = { warnBelow: 20, critBelow: 5 };
  assert.equal(levelOf(21, thresholds), "ok");
  assert.equal(levelOf(20, thresholds), "warn");
  assert.equal(levelOf(5, thresholds), "critical");
  assert.equal(levelOf(1, thresholds), "critical");
  assert.equal(levelOf(0, thresholds), "exhausted");
  assert.equal(levelOf(1, { warnBelow: 0, critBelow: 0 }), "ok");
});

test("staleAfterMs: two refresh intervals, at least 10 minutes", () => {
  assert.equal(staleAfterMs(0), 10 * MIN);
  assert.equal(staleAfterMs(2), 10 * MIN);
  assert.equal(staleAfterMs(15), 30 * MIN);
});

test("ringState: ok, failed and stale readings", () => {
  const provider = entry({ windows: [{ label: "Weekly", usedPercent: 63, resetsAt: at(2 * HOUR) }], observedAt: NOW - MIN });
  const fresh = ringState(provider, { fetchedAt: NOW, stale: false }, context(), NOW);
  assert.deepEqual([fresh.level, fresh.left, fresh.asOf], ["ok", 37, null]);

  const failed = ringState(entry({ status: "unauthenticated" }), null, context(), NOW);
  assert.deepEqual([failed.level, failed.reason, failed.window], ["failed", "Not signed in", null]);

  const old = ringState({ ...provider, observedAt: NOW - 11 * MIN }, { fetchedAt: NOW, stale: false }, context(), NOW);
  assert.equal(old.asOf, NOW - 11 * MIN);

  const refreshFailed = ringState({ ...provider, refreshError: "timeout" }, { fetchedAt: NOW, stale: false }, context(), NOW);
  assert.equal(refreshFailed.asOf, NOW - MIN);

  const pollFailed = ringState({ ...provider, observedAt: null }, { fetchedAt: NOW - 2 * MIN, stale: true }, context(), NOW);
  assert.equal(pollFailed.asOf, NOW - 2 * MIN);
});

const ring = (level: RingState["level"], left: number): RingState => ({
  level,
  left,
  window: level === "failed" ? null : { label: "Weekly", usedPercent: 100 - left, resetsAt: null },
  reason: level === "failed" ? "Not signed in" : null,
  asOf: null,
});

test("orderByUrgency: focus first, then the most urgent, failures last", () => {
  const entries = [
    { providerId: "a", ring: ring("ok", 80) },
    { providerId: "b", ring: ring("failed", 0) },
    { providerId: "c", ring: ring("warn", 15) },
    { providerId: "d", ring: ring("exhausted", 0) },
    { providerId: "e", ring: ring("ok", 40) },
    { providerId: "f", ring: ring("critical", 3) },
  ];
  assert.deepEqual(orderByUrgency(entries, null).map((e) => e.providerId), ["d", "f", "c", "e", "a", "b"]);
  assert.deepEqual(orderByUrgency(entries, "b").map((e) => e.providerId), ["b", "d", "f", "c", "e", "a"]);
});

test("ringValueText: what a meter and the trigger say", () => {
  const one = entry({ windows: [{ label: "Weekly", usedPercent: 63, resetsAt: at(2 * HOUR) }] });
  assert.equal(ringValueText("Claude", one, ringState(one, null, context(), NOW), NOW), "Claude, 37% left, resets in 2 h");

  const fable = { label: "Fable", kind: "weekly", model: "fable", usedPercent: 97, resetsAt: at(2 * DAY) };
  const two = entry({ windows: [{ label: "Current session", kind: "five-hour", usedPercent: 10, resetsAt: null }, fable] });
  assert.equal(
    ringValueText("Claude", two, ringState(two, null, context(), NOW), NOW),
    "Claude, Fable 7d, 3% left, resets in 2 d",
  );

  const used = entry({ windows: [{ label: "Daily", usedPercent: 100, resetsAt: at(30 * MIN) }] });
  assert.equal(ringValueText("Devin", used, ringState(used, null, context(), NOW), NOW), "Devin, used up, 0% left, resets in 30 min");

  const failed = entry({ status: "expired" });
  assert.equal(
    ringValueText("Codex", failed, ringState(failed, null, context(), NOW), NOW),
    "Codex, session expired, sign in again",
  );

  const stale = entry({ windows: [{ label: "Weekly", usedPercent: 50, resetsAt: null }], observedAt: Date.parse("2026-12-11T11:00:00Z") });
  assert.equal(
    ringValueText("Claude", stale, ringState(stale, null, context(), NOW), NOW, UTC),
    "Claude, 50% left, as of 11:00",
  );
});

test("windowRowText: one row of the details list", () => {
  const sat = Date.parse("2026-12-12T14:00:00Z");
  assert.equal(
    windowRowText({ label: "Fable", kind: "weekly", model: "fable", usedPercent: 97, resetsAt: new Date(sat).toISOString() }, NOW, UTC),
    "Fable · 7d · 3% left · resets Sat 14:00",
  );
  assert.equal(windowRowText({ label: "Daily quota", usedPercent: 20, resetsAt: null }, NOW, UTC), "1d · 80% left · no reset time");
});
