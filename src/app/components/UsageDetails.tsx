import { memo } from "react";
import { experimental_ProviderIcon as ProviderIcon } from "@get-bb/plugin-sdk/app";

import { ago, asOfText, issueText, resetAt, usd, windowName } from "../format.ts";
import type { ProviderEntry, Snapshot, UsageWindow } from "../model.ts";
import { useNow } from "../hooks.ts";
import type { OverlaySettings } from "../overlay-config.ts";
import { levelOf, orderByUrgency, remaining, ringState, ringValueText, type RingState } from "../ring.ts";
import { alarmTrack, textTone, tone } from "../tone.ts";
import { UsageRing } from "./UsageRing.tsx";

// Separators screen readers read between the visual columns of a row.
function Pause() {
  return <span className="sr-only"> · </span>;
}

/** One limit window: "Fable · 7d", a bar of what is left, "3% left", "resets Sat 14:00". */
const WindowRow = memo(function WindowRow({
  window,
  cfg,
  now,
}: {
  window: UsageWindow;
  cfg: OverlaySettings;
  now: number;
}) {
  const left = remaining(window);
  const level = levelOf(left, cfg);
  const reset = resetAt(window.resetsAt, now);
  return (
    <li className="col-span-full grid min-h-6 grid-cols-subgrid items-center text-2xs pointer-coarse:min-h-8">
      <span className="truncate text-muted-foreground">{windowName(window)}</span>
      <span
        aria-hidden="true"
        className="h-1.5 min-w-8 overflow-hidden rounded-full"
        style={{
          background: alarmTrack(level, cfg)
            ? "color-mix(in oklab, var(--destructive) 35%, transparent)"
            : "color-mix(in oklab, var(--foreground) 14%, transparent)",
        }}
      >
        {left > 0 && (
          <span className="au-bar block h-full rounded-full" style={{ width: `${Math.max(3, left)}%`, background: tone(level, cfg) }} />
        )}
      </span>
      <Pause />
      <span className="text-right font-medium tabular-nums" style={{ color: textTone(level, cfg) }}>
        {left}% left
      </span>
      <Pause />
      <span className="text-right tabular-nums text-muted-foreground">
        {reset === null ? "no reset time" : reset === "now" ? "resetting now" : `resets ${reset}`}
        {window.cost != null && (
          <>
            <Pause />
            <span className="sr-only">
              {usd(window.cost.usedUsdCents, true)} of {usd(window.cost.limitUsdCents, false)} used
            </span>
          </>
        )}
      </span>
    </li>
  );
});

