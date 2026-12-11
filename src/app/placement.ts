// CSS geometry for the pill, its popup, the tooltip, the header sheet and
// popover, and the settings preview. Pure module: runs under node --test.

import type { CSSProperties } from "react";

import { clamp, dockPx, presetPx, SPRING_EASE, type Dock, type ViewportBox } from "../overlay-math.ts";
import type { Orientation, Position } from "../settings-schema.ts";

/** Glide transition for position changes that are not a drag-settle (setting
 * changes, keyboard nudges, viewport resizes) — a soft ease, not a spring. */
const GLIDE = "left .25s ease-out, top .25s ease-out, transform .25s ease-out";

export interface MotionOptions {
  reducedMotion?: boolean;
  /** Settle duration in ms of a drop: an overshooting spring instead of the glide. */
  spring?: number;
}

export function transitionFor({ reducedMotion, spring }: MotionOptions): string {
  if (reducedMotion) return "none";
  if (spring !== undefined) {
    return `left ${spring}ms ${SPRING_EASE}, top ${spring}ms ${SPRING_EASE}, transform ${spring}ms ${SPRING_EASE}`;
  }
  return GLIDE;
}

/** px style for a docked pill. The edge coordinate carries an env() safe-area
 * floor/cap so notches and the home-gesture bar can push it further inward —
 * matching how Android bubbles respect mandatory gesture insets. */
export function dockStyle(dock: Dock, vp: ViewportBox, opts: MotionOptions = {}): CSSProperties {
  const px = dockPx(dock, vp);
  const W = vp.offX + vp.w;
  const H = vp.offY + vp.h;
  const base: CSSProperties = {
    position: "fixed",
    zIndex: 1000,
    transform: px.transform,
    transition: transitionFor(opts),
  };
  switch (dock.edge) {
    case "left":
      return { ...base, left: `max(${px.left}px, env(safe-area-inset-left))`, top: px.top };
    case "right":
      return { ...base, left: `min(${px.left}px, calc(${W}px - env(safe-area-inset-right)))`, top: px.top };
    case "top":
      return { ...base, left: px.left, top: `max(${px.top}px, env(safe-area-inset-top))` };
    default:
      return { ...base, left: px.left, top: `min(${px.top}px, calc(${H}px - env(safe-area-inset-bottom)))` };
  }
}

/** px style for a preset slot — same model as docks so a preset drop
 * animates identically and stays visible when the viewport shrinks. */
export function positionStyle(position: Position, vp: ViewportBox, opts: MotionOptions = {}): CSSProperties {
  const px = presetPx(position, vp);
  const W = vp.offX + vp.w;
  const H = vp.offY + vp.h;
  const x0 = `max(${px.left}px, env(safe-area-inset-left))`;
  const x1 = `min(${px.left}px, calc(${W}px - env(safe-area-inset-right)))`;
  const y0 = `max(${px.top}px, env(safe-area-inset-top))`;
  const y1 = `min(${px.top}px, calc(${H}px - env(safe-area-inset-bottom)))`;
  const base: CSSProperties = {
    position: "fixed",
    zIndex: 1000,
    transform: px.transform,
    transition: transitionFor(opts),
  };
  switch (position) {
    case "top-left":
      return { ...base, left: x0, top: y0 };
    case "top-center":
      return { ...base, left: px.left, top: y0 };
    case "top-right":
      return { ...base, left: x1, top: y0 };
    case "bottom-left":
      return { ...base, left: x0, top: y1 };
    case "bottom-center":
      return { ...base, left: px.left, top: y1 };
    default:
      return { ...base, left: x1, top: y1 };
  }
}

/** The style a dropped pill settles with, and the viewport it was computed for. */
export interface Settle {
  style: CSSProperties;
  vp: ViewportBox;
}

/** The settle style while the viewport is unchanged; null once it resized,
 * scrolled or the keyboard moved it, since its pixel position is stale then. */
