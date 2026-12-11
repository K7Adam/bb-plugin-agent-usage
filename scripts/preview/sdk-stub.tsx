// The parts of `@get-bb/plugin-sdk/app` the usage displays call, backed by
// the preview fixtures. The preview bundle aliases the SDK module to this file.
// Dev only, never shipped.

import { lazy, useSyncExternalStore, type ComponentType } from "react";

import { observationOf, providersOf, resourcesOf, type Scenario } from "./fixtures.ts";

const params = new URLSearchParams(location.search);
const scenario = (params.get("scenario") ?? "ok") as Scenario;
export const focusProviderId = params.get("focus") ?? "codex";

let settings: Record<string, unknown> = {
  overlayPlacementDesktop: params.get("placement") ?? "floating",
  overlayPlacementMobile: params.get("placement") ?? "header",
  overlayPulseCritical: true,
  overlayShowPercent: params.get("percent") === "1",
};
const watchers = new Set<() => void>();

function watchSettings(listener: () => void) {
  watchers.add(listener);
  return () => watchers.delete(listener);
}

export function useSettings() {
  const values = useSyncExternalStore(watchSettings, () => settings);
  return { values };
}

const sdk = {
  hosts: { list: async () => [{ id: "h1", name: "Workstation", status: "connected", type: "local" }] },
  providers: {
    list: async () => providersOf(scenario).map(({ id, displayName }) => ({ id, displayName })),
  },
  system: { usageLimits: async () => ({}) },
  plugins: {
    experimental_discoverRpc: async () => [{ pluginId: "fixture", displayName: "Fixture" }],
    callRpc: async ({ method, input, outputSchema }: { method: string; input: { resourceId?: string }; outputSchema: { parse(value: unknown): unknown } }) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (method.endsWith("listResources")) return outputSchema.parse({ label: "Fixture", resources: resourcesOf(scenario) });
      return outputSchema.parse(observationOf(scenario, input.resourceId ?? "", Date.now()));
    },
    updateSettings: async ({ values }: { values: Record<string, unknown> }) => {
      settings = { ...settings, ...values };
      for (const watcher of watchers) watcher();
    },
  },
  subscribe: () => () => {},
};

export const useSdk = () => sdk;
export const useRealtimeConnectionState = () => "connected";
export const experimental_usePluginId = () => "agent-usage";
export const experimental_showErrorToast = ({ error }: { error: unknown }) => console.error(error);
export const experimental_useSidebarThreads = () => ({ threads: [{ id: "t1", providerId: focusProviderId }] });
export const useComposer = () => ({ selection: { providerId: focusProviderId } });
export const definePluginApp = (setup: unknown) => setup;
// oxlint-disable-next-line typescript/no-explicit-any -- the SDK signature
export function experimental_lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(load);
}

const INITIALS: Record<string, string> = {
  "claude-code": "C",
  codex: "X",
  "devin-cli": "D",
  "acp-antigravity": "A",
  "acp-opencode": "O",
  "acp-grok": "G",
  "acp-hermes-agent": "H",
};

/** A letter in place of bb's provider icon. */
export function experimental_ProviderIcon({ provider, className }: { provider: { id: string }; className?: string }) {
  return (
    <span
      className={className}
      style={{ display: "inline-grid", placeItems: "center", fontSize: "7px", fontWeight: 700, lineHeight: 1 }}
    >
      {INITIALS[provider.id] ?? "?"}
    </span>
  );
}
