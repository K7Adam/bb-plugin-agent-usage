import assert from "node:assert/strict";
import test from "node:test";

import { chipsOf } from "../src/app/model.ts";
import { alarmTrack, COLORS, iconToneOf, textTone, tone, type ToneConfig } from "../src/app/tone.ts";
import { COLOR_MODES } from "../src/settings-schema.ts";
import { entry } from "./fixtures.ts";

const cfg = (overrides: Partial<ToneConfig> = {}): ToneConfig => ({
  colorMode: "adaptive",
  customColor: "#8b5cf6",
  ...overrides,
});

test("tone: every color mode at ok, warn, critical and exhausted", () => {
  const expected: Record<string, [string, string, string, string]> = {
    adaptive: [COLORS.healthy, COLORS.warning, COLORS.critical, COLORS.critical],
    monochrome: [COLORS.neutral, COLORS.neutral, COLORS.neutral, COLORS.neutral],
    severity: [COLORS.neutral, COLORS.warning, COLORS.critical, COLORS.critical],
    accent: [COLORS.accent, COLORS.warning, COLORS.critical, COLORS.critical],
    custom: ["#123456", COLORS.warning, COLORS.critical, COLORS.critical],
  };
  for (const colorMode of COLOR_MODES) {
    const config = cfg({ colorMode, customColor: "#123456" });
    const levels = (["ok", "warn", "critical", "exhausted"] as const).map((level) => tone(level, config));
    assert.deepEqual(levels, expected[colorMode], colorMode);
  }
});

test("a failed read is muted in every color mode", () => {
  for (const colorMode of COLOR_MODES) {
    assert.equal(tone("failed", cfg({ colorMode })), COLORS.muted, colorMode);
    assert.equal(textTone("failed", { colorMode }), COLORS.muted, colorMode);
  }
});

test("percent text uses the readable *-text tokens or the foreground", () => {
  assert.equal(textTone("ok", { colorMode: "adaptive" }), COLORS.neutral);
  assert.equal(textTone("warn", { colorMode: "adaptive" }), "var(--warning-text)");
  assert.equal(textTone("critical", { colorMode: "accent" }), "var(--destructive-text)");
  assert.equal(textTone("exhausted", { colorMode: "monochrome" }), COLORS.neutral);
});

test("only bb theme tokens: no hard-coded colors in the palette", () => {
  for (const [name, value] of Object.entries(COLORS)) {
    assert.doesNotMatch(value, /#|rgb\(|hsl\(|oklch\(/, name);
    assert.match(value, /var\(--/, name);
  }
});

test("alarmTrack marks critical and exhausted rings unless monochrome", () => {
  assert.equal(alarmTrack("exhausted", { colorMode: "adaptive" }), true);
  assert.equal(alarmTrack("critical", { colorMode: "severity" }), true);
  assert.equal(alarmTrack("warn", { colorMode: "adaptive" }), false);
  assert.equal(alarmTrack("failed", { colorMode: "adaptive" }), false);
  assert.equal(alarmTrack("exhausted", { colorMode: "monochrome" }), false);
});

test("iconToneOf follows the ring mode on auto", () => {
  assert.equal(iconToneOf({ iconTone: "auto", colorMode: "monochrome" }), "mono");
  assert.equal(iconToneOf({ iconTone: "auto", colorMode: "adaptive" }), "color");
  assert.equal(iconToneOf({ iconTone: "ring", colorMode: "monochrome" }), "ring");
});

test("chipsOf keeps failures and providers with a ring window, minus filtered ones", () => {
  const ok = entry({ windows: [{ label: "Weekly", usedPercent: 1, resetsAt: null }] });
  const empty = entry({ key: "b", providerId: "codex" });
  const failed = entry({ key: "c", providerId: "claude-code", status: "expired" });
  const all = [ok, empty, failed];
  assert.deepEqual(chipsOf(all, { headlineMode: "tightest", providers: null }), [ok, failed]);
  assert.deepEqual(chipsOf(all, { headlineMode: "weekly", providers: new Set(["claude-code"]) }), [failed]);
});
