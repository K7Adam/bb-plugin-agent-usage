import assert from "node:assert/strict";
import test from "node:test";

import { orderHeaderRings, registerHeaderUsageSlot } from "../src/header-order.ts";

const ring = (providerId: string, left: number, failed = false) => ({ providerId, left, failed });
// alphabetical, as the pill lists them
const rings = [ring("acp-opencode", 99), ring("acp-antigravity", 96), ring("claude-code", 61), ring("codex", 82), ring("devin-cli", 59)];
const ids = (list: readonly { providerId: string }[]) => list.map((r) => r.providerId);

// 05.11.2026: in an Antigravity thread the phone header showed Devin, Claude
// and Codex, and Antigravity sat hidden in "+2".
test("on a phone the thread's provider comes first even when it has the most quota left", () => {
  const { shown, hidden } = orderHeaderRings(rings, { currentProviderId: "acp-antigravity", compact: true, limit: 3 });
  assert.deepEqual(ids(shown), ["acp-antigravity", "devin-cli", "claude-code"]);
  assert.equal(hidden, 2);
});

test("on a phone without a known thread provider the tightest come first", () => {
  const { shown, hidden } = orderHeaderRings(rings, { currentProviderId: null, compact: true, limit: 3 });
  assert.deepEqual(ids(shown), ["devin-cli", "claude-code", "codex"]);
  assert.equal(hidden, 2);
});

test("on a desktop the thread's provider leads and the rest keep their order", () => {
  const { shown, hidden } = orderHeaderRings(rings, { currentProviderId: "codex", compact: false, limit: 3 });
  assert.deepEqual(ids(shown), ["codex", "acp-opencode", "acp-antigravity", "claude-code", "devin-cli"]);
  assert.equal(hidden, 0);
});

test("a failing thread provider still comes first, failures elsewhere go last", () => {
  const list = [ring("claude-code", 0, true), ring("codex", 82), ring("devin-cli", 10, true), ring("acp-opencode", 99)];
  const { shown } = orderHeaderRings(list, { currentProviderId: "claude-code", compact: true, limit: 3 });
  assert.deepEqual(ids(shown), ["claude-code", "codex", "acp-opencode"]);
});

test("several accounts of the thread's provider all lead", () => {
  const list = [ring("codex", 82), ring("claude-code", 61), ring("claude-code", 20), ring("devin-cli", 5)];
  const { shown } = orderHeaderRings(list, { currentProviderId: "claude-code", compact: true, limit: 3 });
  assert.deepEqual(ids(shown), ["claude-code", "claude-code", "devin-cli"]);
});

test("a thread provider that reports no usage changes nothing", () => {
  const { shown } = orderHeaderRings(rings, { currentProviderId: "acp-hermes-agent", compact: true, limit: 3 });
  assert.deepEqual(ids(shown), ["devin-cli", "claude-code", "codex"]);
});

test("does not mutate its input", () => {
  const before = JSON.stringify(rings);
  orderHeaderRings(rings, { currentProviderId: "codex", compact: true, limit: 3 });
  assert.equal(JSON.stringify(rings), before);
});

test("registerHeaderUsageSlot uses experimental_threadHeaderAction when present", () => {
  const legacyCalls: Array<{ thisObj: unknown; registration: unknown }> = [];
  const modernCalls: unknown[] = [];
  const legacy = { id: "usage", title: "Provider usage", component: () => null };
  const modern = { id: "usage", title: "Provider usage", group: "usage" };
  const slots = {
    experimental_threadHeaderAction(registration: unknown) {
      legacyCalls.push({ thisObj: this, registration });
    },
    experimental_threadContextSegment(registration: unknown) {
      modernCalls.push(registration);
    },
  };

  const result = registerHeaderUsageSlot(slots, legacy, modern);
  assert.equal(result, "legacy");
  assert.equal(legacyCalls.length, 1);
  assert.equal(legacyCalls[0]?.thisObj, slots);
  assert.equal(legacyCalls[0]?.registration, legacy);
  assert.equal(modernCalls.length, 0);
});

test("registerHeaderUsageSlot falls back to the context segment when the legacy slot is absent", () => {
  const modernCalls: Array<{ thisObj: unknown; registration: unknown }> = [];
  const legacy = { id: "usage", title: "Provider usage", component: () => null };
  const modern = { id: "usage", title: "Provider usage", group: "usage" };
  const slots = {
    experimental_threadContextSegment(registration: unknown) {
      modernCalls.push({ thisObj: this, registration });
    },
  };

  const result = registerHeaderUsageSlot(slots, legacy, modern);
  assert.equal(result, "segment");
  assert.equal(modernCalls.length, 1);
  assert.equal(modernCalls[0]?.thisObj, slots);
  assert.equal(modernCalls[0]?.registration, modern);
});

test("registerHeaderUsageSlot registers nothing on a bb with neither slot", () => {
  const legacy = { id: "usage", title: "Provider usage", component: () => null };
  assert.equal(registerHeaderUsageSlot({}, legacy, { id: "usage" }), "none");
});
