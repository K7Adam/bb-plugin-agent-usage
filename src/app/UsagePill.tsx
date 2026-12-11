// Floating usage pill: one chip per provider that reports usage to bb,
// refreshed on a configurable interval. A click opens a popup with every
// limit window and a refresh button. Dragging docks it to an edge, snaps it
// to a preset or, on the dismiss target, turns it off for this form factor.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { PLACEMENT_SETTING, type DeviceLayout } from "../device-layout.ts";
import { DISMISS_LIFT_PX, DISMISS_SIZE_PX } from "../overlay-math.ts";
import { Chip } from "./components/Chip.tsx";
import { UsagePanel } from "./components/UsagePanel.tsx";
import { SCALE } from "./components/UsageRing.tsx";
import { useEscape, useMediaQuery, useOverlayConfig, useUsageSnapshot, useViewportSize, useWriteSetting } from "./hooks.ts";
import { nudgeDock } from "./keyboard-dock.ts";
import { chipsOf } from "./model.ts";
import { dockStyle, positionStyle, settleStyle, trackPopup, type Settle } from "./placement.ts";
import { usePillDrag } from "./use-pill-drag.ts";

export function UsagePill() {
  const config = useOverlayConfig();
  const active = config.placement === "floating";
  const { snapshot, loading, refresh } = useUsageSnapshot(active, config.minutes);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const isMobile = config.form === "mobile";
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const { set: writeSetting } = useWriteSetting();
  const vp = useViewportSize();
  const pillRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  // Set on a dismiss drop: hide immediately instead of snapping back to the
  // old dock while the overlayEnabled write round-trips.
  const [hiding, setHiding] = useState(false);
  const [popupPos, setPopupPos] = useState<{ left: number; top: number } | null>(null);
  // Style of the just-committed drop target — keeps the pill in place while
  // the layout write round-trips (otherwise it would jump back first). A drop
  // onto the spot the pill already had changes no layout, so it also expires
  // when the viewport changes (settleStyle).
  const [pending, setPending] = useState<Settle | null>(null);

  const close = useCallback(() => setOpen(false), []);
  useEscape(open, close);

  const { setLayout, form } = config;
  const onDismiss = useCallback(() => {
    // Hides the pill on this form factor only: a phone dismissal must
    // not take the desktop pill away.
    setHiding(true);
    void writeSetting(PLACEMENT_SETTING[form], "off").catch(() => setHiding(false));
  }, [writeSetting, form]);
  const onDrop = useCallback(
    (style: CSSProperties, layout: DeviceLayout) => {
      setPending({ style, vp });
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

  // The pending drop target becomes stale once the layout write lands.
  // Depend on the primitive form of the dock.
  const dockKey = config.dock ? `${config.dock.edge}:${config.dock.t}` : null;
  useEffect(() => {
    setPending(null);
  }, [dockKey, config.position]);

  // The popup is a fixed-position element clamped to the visible box —
  // computed from live rects (two-pass: hidden, then placed) so it can never
  // slide off screen, whether the pill is preset-anchored or edge-docked. It
  // is placed again whenever its own size changes.
  const dragging = dragPos !== null;
  useEffect(() => {
    if (!open || dragging) return;
    setPopupPos(null);
    return trackPopup({
      anchor: { dock: config.dock, position: config.position },
      vp,
      measure: () => {
        const pill = pillRef.current?.getBoundingClientRect();
        const popup = popupRef.current?.getBoundingClientRect();
        return pill && popup ? { pill, popup } : null;
      },
      place: setPopupPos,
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (handle) => cancelAnimationFrame(handle),
      observeSize: (onResize) => {
        const popup = popupRef.current;
        if (popup === null || typeof ResizeObserver === "undefined") return () => {};
        const observer = new ResizeObserver(onResize);
        observer.observe(popup);
        return () => observer.disconnect();
      },
    });
    // Primitive deps only: vp is a fresh object on every viewport event.
  }, [open, dockKey, config.position, dragging, vp.w, vp.h, vp.offX, vp.offY]);

  // Re-enabling the pill (or a failed dismiss write) revives it.
  useEffect(() => {
    if (active) setHiding(false);
  }, [active]);

  if (!active || hiding) return null;
  if (snapshot === null && !loading) return null;

  const scale = SCALE[isMobile && config.mobileCompact ? "compact" : config.size];
  const chips = chipsOf(snapshot?.providers ?? [], config);
  // Providers that still have several chips are different accounts: name the host.
  const chipsPerProvider = new Map<string, number>();
  for (const chip of chips) {
    chipsPerProvider.set(chip.providerId, (chipsPerProvider.get(chip.providerId) ?? 0) + 1);
  }

  // Pill position: live drag > just-committed target > persisted dock > preset.
  const containerStyle: CSSProperties = dragPos
    ? { position: "fixed", left: dragPos.left, top: dragPos.top, zIndex: 1002, transition: "none" }
    : (settleStyle(pending, vp) ??
      (config.dock !== null
        ? dockStyle(config.dock, vp, { reducedMotion })
        : positionStyle(config.position, vp, { reducedMotion })));
  // The dismiss target sits at the visible bottom-centre while dragging —
  // the chat-head "Drag here to hide" affordance.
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
  // Popup: fixed + clamped into the visible box for both preset and docked
  // pills (two-pass measured placement, so it can never slide off screen).
  const popupFixedStyle: CSSProperties = {
    position: "fixed",
    left: popupPos?.left ?? 0,
    top: popupPos?.top ?? 0,
    width: `min(300px, ${Math.max(220, vp.w - 24)}px)`,
    maxHeight: Math.max(160, vp.h - 16),
    zIndex: 1001,
    visibility: popupPos === null ? "hidden" : "visible",
  };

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
      {open && <div onClick={close} style={{ position: "fixed", inset: 0, zIndex: 1000 }} />}
      {open && (
        <div
          ref={popupRef}
          role="dialog"
          aria-label="Provider usage"
          className="overflow-hidden rounded-[10px] border border-border bg-popover shadow-xl"
          style={popupFixedStyle}
        >
          <UsagePanel
            snapshot={snapshot}
            loading={loading}
            refresh={refresh}
            config={config}
            tab={tab}
            setTab={setTab}
            onClose={close}
          />
        </div>
      )}
      <div className="text-foreground" style={{ ...containerStyle, fontSize: scale.font }}>
        <button
          ref={pillRef}
          {...handlers}
          onKeyDown={(event) => {
            // Keyboard alternative to dragging: arrows move a docked pill.
            if (config.dock === null) return;
            const dock = nudgeDock(config.dock, event.key, event.shiftKey, config.orientation);
            if (dock === null) return;
            event.preventDefault();
            config.setLayout({ dock, position: config.position });
          }}
          onClick={(event) => {
            if (suppressesClick(event.timeStamp)) return;
            // On mobile the chips are too small to tap reliably — any tap
            // opens the unfiltered "All" view instead of a provider tab.
            const chipId = isMobile
              ? null
              : (event.target as Element).closest("[data-provider-id]")?.getAttribute("data-provider-id");
            if (chipId) {
              // Click a chip → popup opens already filtered to that provider.
              setTab(chipId);
              setOpen(true);
            } else {
              if (!open) setTab(null);
              setOpen((value) => !value);
            }
          }}
          aria-label="Provider usage"
          className={`flex items-center border border-border/70 shadow-md backdrop-blur-xl ${
            config.orientation === "vertical" ? "rounded-2xl" : "rounded-full"
          }`}
          style={{
            flexDirection: config.orientation === "vertical" ? "column" : "row",
            gap: scale.gap,
            padding: scale.pad,
            background: "color-mix(in srgb, var(--popover, #18181b) 88%, transparent)",
            color: "inherit",
            // touch-action:none keeps touch drags from scrolling the page.
            touchAction: "none",
            cursor: dragPos ? "grabbing" : "grab",
            fontSize: scale.font,
            opacity: config.opacity / 100,
            scale: dragPos ? "1.06" : "1",
            transition: reducedMotion ? "none" : "scale .15s ease-out",
          }}
        >
          {chips.length ? (
            chips.map((provider) => (
              <Chip
                key={provider.key}
                provider={provider}
                scale={scale}
                cfg={config}
                hostHint={(chipsPerProvider.get(provider.providerId) ?? 0) > 1 ? provider.hostName : null}
              />
            ))
          ) : (
            <span>{loading ? "Usage …" : "Usage"}</span>
          )}
        </button>
      </div>
    </>
  );
}