/** One provider account: its ring, name, account and plan, then every window or the reason it has none. */
const ProviderSection = memo(function ProviderSection({
  provider,
  ring,
  cfg,
  now,
  focusLabel,
}: {
  provider: ProviderEntry;
  ring: RingState;
  cfg: OverlaySettings;
  now: number;
  /** Set on the provider in focus: "this thread", "selected provider". */
  focusLabel: string | null;
}) {
  const headingId = `au-provider-${provider.key.replace(/[^\w-]/g, "_")}`;
  const meta = [
    provider.accountEmail,
    provider.planLabel,
    [provider.hostName, ...provider.alsoOnHosts].filter(Boolean).join(" · ") || null,
  ].filter(Boolean);
  return (
    <section aria-labelledby={headingId} className="col-span-full grid grid-cols-subgrid gap-y-0.5 py-1.5">
      <div className="col-span-full flex min-w-0 items-center gap-2">
        <UsageRing ring={ring} cfg={cfg} size={20} stroke={2.2} meterText={ringValueText(provider.displayName, provider, ring, now)}>
          <ProviderIcon providerKind="agent" provider={provider.provider} className="size-2.5" />
        </UsageRing>
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="flex items-baseline gap-1.5 text-xs font-medium text-foreground">
            <span className="truncate">{provider.displayName}</span>
            {focusLabel !== null && (
              <span className="shrink-0 text-2xs font-normal text-muted-foreground">{focusLabel}</span>
            )}
          </h3>
          {meta.length > 0 && <p className="truncate text-2xs text-muted-foreground">{meta.join(" · ")}</p>}
        </div>
        {ring.asOf !== null && (
          <span className="shrink-0 text-2xs text-muted-foreground" title={provider.refreshError ?? undefined}>
            {asOfText(ring.asOf)}
          </span>
        )}
      </div>
      {provider.issuesOnHosts.length > 0 && (
        <p className="col-span-full truncate text-2xs text-muted-foreground">
          {provider.issuesOnHosts.map(issueText).join(" · ")}
        </p>
      )}
      {ring.level === "failed" ? (
        <p className="col-span-full text-2xs text-muted-foreground">{ring.reason}</p>
      ) : (
        <ul className="col-span-full grid grid-cols-subgrid gap-x-2">
          {provider.windows.map((window, index) => (
            <WindowRow key={`${index}:${window.label}`} window={window} cfg={cfg} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
});

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`size-3.5 ${spinning ? "motion-safe:animate-spin" : ""}`}
    >
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className="size-3.5"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

const ICON_BUTTON =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:size-11";

function footerText(snapshot: Snapshot | null, minutes: number, now: number): string {
  const read = snapshot === null || snapshot.fetchedAt <= 0 ? "Not read yet" : `Updated ${ago(snapshot.fetchedAt, now)}`;
  const failed = snapshot?.stale ? ", last refresh failed" : "";
  return `${read}${failed} · ${minutes <= 0 ? "refreshes only on demand" : `refreshes every ${minutes} min`}`;
}

/**
 * The details list shared by the pill, the header rings and the composer:
 * the provider in focus first, then the most urgent, failed reads last.
 */
export function UsageDetails({
  snapshot,
  loading,
  refresh,
  config,
  focusProviderId,
  focusLabel,
  titleId,
  onClose,
}: {
  snapshot: Snapshot | null;
  loading: boolean;
  refresh: (force?: boolean) => Promise<void>;
  config: OverlaySettings;
  focusProviderId: string | null;
  focusLabel?: string;
  titleId: string;
  onClose: () => void;
}) {
  // Mounted only while open: ages and "as of" read the clock then and tick after.
  const now = useNow();
  const visible = (snapshot?.providers ?? []).filter(
    (provider) => config.providers === null || config.providers.has(provider.providerId),
  );
  const ordered = orderByUrgency(
    visible.map((provider) => ({ provider, providerId: provider.providerId, ring: ringState(provider, snapshot, config, now) })),
    focusProviderId,
  );
  return (
    <div className="flex max-h-[inherit] min-h-0 flex-col">
      <div className="flex min-h-10 shrink-0 items-center gap-1 border-b border-border/60 py-1 pl-3 pr-1.5">
        <h2 id={titleId} className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
          Provider usage
        </h2>
        <button
          type="button"
          aria-label={loading ? "Refreshing provider usage" : "Refresh provider usage"}
          disabled={loading}
          onClick={() => void refresh(true)}
          className={ICON_BUTTON}
        >
          <RefreshIcon spinning={loading} />
        </button>
        <button type="button" aria-label="Close provider usage" data-autofocus="" onClick={onClose} className={ICON_BUTTON}>
          <CloseIcon />
        </button>
      </div>
      <div className="grid min-h-0 grid-cols-[minmax(4.5rem,auto)_minmax(2rem,1fr)_auto_auto] gap-x-2 overflow-y-auto overscroll-contain px-3 py-1">
        {ordered.map(({ provider, ring }) => (
          <ProviderSection
            key={provider.key}
            provider={provider}
            ring={ring}
            cfg={config}
            now={now}
            focusLabel={focusLabel !== undefined && provider.providerId === focusProviderId ? focusLabel : null}
          />
        ))}
        {ordered.length === 0 && (
          <p className="col-span-full py-2 text-2xs text-muted-foreground">
            {loading || snapshot === null ? "Loading usage…" : "No provider reports usage."}
          </p>
        )}
        {snapshot?.error && (
          <p role="status" className="col-span-full py-1 text-2xs" style={{ color: "var(--destructive-text)" }}>
            {snapshot.error}
          </p>
        )}
      </div>
      <p className="shrink-0 border-t border-border/60 px-3 py-1.5 text-2xs text-muted-foreground">
        {footerText(snapshot, config.minutes, now)}
      </p>
    </div>
  );
}
