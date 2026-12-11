// React hooks shared by the usage displays and the settings section.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  experimental_usePluginId,
  useRealtimeConnectionState,
  useSdk,
  useSettings,
} from "@get-bb/plugin-sdk/app";

import { createLayoutStore, type DeviceLayout, type FormFactor, type LayoutStorage } from "../device-layout.ts";
import type { ViewportBox } from "../overlay-math.ts";
import type { Snapshot } from "./model.ts";
import type { SettingValues } from "../settings-schema.ts";
import { fallbackLayout, parseOverlayConfig, type OverlayConfig } from "./overlay-config.ts";
import { createUsageStore, loadSnapshot, type UsageSdk, type UsageStore } from "./snapshot.ts";

/** Reactive media query — re-renders when the viewport crosses the query. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** The *visible* box in client coordinates. `window.visualViewport` is the
 * source of truth on mobile: it shrinks when the on-screen keyboard opens
 * (Chrome 108+ resizes-visual default), tracks URL-bar collapse and pinch
 * zoom, and its offset tells us where the visible area sits inside the
 * layout viewport. Falls back to window.inner* on desktop. Keeping every
 * pill position relative to this box is what makes the overlay stay stable
 * while the keyboard opens/closes or the device rotates. */
function readViewport(): ViewportBox {
  if (typeof window === "undefined") return { w: 0, h: 0, offX: 0, offY: 0 };
  const vv = window.visualViewport;
  return vv !== null && vv !== undefined
    ? { w: vv.width, h: vv.height, offX: vv.offsetLeft, offY: vv.offsetTop }
    : { w: window.innerWidth, h: window.innerHeight, offX: 0, offY: 0 };
}

export function useViewportSize(): ViewportBox {
  const [vp, setVp] = useState<ViewportBox>(readViewport);
  useEffect(() => {
    const update = () =>
      setVp((prev) => {
        const next = readViewport();
        return next.w === prev.w && next.h === prev.h && next.offX === prev.offX && next.offY === prev.offY
          ? prev
          : next;
      });
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return vp;
}

/** Phone-width viewports count as mobile, as the pill's compact mode always did. */
const MOBILE_QUERY = "(max-width: 520px)";
/** Tells other components in this window that the stored layout changed. */
const LAYOUT_EVENT = "agent-usage:layout-changed";

export function useFormFactor(): FormFactor {
  return useMediaQuery(MOBILE_QUERY) ? "mobile" : "desktop";
}

function browserStorage(): LayoutStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const layouts = createLayoutStore();

/** This device's pill position for its form factor, seeded from the shared settings. */
export function useDeviceLayout(form: FormFactor, fallback: DeviceLayout): [DeviceLayout, (layout: DeviceLayout) => void] {
  const [layout, setState] = useState(() => layouts.read(browserStorage(), form, fallback));
  // Primitive deps: the fallback object is rebuilt every render.
  const { dock: fallbackDock, position: fallbackPosition } = fallback;
  useEffect(() => {
    const seed = { dock: fallbackDock, position: fallbackPosition };
    const sync = () =>
      setState((prev) => {
        const next = layouts.read(browserStorage(), form, seed);
        return next.dock === prev.dock && next.position === prev.position ? prev : next;
      });
    sync();
    // other tabs of this browser, and other components of this window
    window.addEventListener("storage", sync);
    window.addEventListener(LAYOUT_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(LAYOUT_EVENT, sync);
    };
  }, [form, fallbackDock, fallbackPosition]);
  const setLayout = useCallback(
    (next: DeviceLayout) => {
      layouts.write(browserStorage(), form, next);
      setState(next);
      window.dispatchEvent(new Event(LAYOUT_EVENT));
    },
    [form],
  );
  return [layout, setLayout];
}

export function useOverlayConfig(): OverlayConfig {
  const { values } = useSettings();
  const form = useFormFactor();
  // The shared settings only seed a device that has no position of its own.
  const [layout, setLayout] = useDeviceLayout(form, fallbackLayout(values));
  // Keyed on the settings' content, not their identity, so the config (and the
  // memoized rows that take it as a prop) stay the same until a setting changes.
  const valuesKey = JSON.stringify(values ?? null);
  const stableValues = useMemo(() => JSON.parse(valuesKey) as SettingValues, [valuesKey]);
  return useMemo(
    () => ({ ...parseOverlayConfig(stableValues, layout, form), setLayout }),
    [stableValues, layout, form, setLayout],
  );
}

let sharedStore: UsageStore | null = null;

/** One store for the whole app, so every display shares a snapshot and a request. */
function usageStore(sdk: UsageSdk): UsageStore {
  sharedStore ??= createUsageStore((force) => loadSnapshot(sdk, force));
  return sharedStore;
}

/** Polls usage while `active`: on the configured interval, when the window
 * becomes visible again, after a dropped connection and when hosts change. */
export function useUsageSnapshot(active: boolean, minutes: number) {
  const sdk = useSdk();
  const store = usageStore(sdk);
  const connection = useRealtimeConnectionState();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(store.snapshot);
  const [loading, setLoading] = useState(false);
  const lastFetch = useRef(store.snapshot?.fetchedAt ?? 0);

  useEffect(
    () =>
      store.subscribe((next) => {
        lastFetch.current = next.fetchedAt;
        setSnapshot(next);
      }),
    [store],
  );

  const refresh = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const next = await store.load(force);
        lastFetch.current = next.fetchedAt;
        setSnapshot(next);
      } finally {
        setLoading(false);
      }
    },
    [store],
  );

  const intervalMs = minutes * 60_000;
  const stale = useCallback(() => Date.now() - lastFetch.current >= intervalMs, [intervalMs]);

  // Poll only while the window is visible; re-fetch on focus when stale.
  useEffect(() => {
    if (!active) return;
    if (!document.hidden) void refresh();
    const onVisible = () => {
      if (!document.hidden && stale()) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    if (intervalMs <= 0) {
      return () => document.removeEventListener("visibilitychange", onVisible);
    }
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, intervalMs);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, intervalMs, refresh, stale]);

  // Recover after a dropped realtime connection.
  useEffect(() => {
    if (active && connection === "connected" && stale()) void refresh();
  }, [active, connection, refresh, stale]);

  // Refetch when hosts connect or disconnect.
  useEffect(() => {
    if (!active) return;
    return sdk.subscribe({
      event: "host:changed",
      callback: () => {
        if (!document.hidden) void refresh();
      },
    });
  }, [sdk, active, refresh]);

  return { snapshot, loading, refresh };
}

/** Calls `onEscape` on the Escape key while `open`. */
export function useEscape(open: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onEscape]);
}

export function useWriteSetting() {
  const sdk = useSdk();
  const pluginId = experimental_usePluginId();
  const [saving, setSaving] = useState(false);
  const set = useCallback(
    async (key: string, value: string | number | boolean) => {
      setSaving(true);
      try {
        await sdk.plugins.updateSettings({ pluginId, values: { [key]: value } });
      } finally {
        setSaving(false);
      }
    },
    [sdk, pluginId],
  );
  return { set, saving };
}