export function settleStyle(settle: Settle | null, vp: ViewportBox): CSSProperties | null {
  if (settle === null) return null;
  const at = settle.vp;
  return at.w === vp.w && at.h === vp.h && at.offX === vp.offX && at.offY === vp.offY ? settle.style : null;
}

interface TipPlacement {
  orientation: Orientation;
  position: Position;
}

/** Where the tooltip sits relative to its anchor, derived from the pill's
 * position on screen — away from the edge it hugs. */
export function tooltipAnchor(cfg: TipPlacement): CSSProperties {
  if (cfg.orientation === "vertical") {
    const toRight = cfg.position.endsWith("left");
    return toRight
      ? { left: "calc(100% + 7px)", top: "50%", transform: "translateY(-50%)" }
      : { right: "calc(100% + 7px)", top: "50%", transform: "translateY(-50%)" };
  }
  return cfg.position.startsWith("top")
    ? { top: "calc(100% + 7px)", left: "50%", transform: "translateX(-50%)" }
    : { bottom: "calc(100% + 7px)", left: "50%", transform: "translateX(-50%)" };
}

export function tooltipOrigin(cfg: TipPlacement): string {
  if (cfg.orientation === "vertical") return cfg.position.endsWith("left") ? "left center" : "right center";
  return cfg.position.startsWith("top") ? "center top" : "center bottom";
}

/** The part of a DOMRect the placement math reads. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const POPUP_MARGIN = 8;

/** Where the pill's popup opens: beside a docked pill, away from a preset's
 * anchored edge, then clamped into the visible box so it never slides off
 * screen or under the on-screen keyboard. */
export function popupPosition(
  pill: Box,
  popup: { width: number; height: number },
  anchor: { dock: Dock | null; position: Position },
  vp: ViewportBox,
): { left: number; top: number } {
  const M = POPUP_MARGIN;
  let left: number;
  let top: number;
  if (anchor.dock !== null) {
    switch (anchor.dock.edge) {
      case "left":
        left = pill.right + M;
        top = pill.top + pill.height / 2 - popup.height / 2;
        break;
      case "right":
        left = pill.left - popup.width - M;
        top = pill.top + pill.height / 2 - popup.height / 2;
        break;
      case "top":
        top = pill.bottom + M;
        left = pill.left + pill.width / 2 - popup.width / 2;
        break;
      default:
        top = pill.top - popup.height - M;
        left = pill.left + pill.width / 2 - popup.width / 2;
    }
  } else {
    // Preset: open away from the anchored edge, aligned to the anchor.
    top = anchor.position.startsWith("top") ? pill.bottom + M : pill.top - popup.height - M;
    left = anchor.position.endsWith("left")
      ? pill.left
      : anchor.position.endsWith("right")
        ? pill.right - popup.width
        : pill.left + pill.width / 2 - popup.width / 2;
  }
  return {
    left: clamp(left, vp.offX + M, Math.max(vp.offX + M, vp.offX + vp.w - popup.width - M)),
    top: clamp(top, vp.offY + M, Math.max(vp.offY + M, vp.offY + vp.h - popup.height - M)),
  };
}

export const HEADER_POPOVER_WIDTH = 300;

/** The phone bottom sheet: full width, resting on the visible bottom edge,
 * which sits above an open keyboard. */
export function sheetStyle(vp: ViewportBox): CSSProperties {
  return {
    position: "fixed",
    left: vp.offX,
    width: vp.w,
    top: vp.offY + vp.h,
    transform: "translateY(-100%)",
    maxHeight: Math.max(200, vp.h * 0.8),
    paddingBottom: "env(safe-area-inset-bottom)",
    zIndex: 1001,
  };
}

function popoverLeft(preferred: number, vp: ViewportBox): number {
  return clamp(
    preferred,
    vp.offX + 8,
    Math.max(vp.offX + 8, vp.offX + vp.w - HEADER_POPOVER_WIDTH - 8),
  );
}

