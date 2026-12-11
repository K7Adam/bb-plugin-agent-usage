import assert from "node:assert/strict";
import test from "node:test";

import { fallbackLayout, parseOverlayConfig, parseProviderFilter, toggleProvider } from "../src/app/overlay-config.ts";
import { config } from "./fixtures.ts";

test("empty settings give the schema defaults", () => {
  const parsed = config();
  assert.deepEqual(
    { ...parsed, providers: parsed.providers },
    {
      enabled: true,
      minutes: 2,
      position: "bottom-right",
      orientation: "horizontal",
      size: "comfortable",
      colorMode: "adaptive",
      customColor: "#8b5cf6",
      iconMode: "icon",
      iconTone: "auto",
      showPercent: false,
      headlineMode: "weekly",
      warnBelow: 20,
      critBelow: 5,
      opacity: 100,
      providers: null,
      pulseCritical: false,
      mobileCompact: true,
      dock: null,
      form: "desktop",
      placement: "floating",
    },
  );
  assert.equal(parseOverlayConfig(null, { dock: "", position: "" }, "mobile").placement, "header");
});

test("unknown options fall back to their defaults", () => {
  const parsed = config({ overlaySize: "huge", overlayColorMode: 3, overlayHeadline: "daily", overlayIconTone: null });
  assert.equal(parsed.size, "comfortable");
  assert.equal(parsed.colorMode, "adaptive");
  assert.equal(parsed.headlineMode, "weekly");
  assert.equal(parsed.iconTone, "auto");
  assert.equal(parseOverlayConfig({}, { dock: "", position: "middle" }, "desktop").position, "bottom-right");
});

test("custom color must be a hex color", () => {
  assert.equal(config({ overlayCustomColor: "#ABCDEF" }).customColor, "#ABCDEF");
  assert.equal(config({ overlayCustomColor: "red" }).customColor, "#8b5cf6");
  assert.equal(config({ overlayCustomColor: "#12" }).customColor, "#8b5cf6");
  // 5 and 7 hex digits are not CSS colors and would render no ring
  assert.equal(config({ overlayCustomColor: "#1234567" }).customColor, "#8b5cf6");
  assert.equal(config({ overlayCustomColor: "#12345" }).customColor, "#8b5cf6");
});

test("opacity is clamped to 20..100", () => {
  assert.equal(config({ overlayOpacity: "55" }).opacity, 55);
  assert.equal(config({ overlayOpacity: "5" }).opacity, 20);
  assert.equal(config({ overlayOpacity: "500" }).opacity, 100);
  assert.equal(config({ overlayOpacity: "x" }).opacity, 100);
});

test("refresh minutes: a number, 0 for manual, never negative, the default when unreadable", () => {
  assert.equal(config({ overlayRefreshMinutes: 5 }).minutes, 5);
  assert.equal(config({ overlayRefreshMinutes: 0 }).minutes, 0);
  assert.equal(config({ overlayRefreshMinutes: -3 }).minutes, 0);
  assert.equal(config({ overlayRefreshMinutes: "x" }).minutes, 2);
});

test("custom thresholds are read", () => {
  const parsed = config({ overlayWarnBelow: 30, overlayCritBelow: 10 });
  assert.equal(parsed.warnBelow, 30);
  assert.equal(parsed.critBelow, 10);
});

test("providers CSV becomes a set, empty means all", () => {
  assert.equal(parseProviderFilter(""), null);
  assert.equal(parseProviderFilter("  "), null);
  assert.equal(parseProviderFilter(undefined), null);
  assert.deepEqual([...(parseProviderFilter(" codex, ,devin-cli ") ?? [])], ["codex", "devin-cli"]);
});

test("a stored dock overrides the preset", () => {
  const parsed = parseOverlayConfig({}, { dock: "right:0.62", position: "top-left" }, "desktop");
  assert.deepEqual(parsed.dock, { edge: "right", t: 0.62 });
  assert.equal(parsed.position, "top-left");
});

test("disabled usage turns every placement off", () => {
  assert.equal(config({ overlayEnabled: false }).placement, "off");
  assert.equal(config({ overlayPlacementDesktop: "header" }).placement, "header");
});

test("fallbackLayout seeds a device from the synced settings", () => {
  assert.deepEqual(fallbackLayout(undefined), { dock: "", position: "bottom-right" });
  assert.deepEqual(fallbackLayout({ overlayDock: "left:0.5", overlayPosition: "top-left" }), {
    dock: "left:0.5",
    position: "top-left",
  });
});

test("toggleProvider writes the visible ids, empty when all are on", () => {
  const all = ["claude-code", "codex", "devin-cli"];
  assert.equal(toggleProvider(null, all, "codex"), "claude-code,devin-cli");
  assert.equal(toggleProvider(new Set(["claude-code", "devin-cli"]), all, "codex"), "");
});

test("thresholds of 0 are valid and every threshold is clamped to 0..100", () => {
  const zero = config({ overlayWarnBelow: 0, overlayCritBelow: 0 });
  assert.equal(zero.warnBelow, 0);
  assert.equal(zero.critBelow, 0);
  assert.equal(config({ overlayWarnBelow: -5 }).warnBelow, 0);
  assert.equal(config({ overlayWarnBelow: 150 }).warnBelow, 100);
  assert.equal(config({ overlayWarnBelow: "x" }).warnBelow, 20);
  assert.equal(config({ overlayCritBelow: Number.NaN }).critBelow, 5);
});

test("the refresh interval stays within 1 minute and 1 day, 0 keeps polling off", () => {
  assert.equal(config({ overlayRefreshMinutes: 99_999 }).minutes, 1440);
  assert.equal(config({ overlayRefreshMinutes: 0.01 }).minutes, 1);
  assert.equal(config({ overlayRefreshMinutes: 0 }).minutes, 0);
  assert.equal(config({ overlayRefreshMinutes: 2.5 }).minutes, 2.5);
});

test("toggleProvider ignores ids of providers that are no longer installed", () => {
  const all = ["a", "b", "c"];
  // 'x' is stale: turning b on must not count it and show c, which is off.
  assert.equal(toggleProvider(new Set(["a", "x"]), all, "b"), "a,b");
  // Turning a off must not leave only the stale id, which would hide everything.
  assert.equal(toggleProvider(new Set(["a", "x"]), all, "a"), "");
  assert.equal(toggleProvider(new Set(["a", "b", "x"]), all, "c"), "");
});
