// The plugin's settings in one place: keys, option lists, labels and defaults.
// server.ts registers them with bb, the app parses the synced values with the
// same option lists and defaults, so a renamed key or option cannot drift
// between the two.
//
// Pure module: no React, no DOM, no SDK runtime import, so it runs under
// node --test and bundles into both the server and the app.

import type { PluginSettingDescriptor } from "@get-bb/plugin-sdk";
import * as z from "zod/mini";

export const PROCESS_MODELS = ["default", "daemon", "in-process"] as const;
export const PLACEMENTS = ["floating", "header", "off"] as const;
export const POSITIONS = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;
export const ORIENTATIONS = ["horizontal", "vertical"] as const;
export const SIZES = ["compact", "comfortable", "large"] as const;
export const COLOR_MODES = ["adaptive", "monochrome", "severity", "accent", "custom"] as const;
export const ICON_TONES = ["auto", "color", "mono", "ring"] as const;
export const ICON_MODES = ["icon", "dot", "none"] as const;
export const HEADLINES = ["weekly", "tightest", "first"] as const;
export const OPACITIES = ["100", "85", "70", "55"] as const;

export type Placement = (typeof PLACEMENTS)[number];
export type Position = (typeof POSITIONS)[number];
export type Orientation = (typeof ORIENTATIONS)[number];
export type Size = (typeof SIZES)[number];
export type ColorMode = (typeof COLOR_MODES)[number];
export type IconTone = (typeof ICON_TONES)[number];
export type IconMode = (typeof ICON_MODES)[number];
export type Headline = (typeof HEADLINES)[number];

/** A CSS hex color: 3, 4, 6 or 8 hex digits. */
export const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** A dock position, edge:fraction with the fraction in 0..1. */
export const DOCK_PATTERN = /^(left|right|top|bottom):(0(?:\.\d+)?|1(?:\.0+)?)$/;
/** Comma-separated provider ids, spaces around the commas allowed. */
const PROVIDER_LIST_PATTERN = /^\s*[\w.:-]+\s*(?:,\s*[\w.:-]+\s*)*$/;

/** Allowed range of each number setting. */
export const NUMBER_RANGES = {
  overlayRefreshMinutes: { min: 0, max: 1440 },
  overlayWarnBelow: { min: 0, max: 100 },
  overlayCritBelow: { min: 0, max: 100 },
} as const;

type NumberKey = keyof typeof NUMBER_RANGES;

// Validators bb runs on a proposed value before it stores it. They only
// validate: the app still parses every value defensively, since values stored
// before these validators existed are not re-checked.
function rangeSchema(key: NumberKey) {
  const { min, max } = NUMBER_RANGES[key];
  const message = `Enter a number from ${min} to ${max}.`;
  return z.number(message).check(z.gte(min, message), z.lte(max, message));
}

function patternSchema(pattern: RegExp, message: string, allowEmpty: boolean) {
  return z.string().check(z.refine((value) => (allowEmpty && value.trim() === "") || pattern.test(value.trim()), message));
}

