import { useEffect, useState } from "react";
import { experimental_ProviderIcon as ProviderIcon, useSdk } from "@get-bb/plugin-sdk/app";

import { POSITIONS, type Position } from "../../settings-schema.ts";
import { SCALE, UsageRing } from "../components/UsageRing.tsx";
import { useOverlayConfig, useWriteSetting } from "../hooks.ts";
import { toProviderRef, type ProviderRef } from "../model.ts";
import { toggleProvider, type OverlaySettings } from "../overlay-config.ts";
import { PREVIEW_ANCHOR, PREVIEW_HOTSPOT, previewDockAnchor } from "../placement.ts";
import { readableHosts } from "../snapshot.ts";
import { iconToneOf, tone } from "../tone.ts";

const MOCK_LEFTS = [85, 15, 3];
const MOCK_TINTS = ["#D97757", "#10a37f", "#8b5cf6"];

/** WYSIWYG preview: a miniature bb window; the mock pill sits at the
 * configured anchor and glides when it changes. Clicking a zone moves it. */
function PositionPreview({ config, onPick }: { config: OverlaySettings; onPick: (position: Position) => void }) {
  const scale = SCALE[config.size];
  const iconTone = iconToneOf(config);
  return (
    <div className="relative h-44 overflow-hidden rounded-b-xl bg-muted/20">
      {/* fake window chrome */}
      <div className="absolute left-0 top-0 h-full w-9 border-r border-border/60 bg-muted/30" />
      <div className="absolute left-12 right-3 top-3 space-y-1.5">
        <div className="h-1.5 w-3/4 rounded-full bg-muted-foreground/20" />
        <div className="h-1.5 w-1/2 rounded-full bg-muted-foreground/15" />
        <div className="h-1.5 w-2/3 rounded-full bg-muted-foreground/10" />
      </div>
      {/* hotspots */}
      {POSITIONS.map((position) => (
        <button
          key={position}
          title={position}
          onClick={() => onPick(position)}
          className="absolute z-10 rounded-md transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
          style={PREVIEW_HOTSPOT[position]}
        />
      ))}
      {/* the mock pill — docked position wins over the preset slot */}
      <div
        className="absolute z-20 transition-all duration-300 ease-out"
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
          {MOCK_LEFTS.map((left, index) => {
            const color = tone(left, config);
            return (
              <span key={index} className="inline-flex items-center gap-1">
                <UsageRing left={left} color={color} size={scale.ring} stroke={scale.stroke}>
                  {config.iconMode !== "none" && (
                    <span
                      className="size-1 rounded-full"
                      style={{
                        background:
                          config.iconMode === "dot" || iconTone === "ring"
                            ? color
                            : iconTone === "mono"
                              ? "var(--muted-foreground, #a1a1aa)"
                              : MOCK_TINTS[index],
                      }}
                    />
                  )}
                </UsageRing>
                {config.showPercent && <span style={{ color }}>{left}%</span>}
              </span>
            );
          })}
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
      <p className="mb-1.5 px-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
        Visible providers
      </p>
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card/40 p-3">
        {providers.map((provider) => {
          const on = active.has(provider.id);
          return (
            <button
              key={provider.id}
              onClick={() => onChange(toggleProvider(config.providers, allIds, provider.id))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium transition-colors ${
                on
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border text-muted-foreground opacity-60 hover:opacity-100"
              }`}
            >
              <ProviderIcon providerKind="agent" provider={provider.provider} className="size-3" />
              {provider.displayName}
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
  const disabled = config.placement !== "floating";
  const placementText =
    config.placement === "floating" ? "floating pill" : config.placement === "header" ? "thread header" : "off";
  const summary = `${config.form}: ${placementText} · ${config.position} · ${config.orientation} · ${config.size} · ${
    config.minutes <= 0 ? "manual refresh" : `every ${config.minutes}m`
  }`;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <p className="text-2xs text-muted-foreground">
          Click a zone to move the pill on this {config.form}. Each device keeps its own position. Interval, orientation
          and size are configured above.
        </p>
        {saving && <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-primary" />}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card/40">
        <div className={disabled ? "pointer-events-none opacity-40" : ""}>
          <PositionPreview
            config={config}
            onPick={(position) =>
              // A preset choice clears any dragged dock, on this device only.
              config.setLayout({ dock: "", position })
            }
          />
        </div>
        <div className="border-t border-border/60 px-4 py-2 text-2xs text-muted-foreground">
          {summary}
          {disabled ? " · the pill is not used here" : ""}
        </div>
      </div>
      <div className={config.placement === "off" ? "pointer-events-none opacity-40" : ""}>
        <ProviderFilter config={config} onChange={(csv) => void set("overlayProviders", csv)} />
      </div>
    </section>
  );
}
