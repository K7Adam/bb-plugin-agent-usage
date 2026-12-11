// Color rules for rings, bars and tab dots. Pure module: runs under node --test.

import type { ColorMode, IconTone } from "../settings-schema.ts";
import type { ProviderEntry } from "./model.ts";

export const COLORS = {
  critical: "var(--destructive, #ef4444)",
  warning: "var(--warning, #f59e0b)",
  healthy: "#34d399",
  accent: "var(--primary, #fafafa)",
  neutral: "var(--foreground, #e4e4e7)",
  muted: "var(--muted-foreground, #71717a)",
} as const;

export interface ToneConfig {
  colorMode: ColorMode;
  warnBelow: number;
  critBelow: number;
  customColor: string;
}

/** Ring color for a window with `left` percent remaining. */
export function tone(left: number, cfg: ToneConfig): string {
  if (cfg.colorMode === "monochrome") return COLORS.neutral;
  if (left <= cfg.critBelow) return COLORS.critical;
  if (left <= cfg.warnBelow) return COLORS.warning;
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

/** Bar fill / percent colour, mirroring the built-in panel thresholds. */
export function usedTone(usedPercent: number, cfg: ToneConfig): string {
  const left = 100 - usedPercent;
  if (left <= cfg.critBelow) return COLORS.critical;
  if (left <= cfg.warnBelow) return COLORS.warning;
  if (cfg.colorMode === "custom") return cfg.customColor;
  if (cfg.colorMode === "monochrome") return "var(--foreground, #fafafa)";
  return COLORS.accent;
}

export type Severity = "critical" | "warning";

export const SEVERITY: Record<Severity, { rank: number; color: string }> = {
  critical: { rank: 2, color: COLORS.critical },
  warning: { rank: 1, color: COLORS.warning },
};

export function severityRank(severity: Severity | null): number {
  return severity === null ? 0 : SEVERITY[severity].rank;
}

export type Thresholds = Pick<ToneConfig, "warnBelow" | "critBelow">;

/** The worst window of a provider against the configured thresholds, with the same rule as tone(). */
export function severity(provider: Pick<ProviderEntry, "status" | "windows">, cfg: Thresholds): Severity | null {
  if (provider.status !== "ok") return null;
  const worst = Math.max(0, ...provider.windows.map((w) => w.usedPercent));
  const left = 100 - worst;
  if (left <= cfg.critBelow) return "critical";
  if (left <= cfg.warnBelow) return "warning";
  return null;
}

/** Tooltip of a provider tab that carries a severity dot. */
export function severityTitle(displayName: string, sev: Severity, cfg: Thresholds): string {
  const used = 100 - (sev === "critical" ? cfg.critBelow : cfg.warnBelow);
  return `${displayName}: an account usage window is at least ${used}% used.`;
}

/** Resolves the effective icon tone: "auto" follows the ring mode. */
export function iconToneOf(cfg: { iconTone: IconTone; colorMode: ColorMode }): "color" | "mono" | "ring" {
  if (cfg.iconTone !== "auto") return cfg.iconTone;
  return cfg.colorMode === "monochrome" ? "mono" : "color";
}
