import { useCallback, useEffect, useMemo, useState } from "react";
import {
  experimental_useSidebarThreads,
  type PluginThreadAction,
  type PluginThreadActionDataInput,
  type PluginThreadActionItemInput,
} from "@get-bb/plugin-sdk/app";

import { UsagePanel } from "../components/UsagePanel.tsx";
import { UsageSheet } from "../components/UsageSheet.tsx";
import { buildHeaderActionItem, HEADER_PANEL_EVENT } from "../header-action.ts";
import { useEscape, useOverlayConfig, useUsageSnapshot, useViewportSize } from "../hooks.ts";
import type { Snapshot } from "../model.ts";
import type { OverlayConfig } from "../overlay-config.ts";
import { cornerPopoverStyle, sheetStyle } from "../placement.ts";

export interface HeaderUsageActionData {
  active: boolean;
  config: OverlayConfig;
  snapshot: Snapshot | null;
  loading: boolean;
  providerByThreadId: ReadonlyMap<string, string>;
}

/**
 * Shared app-wide data hook for the `experimental_threadAction` header button.
 * Runs once for the app (never per thread), sharing the same snapshot store as
 * the floating pill and header dialog.
 */
export function useUsageHeaderActionData(_input: PluginThreadActionDataInput): HeaderUsageActionData {
  const config = useOverlayConfig();
  const active = config.placement === "header";
  const { snapshot, loading } = useUsageSnapshot(active, config.minutes);
  const { threads } = experimental_useSidebarThreads();
  const providerByThreadId = useMemo(() => {
    const map = new Map<string, string>();
    for (const thread of threads) {
      if (thread.providerId) map.set(thread.id, thread.providerId);
    }
    return map;
  }, [threads]);
  return { active, config, snapshot, loading, providerByThreadId };
}

export function usageHeaderActionItem({
  thread,
  data,
}: PluginThreadActionItemInput<HeaderUsageActionData>): PluginThreadAction | null {
  if (!data.active) return null;
  return buildHeaderActionItem(
    {
      config: data.config,
      snapshot: data.snapshot,
      loading: data.loading,
      currentProviderId: data.providerByThreadId.get(thread.id) ?? null,
    },
    () => {
      window.dispatchEvent(new Event(HEADER_PANEL_EVENT));
    },
  );
}

/**
 * Panel opened by the `experimental_threadAction` header button. Mounted once
 * inside `experimental_appOverlay` so it inherits the plugin's scoped styles
 * and renders a bottom sheet on phones or a top-right card on desktop.
 */
export function UsageHeaderDialog() {
  const config = useOverlayConfig();
  const active = config.placement === "header";
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const { snapshot, loading, refresh } = useUsageSnapshot(active && open, config.minutes);
  const vp = useViewportSize();
  const compact = config.form === "mobile";

  const close = useCallback(() => setOpen(false), []);
  useEscape(open, close);

  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);

  useEffect(() => {
    const onToggle = () => {
      setOpen((wasOpen) => {
        if (!wasOpen) setTab(null);
        return !wasOpen;
      });
    };
    window.addEventListener(HEADER_PANEL_EVENT, onToggle);
    return () => window.removeEventListener(HEADER_PANEL_EVENT, onToggle);
  }, []);

  if (!active || !open) return null;

  return (
    <UsageSheet compact={compact} style={compact ? sheetStyle(vp) : cornerPopoverStyle(vp)} onClose={close}>
      <UsagePanel
        snapshot={snapshot}
        loading={loading}
        refresh={refresh}
        config={config}
        tab={tab}
        setTab={setTab}
        onClose={close}
      />
    </UsageSheet>
  );
}
