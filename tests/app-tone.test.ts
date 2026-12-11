import assert from "node:assert/strict";
import test from "node:test";

import { chipsOf, headline, providerTabs, remaining } from "../src/app/model.ts";
import { COLORS, iconToneOf, severity, tone, usedTone, type ToneConfig } from "../src/app/tone.ts";
import { COLOR_MODES } from "../src/settings-schema.ts";
import { entry } from "./fixtures.ts";

const cfg = (overrides: Partial<ToneConfig> = {}): ToneConfig => ({
  colorMode: "adaptive",
  warnBelow: 20,
  critBelow: 5,
  customColor: "#8b5cf6",
  ...overrides,
});

test("tone: every color mode at ok, warn and critical", () => {
  const expected: Record<string, [string, string, string]> = {
    adaptive: [COLORS.healthy, COLORS.warning, COLORS.critical],
    monochrome: [COLORS.neutral, COLORS.neutral, COLORS.neutral],
    severity: [COLORS.neutral, COLORS.warning, COLORS.critical],
    accent: [COLORS.accent, COLORS.warning, COLORS.critical],
    custom: ["#123456", COLORS.warning, COLORS.critical],
  };
  for (const colorMode of COLOR_MODES) {
    const config = cfg({ colorMode, customColor: "#123456" });
    assert.deepEqual([tone(50, config), tone(20, config), tone(5, config)], expected[colorMode], colorMode);
  }
});

test("usedTone colors bars by the remaining share", () => {
  assert.equal(usedTone(50, cfg()), COLORS.accent);
  assert.equal(usedTone(80, cfg()), COLORS.warning);
  assert.equal(usedTone(95, cfg()), COLORS.critical);
  assert.equal(usedTone(50, cfg({ colorMode: "custom", customColor: "#abc" })), "#abc");
  assert.equal(usedTone(50, cfg({ colorMode: "monochrome" })), "var(--foreground, #fafafa)");
});

test("iconToneOf follows the ring mode on auto", () => {
  assert.equal(iconToneOf({ iconTone: "auto", colorMode: "monochrome" }), "mono");
  assert.equal(iconToneOf({ iconTone: "auto", colorMode: "adaptive" }), "color");
  assert.equal(iconToneOf({ iconTone: "ring", colorMode: "monochrome" }), "ring");
});

test("severity marks a provider by its fullest window", () => {
  const window = (usedPercent: number) => ({ label: "Weekly", usedPercent, resetsAt: null });
  assert.equal(severity(entry({ windows: [window(50), window(79)] })), null);
  assert.equal(severity(entry({ windows: [window(50), window(80)] })), "warning");
  assert.equal(severity(entry({ windows: [window(95)] })), "critical");
  assert.equal(severity(entry({ status: "error", windows: [window(99)] })), null);
});

test("remaining rounds and clamps the share left", () => {
  assert.equal(remaining({ label: "x", usedPercent: 33.4, resetsAt: null }), 67);
  assert.equal(remaining({ label: "x", usedPercent: 120, resetsAt: null }), 0);
  assert.equal(remaining({ label: "x", usedPercent: -5, resetsAt: null }), 100);
});

test("headline picks the weekly, the tightest or the first window", () => {
  const daily = { label: "Daily quota", usedPercent: 90, resetsAt: null };
  const weekly = { label: "Weekly quota", usedPercent: 40, resetsAt: null };
  const provider = entry({ windows: [daily, weekly] });
  assert.equal(headline(provider, "weekly"), weekly);
  assert.equal(headline(provider, "tightest"), daily);
  assert.equal(headline(provider, "first"), daily);
  assert.equal(headline(entry({ windows: [daily] }), "weekly"), daily);
  assert.equal(headline(entry(), "weekly"), null);
});

test("chipsOf keeps failures and providers with a headline, minus filtered ones", () => {
  const ok = entry({ windows: [{ label: "Weekly", usedPercent: 1, resetsAt: null }] });
  const empty = entry({ key: "b", providerId: "codex" });
  const failed = entry({ key: "c", providerId: "claude-code", status: "expired" });
  const all = [ok, empty, failed];
  assert.deepEqual(chipsOf(all, { headlineMode: "weekly", providers: null }), [ok, failed]);
  assert.deepEqual(chipsOf(all, { headlineMode: "weekly", providers: new Set(["claude-code"]) }), [failed]);
});

test("providerTabs: one tab per provider with its worst severity", () => {
  const window = (usedPercent: number) => [{ label: "Weekly", usedPercent, resetsAt: null }];
  const tabs = providerTabs([
    entry({ key: "a", windows: window(10) }),
    entry({ key: "b", providerId: "codex", displayName: "Codex", windows: window(85) }),
    entry({ key: "c", hostId: "host_2", windows: window(97) }),
  ]);
  assert.deepEqual(
    tabs.map((tab) => [tab.providerId, tab.severity]),
    [
      ["devin-cli", "critical"],
      ["codex", "warning"],
    ],
  );
});
