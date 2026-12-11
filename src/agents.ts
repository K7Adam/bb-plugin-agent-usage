// Shared by the server entry (provider registration, usage source) and the
// host entry (ACP dialect). Keep it free of Node and SDK imports.

export const DEVIN_PROVIDER_ID = "devin-cli";

// The dialect id names the maintenance hooks registered in host.ts. It must not
// collide with the bridge's built-in dialects (SDK 0.6.255: acp, antigravity, fx,
// grok, omp, opencode).
export const DEVIN_DIALECT_ID = "devin-cli";

/** Where Devin looks for skills (`devin skills paths`), relative to home or the project. */
export const DEVIN_SKILL_ROOTS = {
  user: ["AppData/Roaming/devin/skills", "AppData/Roaming/cognition/skills", ".local/share/devin/skills", ".agents/skills"],
  project: [".devin/skills", ".cognition/skills", ".agents/skills"],
} as const;

export const USAGE_PROVIDER_IDS = [DEVIN_PROVIDER_ID] as const;
export type UsageProviderId = (typeof USAGE_PROVIDER_IDS)[number];

export const PROVIDER_LABELS: Record<UsageProviderId, string> = {
  [DEVIN_PROVIDER_ID]: "Devin",
};

// `devin acp --process-model`: where local agents run. Any other value makes
// devin exit with a usage error, so only these two are ever passed.
export const DEVIN_PROCESS_MODELS = ["daemon", "in-process"] as const;
export type DevinProcessModel = (typeof DEVIN_PROCESS_MODELS)[number];

export interface DevinLaunchOptions {
  processModel?: unknown;
  /** Comma-separated models for `--refusal-fallback`, tried in order. */
  refusalFallback?: unknown;
}

function isDevinProcessModel(value: unknown): value is DevinProcessModel {
  return (DEVIN_PROCESS_MODELS as readonly unknown[]).includes(value);
}

export function parseModelList(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((model) => model.trim())
    .filter((model) => model.length > 0);
}

export function devinLaunchArgs(options: DevinLaunchOptions = {}): string[] {
  const processModel = isDevinProcessModel(options.processModel) ? ["--process-model", options.processModel] : [];
  // The flag repeats once per model; a comma inside one value would be read as part of a model name.
  const refusalFallback = parseModelList(options.refusalFallback).flatMap((model) => ["--refusal-fallback", model]);
  return ["acp", ...processModel, ...refusalFallback];
}

export function isUsageProviderId(value: string): value is UsageProviderId {
  return (USAGE_PROVIDER_IDS as readonly string[]).includes(value);
}
