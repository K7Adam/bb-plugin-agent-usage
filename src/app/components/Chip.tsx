import { memo } from "react";

import { resetShort, statusText } from "../format.ts";
import { headline, remaining, type ProviderEntry } from "../model.ts";
import type { OverlaySettings } from "../overlay-config.ts";
import { COLORS, tone } from "../tone.ts";
import { HoverTip } from "./HoverTip.tsx";
import { RingContent, UsageRing, type Scale } from "./UsageRing.tsx";

/** One provider's ring in the floating pill. */
export const Chip = memo(function Chip({
  provider,
  scale,
  cfg,
  hostHint,
}: {
  provider: ProviderEntry;
  scale: Scale;
  cfg: OverlaySettings;
  /** Set when this provider has chips for different accounts. */
  hostHint: string | null;
}) {
  const name = hostHint ? `${provider.displayName} · ${hostHint}` : provider.displayName;
  const window = headline(provider, cfg.headlineMode);
  const failed = provider.status !== "ok";
  if (window === null && !failed) return null;
  const left = window === null ? 0 : remaining(window);
  const color = failed ? COLORS.muted : tone(left, cfg);
  const critical = !failed && cfg.pulseCritical && left <= cfg.critBelow;
  const summary =
    failed || window === null
      ? null
      : {
          detail: `${window.label} · ${left}% left${window.resetsAt ? ` · resets in ${resetShort(window.resetsAt)}` : ""}`,
          aria: `${window.label}: ${left}% left`,
        };
  return (
    <HoverTip cfg={cfg} label={name} detail={summary?.detail ?? statusText(provider)}>
      <span
        data-provider-id={provider.providerId}
        aria-label={`${name} · ${summary?.aria ?? statusText(provider)}`}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full p-0.5 transition-colors hover:bg-muted/60 ${
          critical ? "animate-pulse" : ""
        } ${failed ? "opacity-50" : ""}`}
      >
        <UsageRing left={left} color={color} size={scale.ring} stroke={scale.stroke}>
          <RingContent
            config={cfg}
            provider={provider.provider}
            color={color}
            iconClassName={scale.icon}
            dotClassName="size-1 rounded-full transition-colors duration-300"
          />
        </UsageRing>
        {scale.showName && <span className="max-w-24 truncate text-muted-foreground">{provider.displayName}</span>}
        {(scale.showName || cfg.showPercent) && !failed && (
          <span className="transition-colors duration-300" style={{ color }}>
            {left}%
          </span>
        )}
      </span>
    </HoverTip>
  );
});