export const SETTINGS = {
  devinCommand: {
    type: "string",
    label: "Devin CLI command",
    description:
      "The `devin` executable: a name on PATH or an absolute path. bb runs `<command> acp`. New threads use a changed command at once, the health check, usage read and model list after `bb plugin reload agent-usage`.",
    default: "devin",
  },
  devinProcessModel: {
    type: "select",
    label: "Devin process model",
    description:
      "Where Devin's local agents run for new threads: devin's own default, the shared background daemon, or inside each `devin acp` process.",
    options: [...PROCESS_MODELS],
    experimental_optionLabels: { default: "Devin default", daemon: "Background daemon", "in-process": "In-process" },
    default: "default",
  },
  devinRefusalFallback: {
    type: "string",
    label: "Devin refusal fallback models",
    description:
      "Comma-separated models Devin switches to, in order, when a provider refuses a request under its usage policy (`--refusal-fallback`). Empty turns it off.",
    default: "",
  },
  overlayEnabled: {
    type: "boolean",
    label: "Usage display",
    description: "Show the remaining plan quota of every provider that reports usage to bb.",
    default: true,
  },
  overlayPlacementDesktop: {
    type: "select",
    label: "Usage display on desktop",
    description: "Where wide screens show usage: a floating pill, small rings in each thread's header, or nothing.",
    options: ["floating", "header", "off"] satisfies Placement[],
    experimental_optionLabels: { floating: "Floating pill", header: "Thread header", off: "Off" },
    default: "floating" as Placement,
  },
  overlayPlacementMobile: {
    type: "select",
    label: "Usage display on mobile",
    description:
      "Where phones (viewports up to 520px) show usage. The thread header is always visible and covers nothing.",
    options: ["header", "floating", "off"] satisfies Placement[],
    experimental_optionLabels: { header: "Thread header", floating: "Floating pill", off: "Off" },
    default: "header" as Placement,
  },
  overlayRefreshMinutes: {
    type: "number",
    label: "Usage refresh interval (minutes)",
    description:
      "How often usage displays poll provider usage. 0 disables background polling. The details panel's refresh button always works.",
    experimental_schema: rangeSchema("overlayRefreshMinutes"),
    default: 2,
  },
  overlayPosition: {
    type: "select",
    label: "Pill · start position",
    description:
      "Where the pill starts on a device that has not been arranged yet. Dragging the pill, or picking a zone in the preview, stores the position on that device only, separately for desktop and mobile.",
    options: [...POSITIONS],
    experimental_optionLabels: {
      "top-left": "Top left",
      "top-center": "Top center",
      "top-right": "Top right",
      "bottom-left": "Bottom left",
      "bottom-center": "Bottom center",
      "bottom-right": "Bottom right",
    },
    default: "bottom-right",
  },
  overlayOrientation: {
    type: "select",
    label: "Pill · orientation",
    options: [...ORIENTATIONS],
    experimental_optionLabels: {
      horizontal: "Horizontal",
      vertical: "Vertical",
    },
    default: "horizontal",
  },
  overlaySize: {
    type: "select",
    label: "Pill · size",
    options: [...SIZES],
    experimental_optionLabels: {
      compact: "Compact",
      comfortable: "Comfortable",
      large: "Large (shows provider names)",
    },
    default: "comfortable",
  },
  overlayColorMode: {
    type: "select",
    label: "Usage ring color",
    description:
      "adaptive: green→amber→red by remaining quota · monochrome: always neutral · severity: neutral until warn · accent: theme primary · custom: your own color. Warn/critical overrides apply except in monochrome.",
    options: [...COLOR_MODES],
    experimental_optionLabels: {
      adaptive: "Adaptive (green → amber → red)",
      monochrome: "Monochrome (always neutral)",
      severity: "Severity only",
      accent: "Theme accent",
      custom: "Custom color",
    },
    default: "adaptive",
  },
  overlayCustomColor: {
    type: "string",
    label: "Custom ring color (hex)",
    description: "Used when ring color is 'Custom color', e.g. #8b5cf6, #34d399, #f472b6.",
    experimental_schema: patternSchema(HEX_COLOR_PATTERN, "Enter a hex color such as #8b5cf6.", false),
    default: "#8b5cf6",
  },
  overlayIconTone: {
    type: "select",
    label: "Usage icon color",
    description:
      "auto: monochrome icons only when rings are monochrome · color: brand colors · mono: neutral · ring: icon takes the ring's status color.",
    options: [...ICON_TONES],
    experimental_optionLabels: {
      auto: "Auto (follow ring)",
      color: "Brand colors",
      mono: "Monochrome",
      ring: "Match ring tone",
    },
    default: "auto",
  },
  overlayIconMode: {
    type: "select",
    label: "Usage ring content",
    description: "What sits inside each usage ring.",
    options: [...ICON_MODES],
    experimental_optionLabels: {
      icon: "Provider icon",
      dot: "Colored dot",
      none: "Bare ring",
    },
    default: "icon",
  },
  overlayShowPercent: {
    type: "boolean",
    label: "Pill · percent next to rings",
    description: "Show the share left as a number beside each ring of the floating pill.",
    default: false,
  },
  overlayHeadline: {
    type: "select",
    label: "Window that drives each ring",
    description:
      "Tightest: the window with the least left, so a ring answers whether you can keep working on that provider. Weekly and first are for people who want a fixed window.",
    options: [...HEADLINES],
    experimental_optionLabels: {
      tightest: "Tightest window (least left)",
      weekly: "Weekly window (or first)",
      first: "First window",
    },
    default: "tightest",
  },
  overlayWarnBelow: {
    type: "number",
    label: "Warn below (% left)",
    description: "Rings and rows at or below this share left turn amber.",
    experimental_schema: rangeSchema("overlayWarnBelow"),
    default: 20,
  },
  overlayCritBelow: {
    type: "number",
    label: "Critical below (% left)",
    description: "Rings and rows at or below this share left turn red and get a ! badge. A used-up window always counts as critical.",
    experimental_schema: rangeSchema("overlayCritBelow"),
    default: 5,
  },
  overlayOpacity: {
    type: "select",
    label: "Pill · background opacity",
    description: "How much of the page shows through the pill's background. Rings and text stay solid.",
    options: [...OPACITIES],
    experimental_optionLabels: {
      "100": "Solid (100%)",
      "85": "85%",
      "70": "70%",
      "55": "Ghost (55%)",
    },
    default: "100",
  },
  overlayPulseCritical: {
    type: "boolean",
    label: "Pill · pulse critical rings",
    description:
      "Rings at or below the critical threshold pulse three times when they get there. Off when the system asks for reduced motion.",
    default: false,
  },
  overlayMobileCompact: {
    type: "boolean",
    label: "Pill · compact on small screens",
    description: "Shrink the pill to its compact size on viewports up to 520px wide (phones, narrow windows).",
    default: true,
  },
  overlayDock: {
    type: "string",
    label: "Pill · start dock",
    description:
      "Starting dock for a device that has not been arranged yet, format edge:fraction (e.g. right:0.62). Dragging no longer writes it: each device keeps its own position.",
    experimental_schema: patternSchema(DOCK_PATTERN, "Use edge:fraction, e.g. right:0.62, or leave it empty.", true),
    default: "",
  },
  overlayProviders: {
    type: "string",
    label: "Providers shown in usage displays",
    description: "Comma-separated provider ids to show. Empty shows every provider that reports usage.",
    experimental_schema: patternSchema(PROVIDER_LIST_PATTERN, "Use comma-separated provider ids, or leave it empty.", true),
    default: "",
  },
} satisfies Record<string, PluginSettingDescriptor>;

