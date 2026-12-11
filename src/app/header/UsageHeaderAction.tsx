import { useCallback, useEffect, useRef, useState } from "react";
import { experimental_usePluginId, experimental_useSidebarThreads } from "@get-bb/plugin-sdk/app";

import { UsagePanel } from "../components/UsagePanel.tsx";
import { RingContent, UsageRing } from "../components/UsageRing.tsx";
import { PluginPortal, UsageSheet } from "../components/UsageSheet.tsx";
import { headerLayout } from "../header-action.ts";
import { useEscape, useOverlayConfig, useUsageSnapshot, useViewportSize } from "../hooks.ts";
import { anchoredPopoverStyle, sheetStyle } from "../placement.ts";

export interface UsageHeaderActionProps {
  threadId?: string;
  isCompactViewport: boolean;
  /** Provider to lead with when there is no existing thread to derive it from. */
  leadProviderId?: string;
  /** Accessible description for the leading provider. */
  currentProviderLabel?: string;
}

/**
 * Usage in the thread header's action row (`experimental_threadHeaderAction`):
 * always visible in a thread, covers no content and never collides with the
 * on-screen keyboard. The row is 48px with 28px controls, so it shows small
 * rings. On a phone the thread's provider leads, the tightest rings follow
 * within the small row, and the rest collapses to "+n". A tap opens
 * the shared panel, as a bottom sheet on a phone and as a popover anchored
 * to the button otherwise.
 */
export function UsageHeaderAction({
  threadId,
  isCompactViewport,
  leadProviderId,
  currentProviderLabel = "this thread",
}: UsageHeaderActionProps) {
  const config = useOverlayConfig();
  const active = config.placement === "header";
  const { snapshot, loading, refresh } = useUsageSnapshot(active, config.minutes);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const vp = useViewportSize();
  const pluginId = experimental_usePluginId();
  const compact = isCompactViewport || config.form === "mobile";
  // The thread's own agent leads the row and is never folded into "+n".
  const { threads } = experimental_useSidebarThreads();
  const currentProviderId = leadProviderId ?? threads.find((thread) => thread.id === threadId)?.providerId ?? null;

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);
  useEscape(open, close);

  // Re-measure the anchor when the viewport moves (rotation, keyboard).
  useEffect(() => {
    if (open) setAnchor(buttonRef.current?.getBoundingClientRect() ?? null);
  }, [open, vp.w, vp.h, vp.offX, vp.offY]);

  if (!active) return null;

  const { all, shown, hidden, ordered } = headerLayout(snapshot, config, { currentProviderId, compact });
  const ringSize = compact ? 18 : 16;
  const label =
    all.length === 0
      ? loading
        ? "Provider usage, loading"
        : "Provider usage"
      : `Provider usage. ${ordered
          .map((ring) =>
            ring.providerId === currentProviderId ? `${ring.summary} (${currentProviderLabel})` : ring.summary,
          )
          .join(". ")}`;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={compact ? undefined : label}
        onClick={() => {
          if (!open) setTab(null);
          setOpen((value) => !value);
        }}
        // 28px tall like the row's other controls, at least 44px wide to tap
        className="flex h-7 min-w-11 items-center justify-center gap-1 rounded-md px-1.5 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {shown.length === 0 ? (
          <span className="text-2xs text-muted-foreground">{loading ? "…" : "Usage"}</span>
        ) : (
          shown.map((ring) => (
            <span key={ring.provider.key} aria-hidden="true" className={ring.failed ? "opacity-50" : undefined}>
              <UsageRing left={ring.left} color={ring.color} size={ringSize} stroke={2}>
                <RingContent
                  config={config}
                  provider={ring.provider.provider}
                  color={ring.color}
                  iconClassName="size-2"
                  dotClassName="size-1 rounded-full"
                />
              </UsageRing>
            </span>
          ))
        )}
        {hidden > 0 && (
          <span aria-hidden="true" className="text-2xs text-muted-foreground">
            +{hidden}
          </span>
        )}
      </button>
      {open && (
        <PluginPortal pluginId={pluginId}>
          <UsageSheet compact={compact} style={compact ? sheetStyle(vp) : anchoredPopoverStyle(anchor, vp)} onClose={close}>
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
        </PluginPortal>
      )}
    </>
  );
}