/** The desktop popover below the header rings, right-aligned to them. */
export function anchoredPopoverStyle(anchor: Box | null, vp: ViewportBox): CSSProperties {
  return {
    position: "fixed",
    top: (anchor?.bottom ?? 48) + 6,
    left: popoverLeft((anchor?.right ?? vp.w) - HEADER_POPOVER_WIDTH, vp),
    width: `min(${HEADER_POPOVER_WIDTH}px, ${Math.max(220, vp.w - 16)}px)`,
    zIndex: 1001,
  };
}

/** The desktop popover of the header thread action, which has no anchor: top right. */
export function cornerPopoverStyle(vp: ViewportBox): CSSProperties {
  return {
    position: "fixed",
    top: vp.offY + 54,
    left: popoverLeft(vp.offX + vp.w - HEADER_POPOVER_WIDTH - 12, vp),
    width: `min(${HEADER_POPOVER_WIDTH}px, ${Math.max(220, vp.w - 16)}px)`,
    maxHeight: Math.max(180, vp.h - 68),
    zIndex: 1001,
  };
}

/** Settings preview: where the mock pill sits for each preset. */
export const PREVIEW_ANCHOR: Record<Position, CSSProperties> = {
  "top-left": { top: "10%", left: "6%" },
  "top-center": { top: "10%", left: "50%", transform: "translateX(-50%)" },
  "top-right": { top: "10%", left: "94%", transform: "translateX(-100%)" },
  "bottom-left": { top: "90%", left: "6%", transform: "translateY(-100%)" },
  "bottom-center": { top: "90%", left: "50%", transform: "translate(-50%,-100%)" },
  "bottom-right": { top: "90%", left: "94%", transform: "translate(-100%,-100%)" },
};

/** Settings preview: the click zone that picks each preset. */
export const PREVIEW_HOTSPOT: Record<Position, CSSProperties> = {
  "top-left": { top: 0, left: 0, width: "34%", height: "50%" },
  "top-center": { top: 0, left: "33%", width: "34%", height: "50%" },
  "top-right": { top: 0, right: 0, width: "34%", height: "50%" },
  "bottom-left": { bottom: 0, left: 0, width: "34%", height: "50%" },
  "bottom-center": { bottom: 0, left: "33%", width: "34%", height: "50%" },
  "bottom-right": { bottom: 0, right: 0, width: "34%", height: "50%" },
};

/** Settings preview: a dragged dock overrides the preset slot, drawn at its edge. */
export function previewDockAnchor(dock: Dock | null): CSSProperties | null {
  if (dock === null) return null;
  const at = `${dock.t * 100}%`;
  switch (dock.edge) {
    case "left":
      return { top: at, left: "3%", transform: "translateY(-50%)" };
    case "right":
      return { top: at, right: "3%", transform: "translateY(-50%)" };
    case "top":
      return { left: at, top: "6%", transform: "translateX(-50%)" };
    default:
      return { left: at, bottom: "6%", transform: "translateX(-50%)" };
  }
}

export interface PopupTracking {
  anchor: { dock: Dock | null; position: Position };
  vp: ViewportBox;
  /** Live rects of the pill and the popup, or null while either is not mounted. */
  measure(): { pill: Box; popup: { width: number; height: number } } | null;
  place(position: { left: number; top: number }): void;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
  /** Calls back whenever the popup's size changes; returns the disconnect. */
  observeSize(onResize: () => void): () => void;
}

/** Places the popup after the next frame and again whenever its size changes
 * (a tab switch, data arriving, rows added or removed), so a bottom-anchored
 * popup never overlaps the pill. Returns the cleanup. */
export function trackPopup(tracking: PopupTracking): () => void {
  const compute = () => {
    const rects = tracking.measure();
    if (rects !== null) tracking.place(popupPosition(rects.pill, rects.popup, tracking.anchor, tracking.vp));
  };
  const frame = tracking.requestFrame(compute);
  const disconnect = tracking.observeSize(compute);
  return () => {
    tracking.cancelFrame(frame);
    disconnect();
  };
}
