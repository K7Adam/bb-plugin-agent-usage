import type { OverlaySettings } from "../overlay-config.ts";
import type { RingEntry } from "../summary.ts";
import { textTone } from "../tone.ts";
import { RingContent, UsageRing, type Scale } from "./UsageRing.tsx";

/** One provider's ring in the floating pill. The pill button carries the text for assistive technology. */
export function Chip({
  entry,
  scale,
  cfg,
  hostHint,
}: {
  entry: RingEntry;
  scale: Scale;
  cfg: OverlaySettings;
  /** Set when this provider has chips for different accounts. */
  hostHint: string | null;
}) {
  const { provider, ring } = entry;
  const name = hostHint ? `${provider.displayName} · ${hostHint}` : provider.displayName;
  const pulse = cfg.pulseCritical && (ring.level === "critical" || ring.level === "exhausted");
  return (
    <span
      aria-hidden="true"
      data-provider-id={provider.providerId}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full p-0.5 transition-colors hover:bg-muted/60 ${
        pulse ? "au-pulse" : ""
      }`}
    >
      <UsageRing ring={ring} cfg={cfg} size={scale.ring} stroke={scale.stroke}>
        <RingContent
          config={cfg}
          provider={provider.provider}
          ring={ring}
          iconClassName={scale.icon}
          dotClassName="size-1 rounded-full transition-colors duration-300"
        />
      </UsageRing>
      {scale.showName && <span className="max-w-24 truncate text-muted-foreground">{name}</span>}
      {(scale.showName || cfg.showPercent) && (
        <span className="tabular-nums" style={{ color: textTone(ring.level, cfg) }}>
          {ring.level === "failed" ? "–" : `${ring.left}%`}
        </span>
      )}
    </span>
  );
}
