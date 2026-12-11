// Usage fixtures for the preview harness: one scenario per ring state, as
// provider-usage.v1 resources and observations. Dev only, never shipped.

export const SCENARIOS = ["ok", "warn", "critical", "exhausted", "failed", "stale", "many"] as const;
export type Scenario = (typeof SCENARIOS)[number];

interface FixtureWindow {
  label: string;
  kind?: string;
  model?: string | null;
  usedPercent: number;
  /** Hours from now. */
  resetsIn: number;
}

interface FixtureProvider {
  id: string;
  displayName: string;
  status?: string;
  message?: string;
  plan?: string;
  windows?: FixtureWindow[];
}

const HOUR = 3_600_000;

const claude = (fable: number, weekly = 40, session = 20): FixtureProvider => ({
  id: "claude-code",
  displayName: "Claude Code",
  plan: "max",
  windows: [
    { label: "Current session", kind: "five-hour", usedPercent: session, resetsIn: 2 },
    { label: "Weekly limit", kind: "weekly", usedPercent: weekly, resetsIn: 70 },
    { label: "Fable", kind: "weekly", model: "fable", usedPercent: fable, resetsIn: 50 },
  ],
});
const codex = (weekly = 30): FixtureProvider => ({
  id: "codex",
  displayName: "Codex",
  plan: "pro",
  windows: [
    { label: "5 hours", kind: "five-hour", usedPercent: 10, resetsIn: 3 },
    { label: "Weekly", kind: "weekly", usedPercent: weekly, resetsIn: 100 },
  ],
});
const devin = (daily = 20, weekly = 35): FixtureProvider => ({
  id: "devin-cli",
  displayName: "Devin",
  windows: [
    { label: "Daily quota", kind: "daily", usedPercent: daily, resetsIn: 9 },
    { label: "Weekly quota", kind: "weekly", usedPercent: weekly, resetsIn: 120 },
  ],
});
const antigravity = (weekly = 30): FixtureProvider => ({
  id: "acp-antigravity",
  displayName: "Antigravity",
  windows: [
    { label: "Gemini Models: 5h Limit", usedPercent: 5, resetsIn: 4 },
    { label: "Gemini Models: Weekly Limit", usedPercent: weekly, resetsIn: 90 },
  ],
});

export function providersOf(scenario: Scenario): FixtureProvider[] {
  switch (scenario) {
    case "ok":
    case "stale":
      return [claude(50), codex(), devin()];
    case "warn":
      return [claude(85), codex(82), devin()];
    case "critical":
      return [claude(97), codex(), devin(96)];
    case "exhausted":
      return [claude(60), codex(), devin(30, 100), antigravity(100)];
    case "failed":
      return [
        claude(50),
        { id: "codex", displayName: "Codex", status: "unauthenticated" },
        { id: "devin-cli", displayName: "Devin", status: "error", message: "Rate limited, try again in a minute" },
      ];
    case "many":
      return [
        claude(97),
        codex(82),
        devin(30, 100),
        antigravity(40),
        { id: "acp-opencode", displayName: "OpenCode", status: "unauthenticated" },
        {
          id: "acp-grok",
          displayName: "Grok",
          windows: [{ label: "Weekly", kind: "weekly", usedPercent: 12, resetsIn: 30 }],
        },
        { id: "acp-hermes-agent", displayName: "Hermes Agent", status: "expired" },
      ];
  }
}

export function resourcesOf(scenario: Scenario) {
  return providersOf(scenario).map((provider) => ({
    accountKey: `${provider.id}:fixture`,
    id: `h1:${provider.id}`,
    providerId: provider.id,
    label: provider.displayName,
    scope: { kind: "host", hostId: "h1", hostName: "Workstation" },
  }));
}

export function observationOf(scenario: Scenario, resourceId: string, now: number) {
  const provider = providersOf(scenario).find((entry) => `h1:${entry.id}` === resourceId);
  if (provider === undefined) throw new Error(`unknown resource ${resourceId}`);
  const observedAt = scenario === "stale" ? now - 2 * HOUR : now - 30_000;
  return {
    accountKey: `${provider.id}:fixture`,
    observedAt,
    usage: {
      status: provider.status ?? "ok",
      accountEmail: provider.status ? null : "you@example.com",
      plan: provider.plan ? { id: provider.plan, multiplier: null } : null,
      message: provider.message ?? null,
      windows: (provider.windows ?? []).map((window) => ({
        id: window.label,
        label: window.label,
        kind: window.kind,
        model: window.model ?? null,
        usedPercent: window.usedPercent,
        resetsAt: new Date(now + window.resetsIn * HOUR).toISOString(),
      })),
    },
  };
}