export type SettingKey = keyof typeof SETTINGS;

/** The synced settings as the app receives them: any key may be missing or mistyped. */
export type SettingValues = Readonly<Record<string, unknown>> | null | undefined;

type SelectKey = {
  [K in SettingKey]: (typeof SETTINGS)[K] extends { type: "select" } ? K : never;
}[SettingKey];
export type OptionOf<K extends SelectKey> = (typeof SETTINGS)[K]["options"][number];

const selectParsers = new Map<SelectKey, z.ZodMiniType<string>>();

/** The option a select setting holds, or the setting's default for a missing or unknown value. */
export function optionOf<K extends SelectKey>(key: K, value: unknown): OptionOf<K> {
  let parser = selectParsers.get(key);
  if (parser === undefined) {
    const { options, default: fallback } = SETTINGS[key];
    parser = z.catch(z.enum(options as [string, ...string[]]), fallback);
    selectParsers.set(key, parser);
  }
  return parser.parse(value) as OptionOf<K>;
}

const finiteNumber = z.pipe(
  z.union([z.number(), z.pipe(z.string().check(z.trim(), z.minLength(1)), z.transform(Number))]),
  z.number(),
);

/** A number setting clamped to its range, or the setting's default when missing or not a number. */
export function numberOf(key: NumberKey, value: unknown): number {
  const parsed = finiteNumber.safeParse(value);
  if (!parsed.success) return SETTINGS[key].default;
  const { min, max } = NUMBER_RANGES[key];
  return Math.min(max, Math.max(min, parsed.data));
}
