// Floating usage pill: one ring per provider that reports usage to bb,
// refreshed on a configurable interval. Activating it opens the details next
// to it (a bottom sheet on a phone). Dragging docks it to an edge, snaps it to
// a preset or, on the dismiss target, turns it off for this form factor; the
// arrow keys move it too, and a live region says where it went.

import { useCallback, useId, useState, type CSSProperties, type KeyboardEvent } from "react";

import { PLACEMENT_SETTING, type DeviceLayout } from "../device-layout.ts";
import { DISMISS_LIFT_PX, DISMISS_SIZE_PX } from "../overlay-math.ts";
import { Chip } from "./components/Chip.tsx";
import { TriggerTip, useTriggerTip } from "./components/TriggerTip.tsx";
import { UsageDetails } from "./components/UsageDetails.tsx";
import { SCALE } from "./components/UsageRing.tsx";
import { UsageSurface, type SurfaceAnchor } from "./components/UsageSurface.tsx";
import {
  readViewport,
  useDetailsSurface,
  useMediaQuery,
  useNow,
  useOverlayConfig,
  useUsageSnapshot,
  useViewportSize,
  useWriteSetting,
} from "./hooks.ts";
import { moveAnnouncement, nudgeDock, presetDock } from "./keyboard-dock.ts";
import { dockStyle, popupArea, popupPosition, positionStyle, settleStyle, type Box, type Settle } from "./placement.ts";
import { summarizeRings, summaryLabel } from "./summary.ts";
import { usePillDrag } from "./use-pill-drag.ts";

const ARROWS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** The layout a drop committed, and the style the pill settles with while it is current. */
interface PendingDrop {
  layoutKey: string;
  settle: Settle;
}

function layoutKeyOf(layout: { dock: string | null; position: string }): string {
  return `${layout.dock ?? ""}|${layout.position}`;
}

