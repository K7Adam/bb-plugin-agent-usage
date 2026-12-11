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

export const SETTINGS = {
  devinCommand: {
    type: "string",
    label: "Devin CLI command",
    description: "The `devin` executable: a name on PATH or an absolute path. bb runs `<command> acp`.",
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
    default: 2,
  },
  overlayPosition: {
    type: "select",
    label: "Usage pill position (default)",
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
    label: "Usage pill orientation",
    options: [...ORIENTATIONS],
    experimental_optionLabels: {
      horizontal: "Horizontal",
      vertical: "Vertical",
    },
    default: "horizontal",
  },
  overlaySize: {
    type: "select",
    label: "Usage pill size",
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
    label: "Show percent next to rings",
    description: "Display the remaining quota as a number beside each ring. Floating pill only.",
    default: false,
  },
  overlayHeadline: {
    type: "select",
    label: "Usage headline window",
    description: "Which limit window drives each ring.",
    options: [...HEADLINES],
    experimental_optionLabels: {
      weekly: "Weekly window (or first)",
      tightest: "Tightest window",
      first: "First window",
    },
    default: "weekly",
  },
  overlayWarnBelow: {
    type: "number",
    label: "Warn below (% remaining)",
    description: "Windows at or below this show amber.",
    default: 20,
  },
  overlayCritBelow: {
    type: "number",
    label: "Critical below (% remaining)",
    description: "Windows at or below this show red and can pulse.",
    default: 5,
  },
  overlayOpacity: {
    type: "select",
    label: "Usage pill opacity",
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
    label: "Pulse critical chips",
    description: "Chips at or below the critical threshold pulse gently. Floating pill only.",
    default: false,
  },
  overlayMobileCompact: {
    type: "boolean",
    label: "Compact on small screens",
    description: "Shrink the pill to its compact size on viewports ≤ 520px (phones, narrow windows).",
    default: true,
  },
  overlayDock: {
    type: "string",
    label: "Custom dock position (default)",
    description:
      "Starting dock for a device that has not been arranged yet, format edge:fraction (e.g. right:0.62). Dragging no longer writes it: each device keeps its own position.",
    default: "",
  },
  overlayProviders: {
    type: "string",
    label: "Providers shown in usage displays",
    description: "Comma-separated provider ids to show. Empty shows every provider that reports usage.",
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

/** Allowed range of each number setting. */
export const NUMBER_RANGES = {
  overlayRefreshMinutes: { min: 0, max: 1440 },
  overlayWarnBelow: { min: 0, max: 100 },
  overlayCritBelow: { min: 0, max: 100 },
} as const satisfies Partial<Record<SettingKey, { min: number; max: number }>>;

type NumberKey = keyof typeof NUMBER_RANGES;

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
