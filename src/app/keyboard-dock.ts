// Keyboard alternative to dragging the pill, and what a screen reader hears
// after a move. Pure module: runs under node --test.

import { clamp, dockEdgesFor, parseDock, type Dock, type DockEdge } from "../overlay-math.ts";
import type { Orientation, Position } from "../settings-schema.ts";

const STEP = 0.03;
const SHIFT_STEP = 0.1;
const MIN_T = 0.03;
const MAX_T = 0.97;

/** The dock string an arrow key moves a docked pill to, or null for any other key.
 * Arrows along the docked edge slide it, arrows across it switch to the other edge. */
export function nudgeDock(dock: Dock, key: string, shift: boolean, orientation: Orientation): string | null {
  const vertical = orientation === "vertical";
  const step = shift ? SHIFT_STEP : STEP;
  const along = vertical ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  const across = vertical ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  if (key === along[0]) return `${dock.edge}:${clamp(dock.t - step, MIN_T, MAX_T).toFixed(4)}`;
  if (key === along[1]) return `${dock.edge}:${clamp(dock.t + step, MIN_T, MAX_T).toFixed(4)}`;
  if (across.includes(key)) {
    const [first, second] = dockEdgesFor(orientation);
    return `${key === across[0] ? first : second}:${dock.t.toFixed(4)}`;
  }
  return null;
}

/**
 * The dock a pill at a preset position has, so the arrow keys can move it
 * too: the edge the preset hugs that suits the orientation, at the fraction
 * where the pill's center is (0..1 across the visible box).
 */
export function presetDock(position: Position, orientation: Orientation, centerFraction: number): Dock {
  const [first, second] = dockEdgesFor(orientation);
  const hugsFirst =
    orientation === "vertical" ? position.endsWith("left") : position.startsWith("top");
  const edge: DockEdge = hugsFirst ? first : second;
  return { edge, t: clamp(centerFraction, MIN_T, MAX_T) };
}

const EDGE_NAMES: Record<DockEdge, string> = { left: "left", right: "right", top: "top", bottom: "bottom" };

/** What a polite live region says after a keyboard move: "Usage pill docked right", "Usage pill moved up". */
export function moveAnnouncement(from: Dock, to: string, key: string): string {
  const next = parseDock(to);
  if (next === null) return "";
  if (next.edge !== from.edge) return `Usage pill docked ${EDGE_NAMES[next.edge]}`;
  if (next.t === from.t) return `Usage pill is at the ${next.t <= MIN_T ? "start" : "end"} of the ${EDGE_NAMES[next.edge]} edge`;
  const direction = key.replace("Arrow", "").toLowerCase();
  return `Usage pill moved ${direction}`;
}
