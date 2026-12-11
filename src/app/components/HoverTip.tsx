import type { ReactNode } from "react";

import type { Orientation, Position } from "../../settings-schema.ts";
import { useMediaQuery } from "../hooks.ts";
import { tooltipAnchor, tooltipOrigin } from "../placement.ts";

/** Pure-CSS hover tooltip styled like the built-in one (inverted colours,
 * fade + scale in). No JS state — group-hover drives it. */
export function HoverTip({
  cfg,
  label,
  detail,
  children,
}: {
  cfg: { orientation: Orientation; position: Position };
  label: string;
  detail: string;
  children: ReactNode;
}) {
  // Touch devices have no hover — a tap would flash the tooltip on the way to
  // opening the popup, so skip it entirely there.
  const canHover = useMediaQuery("(hover: hover)");
  return (
    <span className="relative group/tip">
      {children}
      {canHover && (
        <span role="tooltip" className="pointer-events-none absolute z-50 whitespace-nowrap" style={tooltipAnchor(cfg)}>
          <span
            className="block scale-90 opacity-0 transition-all duration-150 ease-out group-hover/tip:scale-100 group-hover/tip:opacity-100"
            style={{ transformOrigin: tooltipOrigin(cfg) }}
          >
            <span className="block rounded-md bg-primary px-2.5 py-1 text-xs text-primary-foreground shadow-md">
              <span className="block font-medium leading-tight">{label}</span>
              <span className="block leading-tight opacity-80">{detail}</span>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
