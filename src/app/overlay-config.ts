// The usage display's configuration, parsed from the synced plugin settings
// and this device's stored pill layout. Pure module: runs under node --test.

import { placementFor, type DeviceLayout, type FormFactor } from "../device-layout.ts";
import { parseDock, type Dock } from "../overlay-math.ts";
import {
  HEX_COLOR_PATTERN,
  numberOf,
  optionOf,
  SETTINGS,
  type ColorMode,
  type Headline,
  type IconMode,
  type IconTone,
  type Orientation,
  type Placement,
  type Position,
  type SettingValues,
  type Size,
} from "../settings-schema.ts";

export interface OverlaySettings {
  enabled: boolean;
  minutes: number;
  position: Position;
  orientation: Orientation;
  size: Size;
  colorMode: ColorMode;
  customColor: string;
  iconMode: IconMode;
  iconTone: IconTone;
  showPercent: boolean;
  headlineMode: Headline;
  warnBelow: number;
  critBelow: number;
  opacity: number;
  providers: ReadonlySet<string> | null;
  pulseCritical: boolean;
  mobileCompact: boolean;
  dock: Dock | null;
  /** Desktop or phone-width viewport; decides placement and which stored position applies. */
  form: FormFactor;
  /** Where this form factor shows usage: floating pill, thread header, or nowhere. */
  placement: Placement;
}

export interface OverlayConfig extends OverlaySettings {
  /** Stores this device's pill position. Never touches the synced settings. */
  setLayout: (layout: DeviceLayout) => void;
}

/** The starting layout for a device that has not stored one, from the synced settings. */
export function fallbackLayout(values: SettingValues): DeviceLayout {
  return {
    dock: typeof values?.overlayDock === "string" ? values.overlayDock : SETTINGS.overlayDock.default,
    position:
      typeof values?.overlayPosition === "string" ? values.overlayPosition : SETTINGS.overlayPosition.default,
  };
}

/** The provider ids the filter setting shows, or null for every provider. */
export function parseProviderFilter(value: unknown): ReadonlySet<string> | null {
  const csv = typeof value === "string" ? value.trim() : "";
  if (csv === "") return null;
  return new Set(
    csv
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** Minutes between polls: 0 turns polling off, anything else is at least a
 * minute and at most a day. Beyond about 35791 minutes setInterval would
 * overflow and fire every millisecond. */
export function refreshMinutes(value: unknown): number {
  const minutes = numberOf("overlayRefreshMinutes", value);
  return minutes <= 0 ? 0 : Math.max(1, minutes);
}

export function parseOverlayConfig(values: SettingValues, layout: DeviceLayout, form: FormFactor): OverlaySettings {
  return {
    enabled: values?.overlayEnabled !== false,
    minutes: refreshMinutes(values?.overlayRefreshMinutes),
    position: optionOf("overlayPosition", layout.position),
    orientation: optionOf("overlayOrientation", values?.overlayOrientation),
    size: optionOf("overlaySize", values?.overlaySize),
    colorMode: optionOf("overlayColorMode", values?.overlayColorMode),
    customColor: HEX_COLOR_PATTERN.test(String(values?.overlayCustomColor ?? ""))
      ? String(values?.overlayCustomColor)
      : SETTINGS.overlayCustomColor.default,
    iconMode: optionOf("overlayIconMode", values?.overlayIconMode),
    iconTone: optionOf("overlayIconTone", values?.overlayIconTone),
    showPercent: values?.overlayShowPercent === true,
    headlineMode: optionOf("overlayHeadline", values?.overlayHeadline),
    warnBelow: numberOf("overlayWarnBelow", values?.overlayWarnBelow),
    critBelow: numberOf("overlayCritBelow", values?.overlayCritBelow),
    opacity: Math.min(100, Math.max(20, Number(values?.overlayOpacity ?? 100) || 100)),
    providers: parseProviderFilter(values?.overlayProviders),
    pulseCritical: values?.overlayPulseCritical === true,
    mobileCompact: values?.overlayMobileCompact !== false,
    dock: parseDock(layout.dock),
    form,
    placement: placementFor(form, values),
  };
}

/** The filter setting after toggling `id`: "" when every installed provider is on.
 * Ids of providers that are no longer installed are dropped. */
export function toggleProvider(selected: ReadonlySet<string> | null, allIds: readonly string[], id: string): string {
  const next = new Set(selected === null ? allIds : allIds.filter((known) => selected.has(known)));
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next.size === 0 || allIds.every((known) => next.has(known)) ? "" : [...next].join(",");
}
