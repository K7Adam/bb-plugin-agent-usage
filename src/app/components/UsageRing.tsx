import type { ReactNode } from "react";
import { experimental_ProviderIcon as ProviderIcon } from "@get-bb/plugin-sdk/app";

import type { ColorMode, IconMode, IconTone, Size } from "../../settings-schema.ts";
import type { ProviderRef } from "../model.ts";
import type { RingState } from "../ring.ts";
import { alarmTrack, COLORS, iconToneOf, tone, type ToneConfig } from "../tone.ts";

export const SCALE: Record<
  Size,
  {
    font: number;
    gap: number;
    pad: string;
    ring: number;
    stroke: number;
    icon: string;
    showName: boolean;
  }
> = {
  compact: { font: 10, gap: 4, pad: "4px 7px", ring: 16, stroke: 1.7, icon: "size-2", showName: false },
  comfortable: { font: 11, gap: 6, pad: "5px 10px", ring: 18, stroke: 1.8, icon: "size-2.5", showName: false },
  large: { font: 12, gap: 7, pad: "6px 12px", ring: 22, stroke: 2, icon: "size-3", showName: true },
};

export type Scale = (typeof SCALE)[Size];

const RADIUS = 10;
const RING_CIRC = 2 * Math.PI * RADIUS;

/** The "!" badge of an exhausted or critical ring: the cue that does not rely on color. */
function AlarmGlyph({ size }: { size: number }) {
  const badge = Math.max(7, Math.round(size * 0.46));
  return (
    <span
      aria-hidden="true"
      className="au-glyph absolute grid place-items-center rounded-full font-bold leading-none ring-1 ring-popover"
      style={{
        width: badge,
        height: badge,
        right: -badge / 4,
        top: -badge / 4,
        fontSize: Math.max(6, badge - 2),
        background: COLORS.critical,
        color: "var(--destructive-foreground)",
      }}
    >
      !
    </span>
  );
}

/**
 * A quota ring: the arc is the share left of the driving window. Exhausted and
 * critical rings get a red track and a "!" badge, a failed read a dashed track
 * and no arc, a stale reading a faded arc. With `meterText` the ring is a meter
 * for assistive technology; without it, it is decoration and the control
 * around it carries the text.
 */
export function UsageRing({
  ring,
  cfg,
  size,
  stroke,
  meterText,
  children,
}: {
  ring: RingState;
  cfg: ToneConfig;
  size: number;
  stroke: number;
  meterText?: string;
  children?: ReactNode;
}) {
  const color = tone(ring.level, cfg);
  const failed = ring.level === "failed";
  const alarm = alarmTrack(ring.level, cfg);
  const semantics =
    meterText === undefined
      ? { "aria-hidden": true as const }
      : failed
        ? { role: "img", "aria-label": meterText }
        : {
            role: "meter",
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": ring.left,
            "aria-valuetext": meterText,
          };
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} {...semantics}>
      <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r={RADIUS}
          fill="none"
          className={alarm ? "au-ring-track au-ring-alarm" : "au-ring-track"}
          stroke={alarm ? COLORS.critical : "currentColor"}
          strokeOpacity={alarm ? (ring.level === "exhausted" ? 0.9 : 0.35) : failed ? 0.55 : 0.15}
          strokeWidth={stroke}
          strokeDasharray={failed ? "2.6 2.4" : undefined}
        />
        {!failed && ring.left > 0 && (
          <circle
            cx="12"
            cy="12"
            r={RADIUS}
            fill="none"
            className="au-ring-arc"
            stroke={color}
            strokeOpacity={ring.asOf === null ? 1 : 0.5}
            strokeWidth={stroke}
            strokeLinecap={ring.left >= 99.5 ? "butt" : "round"}
            strokeDasharray={RING_CIRC}
            strokeDashoffset={RING_CIRC * (1 - ring.left / 100)}
          />
        )}
      </svg>
      {children}
      {(ring.level === "critical" || ring.level === "exhausted") && <AlarmGlyph size={size} />}
    </span>
  );
}

/** What sits inside a ring: the provider icon in the configured tone, a dot, or nothing. */
export function RingContent({
  config,
  provider,
  ring,
  iconClassName,
  dotClassName,
}: {
  config: { iconMode: IconMode; iconTone: IconTone; colorMode: ColorMode; customColor: string };
  provider: ProviderRef;
  ring: RingState;
  iconClassName: string;
  dotClassName: string;
}) {
  const color = tone(ring.level, config);
  if (config.iconMode === "dot") {
    return <span aria-hidden="true" className={dotClassName} style={{ background: color }} />;
  }
  if (config.iconMode !== "icon") return null;
  const iconTone = iconToneOf(config);
  return (
    <span
      aria-hidden="true"
      className={`grid place-items-center ${ring.level === "failed" ? "opacity-60" : ""}`}
      style={
        iconTone === "mono"
          ? { color: COLORS.muted, filter: "grayscale(1)" }
          : iconTone === "ring"
            ? { color }
            : undefined
      }
    >
      <ProviderIcon
        providerKind="agent"
        provider={iconTone === "color" ? provider : { ...provider, strings: null }}
        className={iconClassName}
      />
    </span>
  );
}