export function UsagePill() {
  const config = useOverlayConfig();
  const active = config.placement === "floating";
  const { snapshot, loading, refresh } = useUsageSnapshot(active, config.minutes);
  const surface = useDetailsSurface();
  const { open, setOpen, close, trigger: pillRef, anchorName, titleId } = surface;
  const [focusId, setFocusId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const hintId = useId();
  const isMobile = config.form === "mobile";
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const { set: writeSetting } = useWriteSetting();
  const vp = useViewportSize();
  const now = useNow(60_000);
  // Set on a dismiss drop: hide at once instead of snapping back to the old
  // dock while the placement write round-trips. Turning the pill on again
  // clears it.
  const [hiding, setHiding] = useState(false);
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (active) setHiding(false);
  }
  // The style of the just-committed drop: keeps the pill on its target with
  // the drop's spring while that layout is current and the viewport unchanged.
  const [pending, setPending] = useState<PendingDrop | null>(null);

  const { setLayout, form } = config;
  const onDismiss = useCallback(() => {
    // Hides the pill on this form factor only: a phone dismissal must not
    // take the desktop pill away.
    setHiding(true);
    void writeSetting(PLACEMENT_SETTING[form], "off").then((saved) => {
      if (!saved) setHiding(false);
    });
  }, [writeSetting, form]);
  const onDrop = useCallback(
    (style: CSSProperties, layout: DeviceLayout) => {
      setPending({ layoutKey: layoutKeyOf({ dock: layout.dock || null, position: layout.position }), settle: { style, vp } });
      setLayout(layout);
    },
    [setLayout, vp],
  );
  const { dragPos, dismissHot, suppressesClick, handlers } = usePillDrag({
    pillRef,
    vp,
    orientation: config.orientation,
    position: config.position,
    reducedMotion,
    onDragStart: close,
    onDismiss,
    onDrop,
  });
  const dragging = dragPos !== null;
  const tip = useTriggerTip(!isMobile && !open && !dragging);

  const anchorPlace = { dock: config.dock, position: config.position };
  const area = popupArea(anchorPlace);
  const { dock, position } = config;
  const fallback = useCallback(
    (box: Box, popup: { width: number; height: number }) => popupPosition(box, popup, { dock, position }, readViewport()),
    [dock, position],
  );

  if (!active || hiding) return null;
  if (snapshot === null && !loading) return null;

  const scale = SCALE[isMobile && config.mobileCompact ? "compact" : config.size];
  const summary = summarizeRings(snapshot, config, { focusProviderId: null, compact: false, now });
  const label = summaryLabel(summary, { focusProviderId: null, focusLabel: "", loading });
  // Providers that still have several rings are different accounts: name the host.
  const ringsPerProvider = new Map<string, number>();
  for (const entry of summary.ordered) {
    ringsPerProvider.set(entry.providerId, (ringsPerProvider.get(entry.providerId) ?? 0) + 1);
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    tip.triggerProps.onKeyDown(event);
    if (!ARROWS.has(event.key)) return;
    // The keyboard alternative to dragging: a preset pill first takes the
    // dock it visually sits at, then the arrows slide or flip it.
    const box = pillRef.current?.getBoundingClientRect();
    const from =
      config.dock ??
      presetDock(
        config.position,
        config.orientation,
        box === undefined
          ? 0.5
          : config.orientation === "vertical"
            ? (box.top + box.height / 2 - vp.offY) / Math.max(1, vp.h)
            : (box.left + box.width / 2 - vp.offX) / Math.max(1, vp.w),
      );
    const next = nudgeDock(from, event.key, event.shiftKey, config.orientation);
    if (next === null) return;
    event.preventDefault();
    close();
    config.setLayout({ dock: next, position: config.position });
    setAnnouncement(moveAnnouncement(from, next, event.key));
  };

  // Pill position: live drag > just-committed drop > persisted dock > preset.
  const layoutKey = layoutKeyOf({ dock: config.dock === null ? null : `${config.dock.edge}:${config.dock.t.toFixed(4)}`, position: config.position });
  const settled = pending !== null && pending.layoutKey === layoutKey ? settleStyle(pending.settle, vp) : null;
  const containerStyle: CSSProperties = dragPos
    ? { position: "fixed", left: dragPos.left, top: dragPos.top, zIndex: 1002, transition: "none" }
    : (settled ??
      (config.dock !== null
        ? dockStyle(config.dock, vp, { reducedMotion })
        : positionStyle(config.position, vp, { reducedMotion })));
  // The dismiss target sits at the visible bottom center while dragging: the
  // chat-head "drag here to hide" affordance.
  const dismissStyle: CSSProperties = {
    position: "fixed",
    left: vp.offX + vp.w / 2,
    top: `calc(${vp.offY + vp.h - DISMISS_LIFT_PX}px - env(safe-area-inset-bottom))`,
    width: DISMISS_SIZE_PX,
    height: DISMISS_SIZE_PX,
    transform: `translateX(-50%)${dismissHot ? " scale(1.18)" : ""}`,
    zIndex: 999,
    transition: reducedMotion ? "none" : "transform .18s ease-out, background .18s ease-out, opacity .18s ease-out",
  };
  const anchor: SurfaceAnchor = { name: anchorName, area, fallback };
  // The opacity setting fades the pill's background and border, never its rings and text.
  const backdrop = Math.round(config.opacity * 0.92);

  return (
    <>
      {dragPos !== null && (
        <div
          aria-hidden="true"
          className={`pointer-events-none flex items-center justify-center rounded-full border ${
            dismissHot
              ? "border-destructive/60 bg-destructive text-destructive-foreground shadow-lg"
              : "border-border/70 bg-popover/85 text-muted-foreground shadow-md backdrop-blur-xl"
          }`}
          style={dismissStyle}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="size-5">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </div>
      )}
      <div className="text-foreground" style={{ ...containerStyle, fontSize: scale.font }}>
        <button
          ref={pillRef}
          type="button"
          {...handlers}
          onPointerEnter={tip.triggerProps.onPointerEnter}
          onPointerLeave={tip.triggerProps.onPointerLeave}
          onFocus={tip.triggerProps.onFocus}
          onBlur={tip.triggerProps.onBlur}
          onKeyDown={onKeyDown}
          onClick={(event) => {
            if (suppressesClick(event.timeStamp)) return;
            tip.hide();
            // A click on a ring opens the details with that provider first.
            // Phone rings are too small to aim at, so a tap opens them as they are.
            const ringId = isMobile
              ? null
              : ((event.target as Element).closest("[data-provider-id]")?.getAttribute("data-provider-id") ?? null);
            if (open && ringId !== null && ringId !== focusId) {
              setFocusId(ringId);
              return;
            }
            setFocusId(ringId);
            setOpen((value) => !value);
          }}
          aria-label={label}
          aria-describedby={hintId}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`au-anchor flex items-center border shadow-md backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            config.orientation === "vertical" ? "rounded-2xl" : "rounded-full"
          }`}
          style={{
            "--au-anchor": anchorName,
            flexDirection: config.orientation === "vertical" ? "column" : "row",
            gap: scale.gap,
            padding: scale.pad,
            background: `color-mix(in oklab, var(--popover) ${backdrop}%, transparent)`,
            borderColor: `color-mix(in oklab, var(--border) ${config.opacity}%, transparent)`,
            color: "inherit",
            // touch-action:none keeps touch drags from scrolling the page.
            touchAction: "none",
            cursor: dragging ? "grabbing" : "grab",
            fontSize: scale.font,
            scale: dragging ? "1.06" : "1",
            transition: reducedMotion ? "none" : "scale .15s ease-out",
          } as CSSProperties}
        >
          {summary.ordered.length ? (
            summary.ordered.map((entry) => (
              <Chip
                key={entry.provider.key}
                entry={entry}
                scale={scale}
                cfg={config}
                hostHint={(ringsPerProvider.get(entry.providerId) ?? 0) > 1 ? entry.provider.hostName : null}
              />
            ))
          ) : (
            <span>{loading ? "Usage …" : "Usage"}</span>
          )}
        </button>
        <span id={hintId} hidden>
          Arrow keys move the pill, Shift moves it further.
        </span>
        <span role="status" className="sr-only">
          {announcement}
        </span>
      </div>
      <TriggerTip
        visible={tip.visible}
        anchorName={anchorName}
        area={area}
        lines={summary.ordered.map((entry) => entry.text)}
        tipProps={tip.tipProps}
      />
      <UsageSurface open={open} compact={isMobile} trigger={pillRef} anchor={anchor} titleId={titleId} onClose={close}>
        <UsageDetails
          snapshot={snapshot}
          loading={loading}
          refresh={refresh}
          config={config}
          focusProviderId={focusId}
          titleId={titleId}
          onClose={close}
        />
      </UsageSurface>
    </>
  );
}
