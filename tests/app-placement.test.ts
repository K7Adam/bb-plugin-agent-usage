import assert from "node:assert/strict";
import test from "node:test";

import { HEADER_PANEL_EVENT, buildHeaderActionItem, headerLayout } from "../src/app/header-action.ts";
import { nudgeDock } from "../src/app/keyboard-dock.ts";
import {
  anchoredPopoverStyle,
  cornerPopoverStyle,
  dockStyle,
  popupPosition,
  positionStyle,
  previewDockAnchor,
  settleStyle,
  sheetStyle,
  tooltipAnchor,
  trackPopup,
  transitionFor,
  type Box,
} from "../src/app/placement.ts";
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

test("tooltipAnchor opens away from the hugged edge", () => {
  assert.equal(tooltipAnchor({ orientation: "horizontal", position: "bottom-right" }).bottom, "calc(100% + 7px)");
  assert.equal(tooltipAnchor({ orientation: "horizontal", position: "top-left" }).top, "calc(100% + 7px)");
  assert.equal(tooltipAnchor({ orientation: "vertical", position: "top-left" }).left, "calc(100% + 7px)");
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

test("sheet and popover geometry", () => {
  assert.deepEqual(sheetStyle({ w: 390, h: 600, offX: 0, offY: 50 }), {
    position: "fixed",
    left: 0,
    width: 390,
    top: 650,
    transform: "translateY(-100%)",
    maxHeight: 480,
    paddingBottom: "env(safe-area-inset-bottom)",
    zIndex: 1001,
  });
  assert.equal(anchoredPopoverStyle(box(800, 10, 60, 28), vp).left, 560);
  assert.equal(anchoredPopoverStyle(null, vp).top, 54);
  assert.equal(cornerPopoverStyle(vp).left, 688);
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

const snapshotOf = (...providers: ReturnType<typeof entry>[]) => ({ providers, fetchedAt: 0, error: null, stale: false });

test("header layout: the thread's provider leads, failures read as status", () => {
  const snapshot = snapshotOf(
    entry({ key: "a", providerId: "claude-code", displayName: "Claude", windows: [window("Weekly", 30)] }),
    entry({ key: "b", windows: [window("Weekly quota", 90)] }),
    entry({ key: "c", providerId: "codex", displayName: "Codex", status: "expired" }),
  );
  const { shown, ordered } = headerLayout(snapshot, config(), { currentProviderId: "devin-cli", compact: false });
  assert.deepEqual(
    shown.map((ring) => [ring.providerId, ring.left, ring.failed]),
    [
      ["devin-cli", 10, false],
      ["claude-code", 70, false],
      ["codex", 0, true],
    ],
  );
  assert.equal(ordered[2]?.summary, "Codex: Session expired — sign in again.");
  assert.equal(ordered[0]?.summary, "Devin: Weekly quota, 10% left");
});

test("header action: label, detail and destructive when the worst ring is critical", () => {
  const run = () => {};
  const healthy = buildHeaderActionItem(
    { config: config(), snapshot: snapshotOf(entry({ windows: [window("Weekly", 50)] })), loading: false, currentProviderId: "devin-cli" },
    run,
  );
  assert.equal(healthy.label, "50%");
  assert.equal(healthy.detail, "Devin: Weekly, 50% left (this thread)");
  assert.equal(healthy.variant, "default");
  assert.equal(healthy.run, run);
  const critical = buildHeaderActionItem(
    { config: config(), snapshot: snapshotOf(entry({ windows: [window("Weekly", 96)] })), loading: false, currentProviderId: null },
    run,
  );
  assert.equal(critical.variant, "destructive");
  const failedOnly = buildHeaderActionItem(
    { config: config(), snapshot: snapshotOf(entry({ status: "error" })), loading: false, currentProviderId: null },
    run,
  );
  assert.equal(failedOnly.variant, "default");
  assert.equal(failedOnly.label, "!");
  const loading = buildHeaderActionItem({ config: config(), snapshot: null, loading: true, currentProviderId: null }, run);
  assert.equal(loading.label, "Usage …");
  assert.equal(HEADER_PANEL_EVENT, "agent-usage:toggle-header-panel");
});

test("a drop's settle style only applies to the viewport it was computed for", () => {
  const settle = { style: positionStyle("bottom-right", vp, { spring: 300 }), vp };
  assert.equal(settleStyle(settle, { ...vp }), settle.style);
  assert.equal(settleStyle(settle, fullViewport(1000, 500)), null);
  assert.equal(settleStyle(settle, { ...vp, offY: 40 }), null);
  assert.equal(settleStyle(null, vp), null);
});

test("the popup is placed again when its height changes", () => {
  let popup = { width: 300, height: 100 };
  let onResize: (() => void) | null = null;
  const frames: (() => void)[] = [];
  const placed: { left: number; top: number }[] = [];
  let disconnected = false;
  const stop = trackPopup({
    anchor: { dock: null, position: "bottom-right" },
    vp,
    measure: () => ({ pill: box(880, 740, 100, 40), popup }),
    place: (position) => placed.push(position),
    requestFrame: (callback) => frames.push(callback),
    cancelFrame: () => {},
    observeSize: (callback) => {
      onResize = callback;
      return () => {
        disconnected = true;
      };
    },
  });
  frames[0]?.();
  assert.deepEqual(placed, [{ left: 680, top: 632 }]);
  popup = { width: 300, height: 260 };
  (onResize as (() => void) | null)?.();
  assert.deepEqual(placed.at(-1), { left: 680, top: 472 });
  stop();
  assert.equal(disconnected, true);
});
