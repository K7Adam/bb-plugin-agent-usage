import { memo, useState } from "react";
import { experimental_ProviderIcon as ProviderIcon } from "@get-bb/plugin-sdk/app";

import { ago, issueText, resetLong, resetShort, shortLabel, statusText, usd } from "../format.ts";
import { providerTabs, type ProviderEntry, type Snapshot, type UsageWindow } from "../model.ts";
import type { OverlaySettings } from "../overlay-config.ts";
import { SEVERITY, severityTitle, usedTone } from "../tone.ts";

/** One limit window, styled after the built-in panel: label | bar | % | reset.
 * Rows span the shared outer grid so columns align across providers. */
const WindowRow = memo(function WindowRow({ window, cfg }: { window: UsageWindow; cfg: OverlaySettings }) {
  const [expanded, setExpanded] = useState(false);
  const used = Math.max(0, Math.min(100, Math.round(window.usedPercent)));
  const color = usedTone(used, cfg);
  const long = expanded ? resetLong(window.resetsAt) : null;
  const cost =
    window.cost != null
      ? `${usd(window.cost.usedUsdCents, true)} / ${usd(window.cost.limitUsdCents, false)}`
      : `${used}% used`;
  return (
    <button
      type="button"
      className="col-span-full grid grid-cols-subgrid rounded-sm text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      title={`${window.label} · ${resetLong(window.resetsAt) ?? "Reset time not reported"}`}
      aria-expanded={expanded}
      onClick={() => setExpanded((value) => !value)}
    >
      <span className="col-span-full grid h-5 grid-cols-subgrid items-center text-2xs">
        <span className="max-w-20 truncate text-muted-foreground">{shortLabel(window.label)}</span>
        <span className="h-1 min-w-0 overflow-hidden rounded-full bg-border/70">
          <span
            className="block h-full rounded-full transition-[width] duration-500"
            style={{
              width: `${Math.max(2, Math.min(100, used))}%`,
              background: color,
            }}
          />
        </span>
        <span className="text-right tabular-nums" style={{ color }}>
          {used}%
        </span>
        <span aria-hidden="true" className="min-w-9 text-right tabular-nums text-muted-foreground">
          {resetShort(window.resetsAt)}
        </span>
      </span>
      {expanded && (
        <span className="col-span-full pb-1 text-2xs text-muted-foreground">
          {window.label} · {long ?? "Reset time not reported."} · {cost}
        </span>
      )}
    </button>
  );
});

/** Provider section styled after the built-in panel: icon + account + plan
 * badge on one h-5 row, then a shared grid of window rows. */
const ProviderRows = memo(function ProviderRows({
  provider,
  cfg,
  showProvider,
  showHost,
}: {
  provider: ProviderEntry;
  cfg: OverlaySettings;
  showProvider: boolean;
  showHost: boolean;
}) {
  const label = provider.accountEmail ?? provider.displayName;
  return (
    <section
      aria-label={showProvider ? `${provider.displayName} ${label}` : label}
      className="col-span-full grid grid-cols-subgrid py-1 first:pt-0 last:pb-0"
    >
      <div className="col-span-full flex h-5 min-w-0 items-center gap-1.5">
        {showProvider && <ProviderIcon providerKind="agent" provider={provider.provider} className="size-3 shrink-0" />}
        <h3 title={label} className="min-w-0 flex-1 truncate text-2xs font-medium text-foreground">
          {label}
        </h3>
        {(showHost || provider.alsoOnHosts.length > 0) && provider.hostName && (
          <span
            title={provider.alsoOnHosts.length > 0 ? "Same account on these machines, counted once" : undefined}
            className="shrink-0 truncate text-2xs text-muted-foreground"
          >
            {[provider.hostName, ...provider.alsoOnHosts].join(" · ")}
          </span>
        )}
        {provider.planLabel && (
          <span className="shrink-0 rounded-sm bg-border/60 px-1 py-0.5 text-2xs leading-none text-muted-foreground">
            {provider.planLabel}
          </span>
        )}
      </div>
      {provider.issuesOnHosts.length > 0 && (
        <p className="col-span-full truncate text-2xs text-muted-foreground" title="Other machines that report this provider">
          {provider.issuesOnHosts.map(issueText).join(" · ")}
        </p>
      )}
      {provider.status === "ok" ? (
        provider.windows.length > 0 ? (
          provider.windows.map((window) => <WindowRow key={window.label} window={window} cfg={cfg} />)
        ) : (
          <p className="col-span-full text-2xs text-muted-foreground">No usage limits reported for this plan.</p>
        )
      ) : (
        <p className="col-span-full text-2xs text-muted-foreground">{statusText(provider)}</p>
      )}
    </section>
  );
});

