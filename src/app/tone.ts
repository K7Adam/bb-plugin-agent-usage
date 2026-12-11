// Colors of rings, bars and percent text. Only bb theme tokens, so custom
// themes and light and dark mode apply. Pure module: runs under node --test.
//
// Contrast against bb's default canvas (computed from the oklch values in bb
// 0.52's index CSS): --warning is 2.8:1 on the light canvas and --success 2.5:1,
// both below the 3:1 a ring needs, so arcs use --warning-text and a --success
// darkened toward --foreground (3.7:1 light, 8.8:1 dark). Text uses the *-text
// tokens (4.5:1 or better in both modes) or --foreground.

import type { ColorMode, IconTone } from "../settings-schema.ts";
import type { RingLevel } from "./ring.ts";

export const COLORS = {
  /** Arcs and tracks of critical and exhausted windows. */
  critical: "var(--destructive)",
  criticalText: "var(--destructive-text)",
  warning: "var(--warning-text)",
  warningText: "var(--warning-text)",
  healthy: "color-mix(in oklab, var(--success) 75%, var(--foreground))",
  accent: "var(--primary)",
  neutral: "var(--foreground)",
  muted: "var(--muted-foreground)",
} as const;

export interface ToneConfig {
  colorMode: ColorMode;
  customColor: string;
}

/** Arc color of a ring or bar at `level`. */
export function tone(level: RingLevel, cfg: ToneConfig): string {
  if (level === "failed") return COLORS.muted;
  if (cfg.colorMode === "monochrome") return COLORS.neutral;
  if (level === "critical" || level === "exhausted") return COLORS.critical;
  if (level === "warn") return COLORS.warning;
  switch (cfg.colorMode) {
    case "adaptive":
      return COLORS.healthy;
    case "accent":
      return COLORS.accent;
    case "custom":
      return cfg.customColor;
    default:
      return COLORS.neutral;
  }
}

/** Color of the percent text next to a ring or bar. */
export function textTone(level: RingLevel, cfg: Pick<ToneConfig, "colorMode">): string {
  if (level === "failed") return COLORS.muted;
  if (cfg.colorMode === "monochrome") return COLORS.neutral;
  if (level === "critical" || level === "exhausted") return COLORS.criticalText;
  if (level === "warn") return COLORS.warningText;
  return COLORS.neutral;
}

/** Exhausted and critical rings get a red track, unless the user chose monochrome. */
export function alarmTrack(level: RingLevel, cfg: Pick<ToneConfig, "colorMode">): boolean {
  return (level === "critical" || level === "exhausted") && cfg.colorMode !== "monochrome";
}

/** Resolves the effective icon tone: "auto" follows the ring mode. */
export function iconToneOf(cfg: { iconTone: IconTone; colorMode: ColorMode }): "color" | "mono" | "ring" {
  if (cfg.iconTone !== "auto") return cfg.iconTone;
  return cfg.colorMode === "monochrome" ? "mono" : "color";
}
