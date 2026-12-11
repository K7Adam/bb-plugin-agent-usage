import assert from "node:assert/strict";
import test from "node:test";

import { moveAnnouncement, nudgeDock, presetDock } from "../src/app/keyboard-dock.ts";
import {
  dockStyle,
  dropdownPosition,
  popupArea,
  popupPosition,
  positionStyle,
  previewDockAnchor,
  settleStyle,
  transitionFor,
  type Box,
} from "../src/app/placement.ts";
import { summarizeRings, summaryLabel } from "../src/app/summary.ts";
import { fullViewport, SPRING_EASE } from "../src/overlay-math.ts";
import { config, entry, window } from "./fixtures.ts";

const vp = fullViewport(1000, 800);

function box(left: number, top: number, width: number, height: number): Box {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

test("transitionFor: none with reduced motion, spring on a drop, glide otherwise", () => {
  assert.equal(transitionFor({ reducedMotion: true, spring: 300 }), "none");
  assert.equal(transitionFor({ spring: 300 }), `left 300ms ${SPRING_EASE}, top 300ms ${SPRING_EASE}, transform 300ms ${SPRING_EASE}`);
  assert.equal(transitionFor({}), "left .25s ease-out, top .25s ease-out, transform .25s ease-out");
});

test("dockStyle and positionStyle keep the pill inside the safe area", () => {
  const right = dockStyle({ edge: "right", t: 0.5 }, vp);
  assert.match(String(right.left), /^min\(\d+(\.\d+)?px, calc\(1000px - env\(safe-area-inset-right\)\)\)$/);
  assert.equal(right.position, "fixed");
  const bottomRight = positionStyle("bottom-right", vp, { reducedMotion: true });
  assert.match(String(bottomRight.top), /calc\(800px - env\(safe-area-inset-bottom\)\)/);
  assert.equal(bottomRight.transition, "none");
  assert.match(String(positionStyle("top-left", vp).left), /^max\(/);
});

test("popupPosition for each dock edge", () => {
  const popup = { width: 300, height: 200 };
  const pill = box(400, 380, 100, 40);
  const at = (edge: "left" | "right" | "top" | "bottom") =>
    popupPosition(pill, popup, { dock: { edge, t: 0.5 }, position: "bottom-right" }, vp);
  assert.deepEqual(at("left"), { left: 508, top: 300 });
  assert.deepEqual(at("right"), { left: 92, top: 300 });
  assert.deepEqual(at("top"), { left: 300, top: 428 });
  assert.deepEqual(at("bottom"), { left: 300, top: 172 });
});

test("popupPosition for presets aligns to the anchored corner", () => {
  const popup = { width: 300, height: 200 };
  assert.deepEqual(popupPosition(box(880, 740, 100, 40), popup, { dock: null, position: "bottom-right" }, vp), {
    left: 680,
    top: 532,
  });
  assert.deepEqual(popupPosition(box(20, 20, 100, 40), popup, { dock: null, position: "top-left" }, vp), {
    left: 20,
    top: 68,
  });
  assert.deepEqual(popupPosition(box(450, 20, 100, 40), popup, { dock: null, position: "top-center" }, vp), {
    left: 350,
    top: 68,
  });
});

test("popupPosition clamps into a keyboard-shrunk viewport", () => {
  const keyboard = { w: 400, h: 300, offX: 0, offY: 100 };
  const position = popupPosition(box(300, 360, 80, 30), { width: 300, height: 260 }, { dock: null, position: "bottom-right" }, keyboard);
  assert.deepEqual(position, { left: 80, top: 108 });
});

test("popupArea opens beside a docked pill and away from a preset's edge", () => {
  const at = (edge: "left" | "right" | "top" | "bottom") => popupArea({ dock: { edge, t: 0.5 }, position: "bottom-right" });
  assert.deepEqual([at("left"), at("right"), at("top"), at("bottom")], ["inline-end", "inline-start", "block-end", "block-start"]);
  assert.equal(popupArea({ dock: null, position: "bottom-right" }), "block-start span-inline-start");
  assert.equal(popupArea({ dock: null, position: "top-left" }), "block-end span-inline-end");
  assert.equal(popupArea({ dock: null, position: "top-center" }), "block-end span-all");
});

test("dropdownPosition: below and right-aligned, above when there is no room", () => {
  const popover = { width: 300, height: 200 };
  assert.deepEqual(dropdownPosition(box(800, 10, 60, 28), popover, vp), { left: 560, top: 44 });
  assert.deepEqual(dropdownPosition(box(800, 700, 60, 28), popover, vp), { left: 560, top: 494 });
  assert.deepEqual(dropdownPosition(box(800, 700, 60, 28), popover, vp, "above"), { left: 560, top: 494 });
  assert.deepEqual(dropdownPosition(box(800, 100, 60, 28), popover, vp, "above"), { left: 560, top: 134 });
  // Clamped into the visible box on a narrow screen.
  assert.deepEqual(dropdownPosition(box(10, 10, 60, 28), popover, fullViewport(390, 700)), { left: 8, top: 44 });
});

test("previewDockAnchor draws a dragged dock at its edge", () => {
  assert.deepEqual(previewDockAnchor({ edge: "bottom", t: 0.25 }), { left: "25%", bottom: "6%", transform: "translateX(-50%)" });
  assert.equal(previewDockAnchor(null), null);
});

test("nudgeDock moves along the edge and switches across it", () => {
  const dock = { edge: "bottom" as const, t: 0.5 };
  assert.equal(nudgeDock(dock, "ArrowLeft", false, "horizontal"), "bottom:0.4700");
  assert.equal(nudgeDock(dock, "ArrowRight", true, "horizontal"), "bottom:0.6000");
  assert.equal(nudgeDock(dock, "ArrowUp", false, "horizontal"), "top:0.5000");
  assert.equal(nudgeDock(dock, "ArrowDown", false, "horizontal"), "bottom:0.5000");
  assert.equal(nudgeDock({ edge: "left", t: 0.02 }, "ArrowUp", true, "vertical"), "left:0.0300");
  assert.equal(nudgeDock({ edge: "left", t: 0.96 }, "ArrowDown", false, "vertical"), "left:0.9700");
  assert.equal(nudgeDock({ edge: "left", t: 0.5 }, "ArrowRight", false, "vertical"), "right:0.5000");
  assert.equal(nudgeDock(dock, "Enter", false, "horizontal"), null);
});

test("presetDock gives a preset pill the dock it sits at, so the arrows can move it", () => {
  assert.deepEqual(presetDock("bottom-right", "horizontal", 0.9), { edge: "bottom", t: 0.9 });
  assert.deepEqual(presetDock("top-left", "horizontal", 0.1), { edge: "top", t: 0.1 });
  assert.deepEqual(presetDock("top-left", "vertical", 0.1), { edge: "left", t: 0.1 });
  assert.deepEqual(presetDock("bottom-right", "vertical", 1.2), { edge: "right", t: 0.97 });
});

test("moveAnnouncement says where a keyboard move took the pill", () => {
  const dock = { edge: "bottom" as const, t: 0.5 };
  assert.equal(moveAnnouncement(dock, "top:0.5000", "ArrowUp"), "Usage pill docked top");
  assert.equal(moveAnnouncement(dock, "bottom:0.4700", "ArrowLeft"), "Usage pill moved left");
  assert.equal(moveAnnouncement({ edge: "bottom", t: 0.97 }, "bottom:0.9700", "ArrowRight"), "Usage pill is at the end of the bottom edge");
  assert.equal(moveAnnouncement({ edge: "left", t: 0.03 }, "left:0.0300", "ArrowUp"), "Usage pill is at the start of the left edge");
});

const snapshotOf = (...providers: ReturnType<typeof entry>[]) => ({ providers, fetchedAt: 0, error: null, stale: false });

test("summarizeRings: the provider in focus leads, a compact display folds the rest into +n", () => {
  const snapshot = snapshotOf(
    entry({ key: "a", providerId: "claude-code", displayName: "Claude", windows: [window("Weekly", 30)] }),
    entry({ key: "b", windows: [window("Weekly quota", 97)] }),
    entry({ key: "c", providerId: "codex", displayName: "Codex", status: "expired" }),
  );
  const full = summarizeRings(snapshot, config(), { focusProviderId: "devin-cli", compact: false, now: 0 });
  assert.deepEqual(
    full.shown.map((ring) => [ring.providerId, ring.left, ring.ring.level]),
    [
      ["devin-cli", 3, "critical"],
      ["claude-code", 70, "ok"],
      ["codex", 0, "failed"],
    ],
  );
  assert.equal(full.hidden, 0);

  const compact = summarizeRings(snapshot, config(), { focusProviderId: "claude-code", compact: true, now: 0 });
  assert.deepEqual(compact.shown.map((ring) => ring.providerId), ["claude-code"]);
  assert.equal(compact.hidden, 2);
  assert.equal(compact.hiddenAlarm, true);
  assert.equal(
    summaryLabel(compact, { focusProviderId: "claude-code", focusLabel: "this thread", loading: false }),
    "Provider usage. Claude, 70% left (this thread). Devin, 3% left. Codex, session expired, sign in again",
  );
  const empty = summarizeRings(null, config(), { focusProviderId: null, compact: true, now: 0 });
  assert.equal(summaryLabel(empty, { focusProviderId: null, focusLabel: "", loading: true }), "Provider usage, loading");
});

test("a drop's settle style only applies to the viewport it was computed for", () => {
  const settle = { style: positionStyle("bottom-right", vp, { spring: 300 }), vp };
  assert.equal(settleStyle(settle, { ...vp }), settle.style);
  assert.equal(settleStyle(settle, fullViewport(1000, 500)), null);
  assert.equal(settleStyle(settle, { ...vp, offY: 40 }), null);
  assert.equal(settleStyle(null, vp), null);
});
