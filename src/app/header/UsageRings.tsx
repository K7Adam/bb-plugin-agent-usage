import { useCallback, type CSSProperties } from "react";
import {
  experimental_useSidebarThreads,
  useComposer,
  type ExperimentalThreadContextSegmentProps,
} from "@get-bb/plugin-sdk/app";

import { UsageDetails } from "../components/UsageDetails.tsx";
import { RingContent, UsageRing } from "../components/UsageRing.tsx";
import { UsageSurface, type SurfaceAnchor } from "../components/UsageSurface.tsx";
import { TriggerTip, useTriggerTip } from "../components/TriggerTip.tsx";
import { readViewport, useDetailsSurface, useNow, useOverlayConfig, useUsageSnapshot } from "../hooks.ts";
import { dropdownPosition, type Box } from "../placement.ts";
import { summarizeRings, summaryLabel } from "../summary.ts";
import { COLORS } from "../tone.ts";

interface UsageRingsProps {
  /** The provider to lead with: the thread's, or the one selected in a new-thread composer. */
  focusProviderId: string | null;
  /** How the details name that provider: "this thread", "selected provider". */
  focusLabel: string;
  /** Phone width: one ring plus "+n", and the details as a bottom sheet. */
  compact: boolean;
  /** Where the details and the tip open next to the rings (`position-area`). */
  area: string;
  /** The side the fallback placement prefers without anchor positioning. */
  prefer: "below" | "above";
}

/**
 * Usage rings that open the details: in the thread header, above a thread's
 * composer, or in the new-thread composer. On a phone the provider in focus
 * leads and the rest folds into "+n".
 */
function UsageRings({ focusProviderId, focusLabel, compact, area, prefer }: UsageRingsProps) {
  const config = useOverlayConfig();
  const active = config.placement === "header";
  const { snapshot, loading, refresh } = useUsageSnapshot(active, config.minutes);
  const surface = useDetailsSurface();
  const { open, setOpen, close, trigger, anchorName, titleId } = surface;
  const now = useNow(60_000);
  const tip = useTriggerTip(!compact && !open);
  const fallback = useCallback(
    (box: Box, popover: { width: number; height: number }) => dropdownPosition(box, popover, readViewport(), prefer),
    [prefer],
  );

  if (!active) return null;

  const summary = summarizeRings(snapshot, config, { focusProviderId, compact, now });
  const label = summaryLabel(summary, { focusProviderId, focusLabel, loading });
  const ringSize = compact ? 18 : 16;
  const anchor: SurfaceAnchor = { name: anchorName, area, fallback };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        {...tip.triggerProps}
        onClick={() => {
          tip.hide();
          setOpen((value) => !value);
        }}
        className="au-anchor relative flex h-7 min-w-11 items-center justify-center gap-1 rounded-md px-1.5 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']"
        style={{ "--au-anchor": anchorName } as CSSProperties}
      >
        {summary.shown.length === 0 ? (
          <span className="text-2xs text-muted-foreground">{loading ? "Usage …" : "Usage"}</span>
        ) : (
          summary.shown.map((entry) => (
            <UsageRing key={entry.provider.key} ring={entry.ring} cfg={config} size={ringSize} stroke={2}>
              <RingContent
                config={config}
                provider={entry.provider.provider}
                ring={entry.ring}
                iconClassName="size-2"
                dotClassName="size-1 rounded-full"
              />
            </UsageRing>
          ))
        )}
        {summary.hidden > 0 && (
          <span
            aria-hidden="true"
            className="text-2xs font-medium tabular-nums"
            style={{ color: summary.hiddenAlarm ? COLORS.criticalText : COLORS.muted }}
          >
            +{summary.hidden}
            {summary.hiddenAlarm ? " !" : ""}
          </span>
        )}
      </button>
      <TriggerTip
        visible={tip.visible}
        anchorName={anchorName}
        area={area}
        lines={summary.ordered.map((entry) => entry.text)}
        tipProps={tip.tipProps}
      />
      <UsageSurface open={open} compact={compact} trigger={trigger} anchor={anchor} titleId={titleId} onClose={close}>
        <UsageDetails
          snapshot={snapshot}
          loading={loading}
          refresh={refresh}
          config={config}
          focusProviderId={focusProviderId}
          focusLabel={focusLabel}
          titleId={titleId}
          onClose={close}
        />
      </UsageSurface>
    </>
  );
}

function useThreadProviderId(threadId: string | undefined): string | null {
  const { threads } = experimental_useSidebarThreads();
  return threads.find((thread) => thread.id === threadId)?.providerId ?? null;
}

/** Props bb passes to the legacy `experimental_threadHeaderAction` slot. */
export interface ThreadHeaderUsageProps {
  threadId?: string;
  isCompactViewport: boolean;
}

/** The rings in a thread's header, next to bb's own header actions. */
export function ThreadHeaderUsage({ threadId, isCompactViewport }: ThreadHeaderUsageProps) {
  const config = useOverlayConfig();
  return (
    <UsageRings
      focusProviderId={useThreadProviderId(threadId)}
      focusLabel="this thread"
      compact={isCompactViewport || config.form === "mobile"}
      area="block-end span-inline-start"
      prefer="below"
    />
  );
}

/** The rings in the context row above a thread's composer, where bb has no header slot for them. */
export function ThreadContextUsage({ threadId }: ExperimentalThreadContextSegmentProps) {
  const config = useOverlayConfig();
  return (
    <UsageRings
      focusProviderId={useThreadProviderId(threadId)}
      focusLabel="this thread"
      compact={config.form === "mobile"}
      area="block-start span-inline-end"
      prefer="above"
    />
  );
}

/** The rings in the new-thread composer's action row; the selected provider leads. */
export function NewThreadUsage() {
  const config = useOverlayConfig();
  const composer = useComposer();
  return (
    <UsageRings
      focusProviderId={composer.selection?.providerId ?? null}
      focusLabel="selected provider"
      compact={config.form === "mobile"}
      area="block-start span-inline-start"
      prefer="above"
    />
  );
}
