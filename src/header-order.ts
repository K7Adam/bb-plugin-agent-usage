// Order of the usage rings in the thread header and the composer, and the slot
// they register in. The provider the thread runs on matters most in that
// moment, so it always leads and is never folded into "+n". The rest follow:
// on a phone the ones closest to their limit, on a desktop the pill's order so
// every entry keeps its place. Failed reads go last, except for the thread's
// own provider.
//
// Pure module: runs under node --test.

export interface OrderableRing {
  providerId: string;
  failed: boolean;
  /** Percent of the headline window still left. */
  left: number;
}

export interface HeaderOrderOptions {
  /** The provider of the thread this header belongs to, null when unknown. */
  currentProviderId: string | null;
  compact: boolean;
  /** Entries shown on a compact header before the rest becomes "+n". */
  limit: number;
}

export function orderHeaderRings<T extends OrderableRing>(
  rings: readonly T[],
  { currentProviderId, compact, limit }: HeaderOrderOptions,
): { shown: T[]; hidden: number } {
  const current = rings.filter((ring) => ring.providerId === currentProviderId);
  const others = rings.filter((ring) => ring.providerId !== currentProviderId);
  const rest = compact
    ? [...others].sort((a, b) => Number(a.failed) - Number(b.failed) || a.left - b.left)
    : others;
  const ordered = [...current, ...rest];
  const shown = compact ? ordered.slice(0, Math.max(limit, current.length)) : ordered;
  return { shown, hidden: ordered.length - shown.length };
}

export interface LegacyThreadHeaderActionRegistration<TComponent> {
  id: string;
  title: string;
  component: TComponent;
}

export interface HeaderUsageSlots<TComponent, TSegment> {
  experimental_threadHeaderAction?(registration: LegacyThreadHeaderActionRegistration<TComponent>): void;
  experimental_threadContextSegment?(registration: TSegment): void;
}

/**
 * Registers the thread's usage rings. bb only draws custom content in the
 * header through the legacy `experimental_threadHeaderAction` slot, so it is
 * used while bb still offers it. Without it the rings move to the typed
 * `experimental_threadContextSegment` above the composer, which also draws a
 * component; the typed header thread action only draws an icon and a label.
 */
export function registerHeaderUsageSlot<TComponent, TSegment>(
  slots: HeaderUsageSlots<TComponent, TSegment>,
  legacy: LegacyThreadHeaderActionRegistration<TComponent>,
  segment: TSegment,
): "legacy" | "segment" | "none" {
  if (typeof slots.experimental_threadHeaderAction === "function") {
    slots.experimental_threadHeaderAction(legacy);
    return "legacy";
  }
  if (typeof slots.experimental_threadContextSegment === "function") {
    slots.experimental_threadContextSegment(segment);
    return "segment";
  }
  return "none";
}
