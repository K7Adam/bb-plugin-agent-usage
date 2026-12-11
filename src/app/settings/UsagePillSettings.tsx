import { useEffect, useState } from "react";
import { experimental_ProviderIcon as ProviderIcon, useSdk } from "@get-bb/plugin-sdk/app";

import { POSITIONS, type Position } from "../../settings-schema.ts";
import { SCALE, UsageRing } from "../components/UsageRing.tsx";
import { useOverlayConfig, useWriteSetting } from "../hooks.ts";
import { toProviderRef, type ProviderRef } from "../model.ts";
import { toggleProvider, type OverlaySettings } from "../overlay-config.ts";
import { PREVIEW_ANCHOR, PREVIEW_HOTSPOT, previewDockAnchor } from "../placement.ts";
import { readableHosts } from "../snapshot.ts";
import { levelOf, type RingState } from "../ring.ts";
import { COLORS, textTone, tone } from "../tone.ts";

const MOCK_LEFTS = [85, 15, 0];

const POSITION_NAMES: Record<Position, string> = {
  "top-left": "top left",
  "top-center": "top center",
  "top-right": "top right",
  "bottom-left": "bottom left",
  "bottom-center": "bottom center",
  "bottom-right": "bottom right",
};

/** WYSIWYG preview: a miniature bb window; the mock pill sits at the
 * configured anchor and glides when it changes. Clicking a zone moves it. */
function PositionPreview({ config, onPick }: { config: OverlaySettings; onPick: (position: Position) => void }) {
  const scale = SCALE[config.size];
  const rings = MOCK_LEFTS.map((left): RingState => ({
    level: levelOf(left, config),
    left,
    window: null,
    reason: null,
    asOf: null,
  }));
  return (
    <div className="relative h-44 overflow-hidden rounded-b-xl bg-muted/20">
      {/* fake window chrome */}
      <div aria-hidden="true" className="absolute left-0 top-0 h-full w-9 border-r border-border/60 bg-muted/30" />
      <div aria-hidden="true" className="absolute left-12 right-3 top-3 space-y-1.5">
        <div className="h-1.5 w-3/4 rounded-full bg-muted-foreground/20" />
        <div className="h-1.5 w-1/2 rounded-full bg-muted-foreground/15" />
        <div className="h-1.5 w-2/3 rounded-full bg-muted-foreground/10" />
      </div>
      {/* hotspots */}
      <div role="group" aria-label="Pill position">
        {POSITIONS.map((position) => {
          const current = config.dock === null && config.position === position;
          return (
            <button
              key={position}
              type="button"
              aria-label={`Move the pill ${POSITION_NAMES[position]}`}
              aria-pressed={current}
              onClick={() => onPick(position)}
              className="absolute z-10 rounded-md transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary/40"
              style={PREVIEW_HOTSPOT[position]}
            />
          );
        })}
      </div>
      {/* the mock pill: a dragged dock wins over the preset slot */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out"
        style={previewDockAnchor(config.dock) ?? PREVIEW_ANCHOR[config.position]}
      >
        <div
          className="flex items-center rounded-full border border-border bg-popover/90 shadow-md backdrop-blur-sm"
          style={{
            flexDirection: config.orientation === "vertical" ? "column" : "row",
            gap: scale.gap,
            padding: scale.pad,
            fontSize: scale.font,
          }}
        >
          {rings.map((ring, index) => (
            <span key={index} className="inline-flex items-center gap-1">
              <UsageRing ring={ring} cfg={config} size={scale.ring} stroke={scale.stroke}>
                {config.iconMode !== "none" && (
                  <span
                    className="size-1 rounded-full"
                    style={{ background: config.iconTone === "mono" ? COLORS.muted : tone(ring.level, config) }}
                  />
                )}
              </UsageRing>
              {config.showPercent && <span style={{ color: textTone(ring.level, config) }}>{ring.left}%</span>}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

interface FilterProvider {
  id: string;
  displayName: string;
  provider: ProviderRef;
}

/** Toggle chips for every provider that reports usage — all on = empty list. */
function ProviderFilter({ config, onChange }: { config: OverlaySettings; onChange: (csv: string) => void }) {
  const sdk = useSdk();
  const [providers, setProviders] = useState<FilterProvider[] | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = new Map<string, FilterProvider>();
      try {
        const hosts = await sdk.hosts.list();
        await Promise.all(
          readableHosts(hosts).map(async (host) => {
            try {
              const list = await sdk.providers.list({ hostId: host.id, capability: "usage" });
              for (const provider of list) {
                if (!found.has(provider.id)) {
                  found.set(provider.id, {
                    id: provider.id,
                    displayName: provider.displayName,
                    provider: toProviderRef(provider),
                  });
                }
              }
            } catch {
              // A host that cannot list providers contributes nothing.
            }
          }),
        );
      } catch {
        // hosts.list failed; no filter UI.
      }
      if (live) {
        setProviders([...found.values()].sort((a, b) => a.displayName.localeCompare(b.displayName)));
      }
    })();
    return () => {
      live = false;
    };
  }, [sdk]);

  if (!providers?.length) return null;

  const allIds = providers.map((provider) => provider.id);
  const active = config.providers ?? new Set(allIds);

  return (
    <div>
      <p id="au-filter-label" className="mb-1.5 px-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
        Visible providers
      </p>
      <div
        role="group"
        aria-labelledby="au-filter-label"
        className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card/40 p-3"
      >
        {providers.map((provider) => {
          const on = active.has(provider.id);
          return (
            <button
              key={provider.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(toggleProvider(config.providers, allIds, provider.id))}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 ${
                on
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-dashed border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <ProviderIcon providerKind="agent" provider={provider.provider} className="size-3" />
              {provider.displayName}
              <span aria-hidden="true" className="w-3 text-center">
                {on ? "✓" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function UsagePillSettings() {
  const config = useOverlayConfig();
  const { set, saving } = useWriteSetting();
  const floating = config.placement === "floating";
  const placementText = floating ? "a floating pill" : config.placement === "header" ? "the thread header" : "nowhere";
  const summary = `${config.position} · ${config.orientation} · ${config.size} · ${
    config.minutes <= 0 ? "refreshes only on demand" : `refreshes every ${config.minutes} min`
  }`;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-2xs text-muted-foreground">
          On this {config.form}, usage shows in {placementText}.
          {floating
            ? " Pick a zone to move the pill, or drag it or move it with the arrow keys. Each device keeps its own position."
            : " The pill preview shows once the pill is the display on this device."}
        </p>
        <span role="status" className="shrink-0 text-2xs text-muted-foreground">
          {saving ? "Saving …" : ""}
        </span>
      </div>
      {floating && (
        <div className="overflow-hidden rounded-xl border border-border bg-card/40">
          <PositionPreview
            config={config}
            onPick={(position) =>
              // A preset choice clears any dragged dock, on this device only.
              config.setLayout({ dock: "", position })
            }
          />
          <div className="border-t border-border/60 px-4 py-2 text-2xs text-muted-foreground">{summary}</div>
        </div>
      )}
      {config.placement !== "off" && (
        <ProviderFilter config={config} onChange={(csv) => void set("overlayProviders", csv)} />
      )}
    </section>
  );
}
