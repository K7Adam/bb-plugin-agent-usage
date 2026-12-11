// Drag-to-dock for the floating pill: pointer tracking with a tap slop,
// fling velocity, the dismiss target and the drop that docks, snaps to a
// preset or hides the pill.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";

import type { DeviceLayout } from "../device-layout.ts";
import {
  clampDrag,
  DISMISS_RADIUS_PX,
  dismissPoint,
  dockPx,
  dropTarget,
  pointerVelocity,
  presetPx,
  springMs,
  type PointSample,
  type ViewportBox,
} from "../overlay-math.ts";
import type { Orientation, Position } from "../settings-schema.ts";
import { dockStyle, positionStyle } from "./placement.ts";

interface DragState {
  pointerId: number;
  sx: number;
  sy: number;
  grabX: number;
  grabY: number;
  w: number;
  h: number;
  moved: boolean;
  /** Drag threshold — bigger on touch (Android slop ≈ 8-10dp) so a firm
   * tap's jitter doesn't read as a drag and swallow the click. */
  slop: number;
  /** Trailing pointer samples — the web VelocityTracker for fling-dock. */
  samples: PointSample[];
}

export interface DragPosition {
  left: number;
  top: number;
  w: number;
  h: number;
}

export interface PillDragOptions {
  pillRef: RefObject<HTMLButtonElement | null>;
  vp: ViewportBox;
  orientation: Orientation;
  /** The preset the pill keeps when it docks to an edge. */
  position: Position;
  reducedMotion: boolean;
  /** A press became a drag. */
  onDragStart: () => void;
  /** The pill was dropped on the dismiss target. */
  onDismiss: () => void;
  /** The pill was dropped: the style it settles with and the layout to store. */
  onDrop: (settle: CSSProperties, layout: DeviceLayout) => void;
}

export function usePillDrag({
  pillRef,
  vp,
  orientation,
  position,
  reducedMotion,
  onDragStart,
  onDismiss,
  onDrop,
}: PillDragOptions) {
  const drag = useRef<DragState | null>(null);
  // Click suppression after a drag is timestamp-based: relying on a click
  // event arriving to clear a flag can strand it when capture eats the click,
  // which would swallow every later tap.
  const suppressUntil = useRef(0);
  const [dragPos, setDragPos] = useState<DragPosition | null>(null);
  // The dismiss target highlights while the pill hovers over it.
  const [dismissHot, setDismissHot] = useState(false);

  // Keep a live drag inside the visible box if the viewport changes
  // mid-gesture (orientation flip, keyboard animation).
  useEffect(() => {
    setDragPos((pos) => (pos === null ? pos : { ...pos, ...clampDrag(pos.left, pos.top, pos.w, pos.h, vp) }));
  }, [vp]);

  /** Commit a released drag: dismiss target → preset magnet → edge dock,
   * with fling velocity picking the edge it flies toward (chat-head rule).
   * The settle style lands the pill on its rest spot with a distance-scaled
   * spring while the layout write round-trips. */
  const commitDrop = useCallback(
    (left: number, top: number, w: number, h: number, samples: PointSample[]) => {
      const { vx, vy } = pointerVelocity(samples);
      const cx = left + w / 2;
      const cy = top + h / 2;
      const result = dropTarget({ cx, cy, w, h, vp, orientation, vx, vy, dismiss: dismissPoint(vp) });
      if (result.kind === "dismiss") {
        onDismiss();
        return;
      }
      if (result.kind === "preset") {
        const target = presetPx(result.position, vp);
        const dist = Math.hypot(target.left - cx, target.top - cy);
        onDrop(positionStyle(result.position, vp, { reducedMotion, spring: springMs(dist) }), {
          dock: "",
          position: result.position,
        });
        return;
      }
      const target = dockPx(result.dock, vp);
      const dist = Math.hypot(target.left - cx, target.top - cy);
      onDrop(dockStyle(result.dock, vp, { reducedMotion, spring: springMs(dist) }), {
        dock: `${result.dock.edge}:${result.dock.t.toFixed(4)}`,
        position,
      });
    },
    [vp, orientation, position, reducedMotion, onDismiss, onDrop],
  );

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = pillRef.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = {
      pointerId: event.pointerId,
      sx: event.clientX,
      sy: event.clientY,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      w: rect.width,
      h: rect.height,
      moved: false,
      slop: event.pointerType === "touch" ? 10 : 6,
      samples: [{ t: event.timeStamp, x: event.clientX, y: event.clientY }],
    };
    pillRef.current?.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d === null || event.pointerId !== d.pointerId) return;
    if (!d.moved) {
      // Below the slop threshold a press must still toggle the popup.
      if (Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < d.slop) return;
      d.moved = true;
      onDragStart();
    }
    d.samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
    if (d.samples.length > 8) d.samples.shift();
    const pos = clampDrag(event.clientX - d.grabX, event.clientY - d.grabY, d.w, d.h, vp);
    setDragPos({ ...pos, w: d.w, h: d.h });
    // Dismiss-target hover feedback, like the X zone lighting up.
    const target = dismissPoint(vp);
    setDismissHot(Math.hypot(target.x - (pos.left + d.w / 2), target.y - (pos.top + d.h / 2)) <= DISMISS_RADIUS_PX);
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d === null || event.pointerId !== d.pointerId) return;
    drag.current = null;
    setDismissHot(false);
    if (!d.moved) {
      setDragPos(null);
      return;
    }
    suppressUntil.current = event.timeStamp + 450;
    // The release point is the final velocity sample (VelocityTracker does
    // the same — a stationary lift decays the fling to zero).
    d.samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
    const rect = pillRef.current?.getBoundingClientRect();
    setDragPos(null);
    if (rect) commitDrop(rect.left, rect.top, rect.width, rect.height, d.samples);
  };

  const onPointerCancel = () => {
    drag.current = null;
    setDragPos(null);
    setDismissHot(false);
  };

  /** True while a click right after a drag must be ignored. */
  const suppressesClick = (timeStamp: number) => timeStamp < suppressUntil.current;

  return {
    dragPos,
    dismissHot,
    suppressesClick,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
  };
}
