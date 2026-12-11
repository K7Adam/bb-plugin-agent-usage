// Keyboard alternative to dragging a docked pill. Pure module: runs under node --test.

import { clamp, dockEdgesFor, type Dock } from "../overlay-math.ts";
import type { Orientation } from "../settings-schema.ts";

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
