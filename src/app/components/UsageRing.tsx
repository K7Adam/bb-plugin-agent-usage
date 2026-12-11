import type { ReactNode } from "react";
import { experimental_ProviderIcon as ProviderIcon } from "@get-bb/plugin-sdk/app";

import type { ColorMode, IconMode, IconTone, Size } from "../../settings-schema.ts";
import type { ProviderRef } from "../model.ts";
import { iconToneOf } from "../tone.ts";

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

const RING_CIRC = 2 * Math.PI * 10;

export function UsageRing({
  left,
  color,
  size,
  stroke,
  children,
}: {
  left: number;
  color: string;
  size: number;
  stroke: number;
  children?: ReactNode;
}) {
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth={stroke} />
        <circle
          cx="12"
          cy="12"
          r="10"
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap={left >= 99.5 ? "butt" : "round"}
          strokeDasharray={RING_CIRC}
          strokeDashoffset={RING_CIRC * (1 - left / 100)}
          style={{
            transition: "stroke-dashoffset 600ms ease-out, stroke 300ms ease",
          }}
        />
      </svg>
      {children}
    </span>
  );
}

/** What sits inside a ring: the provider icon in the configured tone, a dot, or nothing. */
export function RingContent({
  config,
  provider,
  color,
  iconClassName,
  dotClassName,
}: {
  config: { iconMode: IconMode; iconTone: IconTone; colorMode: ColorMode };
  provider: ProviderRef;
  color: string;
  iconClassName: string;
  dotClassName: string;
}) {
  if (config.iconMode === "dot") {
    return <span className={dotClassName} style={{ background: color }} />;
  }
  if (config.iconMode !== "icon") return null;
  const iconTone = iconToneOf(config);
  return (
    <span
      className="grid place-items-center"
      style={
        iconTone === "mono"
          ? { color: "var(--muted-foreground, #a1a1aa)", filter: "grayscale(1)" }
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