function RotateCcw({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`size-3.5 ${spinning ? "animate-spin" : ""}`}
    >
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

function ChevronDown() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-3.5"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function updatedText(snapshot: Snapshot): string {
  if (snapshot.fetchedAt <= 0) return "Not updated yet";
  return `Updated ${ago(snapshot.fetchedAt)}${snapshot.stale ? " · last refresh failed" : ""}`;
}

/** The popup body: provider tabs, every limit window, refresh and close.
 * Shared by the floating pill and the thread-header display. */
export function UsagePanel({
  snapshot,
  loading,
  refresh,
  config,
  tab,
  setTab,
  onClose,
}: {
  snapshot: Snapshot | null;
  loading: boolean;
  refresh: (force?: boolean) => Promise<void>;
  config: OverlaySettings;
  tab: string | null;
  setTab: (tab: string | null) => void;
  onClose: () => void;
}) {
  const allProviders = snapshot?.providers ?? [];
  const uniqueProviders = providerTabs(allProviders, config);
  const multiHost = new Set(allProviders.map((provider) => provider.hostId)).size > 1;
  const hostLabel =
    [...new Set(allProviders.map((provider) => provider.hostName))].filter(Boolean).join(" · ") || null;
  // A selected tab whose provider vanished falls back to "All".
  const activeTab = tab !== null && uniqueProviders.some((provider) => provider.providerId === tab) ? tab : null;
  const visibleProviders =
    activeTab === null ? allProviders : allProviders.filter((provider) => provider.providerId === activeTab);

  return (
    <>
      {/* toolbar — provider tabs like the built-in panel */}
      <div className="flex h-9 min-w-0 items-center gap-1 border-b border-border/60 px-1.5">
        {uniqueProviders.length < 2 ? (
          <span className="px-1.5 text-2xs font-medium">Usage</span>
        ) : (
          <div role="tablist" aria-label="Usage provider" className="flex min-w-0 shrink items-center gap-0.5 overflow-x-auto">
            <button
              type="button"
              role="tab"
              title="All accounts"
              aria-selected={activeTab === null}
              onClick={() => setTab(null)}
              className={`relative flex h-6 shrink-0 items-center justify-center rounded-md px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                activeTab === null ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="text-2xs font-medium">All</span>
            </button>
            {uniqueProviders.map((provider) => {
              const selected = provider.providerId === activeTab;
              const sev = provider.severity;
              return (
                <button
                  key={provider.providerId}
                  type="button"
                  role="tab"
                  title={sev === null ? provider.displayName : severityTitle(provider.displayName, sev, config)}
                  aria-label={provider.displayName}
                  aria-selected={selected}
                  onClick={() => setTab(selected ? null : provider.providerId)}
                  // severity dot hidden on the selected tab and in All view
                  // (mirrors the built-in panel)
                  className={`group/tab relative flex h-6 w-7 shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ProviderIcon
                    providerKind="agent"
                    provider={provider.provider}
                    className={`size-3.5 ${selected ? "" : "opacity-60 group-hover/tab:opacity-100"}`}
                  />
                  {sev !== null && !selected && activeTab !== null && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0.5 top-0.5 size-1.5 rounded-full ring-2 ring-popover"
                      style={{ background: SEVERITY[sev].color }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
        <span className="min-w-0 flex-1" />
        {multiHost && (
          <span className="min-w-0 shrink truncate text-2xs text-muted-foreground">
            {activeTab === null ? "All hosts" : hostLabel}
          </span>
        )}
        <button
          type="button"
          aria-label="Reload provider usage"
          title="Refresh now"
          disabled={loading}
          onClick={() => void refresh(true)}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <RotateCcw spinning={loading} />
        </button>
        <button
          type="button"
          aria-label="Close"
          title="Close"
          onClick={onClose}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown />
        </button>
      </div>
      {/* body — one shared grid so columns align across providers */}
      <div className="grid max-h-[55vh] grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-2 overflow-y-auto px-2 py-1.5">
        {visibleProviders.map((provider) => (
          <ProviderRows
            key={provider.key}
            provider={provider}
            cfg={config}
            showProvider={activeTab === null}
            showHost={multiHost}
          />
        ))}
        {visibleProviders.length === 0 && (
          <p className="col-span-full py-2 text-2xs text-muted-foreground">
            {loading ? "Loading usage…" : "No providers report usage."}
          </p>
        )}
        {snapshot?.error && <p className="col-span-full py-1 text-2xs text-destructive">{snapshot.error}</p>}
      </div>
      {/* footer */}
      <div className="border-t border-border/60 px-2.5 py-1.5 text-2xs text-muted-foreground">
        {snapshot === null ? "Loading…" : updatedText(snapshot)}
        {config.minutes <= 0 ? " · manual mode" : ` · every ${config.minutes}m`}
      </div>
    </>
  );
}
