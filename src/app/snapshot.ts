// Reads usage and shares one snapshot between all mounted displays. Pure
// module: the SDK comes in as a narrow interface, so it runs under node --test
// with fakes.
//
// The source is the one bb's own usage card reads: every plugin that publishes
// the discoverable `provider-usage.v1` RPC methods (bb's Claude Code, Codex and
// ACP providers, Account Pooler pools, this plugin's Devin source and any other
// usage plugin). A bb without RPC discovery, or one where no source answers,
// falls back to asking `system.usageLimits` on every host.

import * as z from "zod/mini";

import type { useSdk } from "@get-bb/plugin-sdk/app";

import { mergeSameAccounts } from "../usage-dedupe.ts";
import type { UsageStatus } from "../usage-types.ts";
import { toProviderRef, type ListedProvider, type ProviderEntry, type Snapshot, type UsageWindow } from "./model.ts";

type AppSdk = ReturnType<typeof useSdk>;

export const LIST_RESOURCES = "provider-usage.v1.listResources";
export const GET_RESOURCE = "provider-usage.v1.getResource";
/** bb's usage card gives one source call this long. */
const RPC_TIMEOUT_MS = 45_000;
/** Source calls in flight at once, as bb's usage card batches them. */
const CONCURRENCY = 3;

type RpcInput = { [key: string]: string | number | boolean };

interface Parser<T> {
  parse(value: unknown): T;
}

/** The part of the app SDK the usage displays read. */
export interface UsageSdk {
  hosts: Pick<AppSdk["hosts"], "list">;
  providers: Pick<AppSdk["providers"], "list">;
  system: Pick<AppSdk["system"], "usageLimits">;
  plugins?: {
    experimental_discoverRpc?(args: { method: string }): Promise<readonly { pluginId: string; displayName: string }[]>;
    callRpc?<T>(args: {
      pluginId: string;
      method: string;
      input: RpcInput;
      outputSchema: Parser<T>;
      signal?: AbortSignal;
    }): Promise<T>;
  };
}

/**
 * The app SDK as the usage reads see it. bb types `callRpc`'s `outputSchema`
 * as a classic zod schema, but its app runtime only calls `parse` on it, so
 * the lighter zod/mini schemas used here work the same.
 */
export function usageSdkOf(sdk: AppSdk): UsageSdk {
  return sdk as unknown as UsageSdk;
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function accountKeyOf(entry: unknown): string | null {
  if (typeof entry !== "object" || entry === null) return null;
  const key = (entry as { accountKey?: unknown }).accountKey;
  return typeof key === "string" && key.length > 0 ? key : null;
}

type Host = Awaited<ReturnType<UsageSdk["hosts"]["list"]>>[number];
type RawEntry = Omit<ProviderEntry, "alsoOnHosts" | "issuesOnHosts">;

/** Hosts whose providers the displays ask for usage: connected machines, not
 * sandboxes (bb's own usage card skips ephemeral hosts too). */
export function readableHosts(hosts: readonly Host[]): Host[] {
  return hosts.filter((host) => host.status !== "disconnected" && host.type !== "ephemeral");
}

async function mapLimit<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += limit) {
    results.push(...(await Promise.all(items.slice(start, start + limit).map(run))));
  }
  return results;
}

// Other plugins' answers: validated loosely, so a source that adds a field or
// a status keeps working, and one bad resource never hides the others.
const nullableString = z.catch(z.nullable(z.string()), null);
const resourceSchema = z.object({
  id: z.string(),
  providerId: z.string(),
  label: z.string(),
  accountKey: z.optional(nullableString),
  scope: z.union([
    z.object({ kind: z.literal("host"), hostId: z.string(), hostName: z.string() }),
    z.object({ kind: z.literal("shared") }),
  ]),
});
const listSchema = z.object({ label: z.optional(z.string()), resources: z.array(z.unknown()) });
const windowSchema = z.object({
  label: z.string(),
  usedPercent: z.number(),
  resetsAt: nullableString,
  kind: z.optional(z.string()),
  model: z.optional(nullableString),
  cost: z.optional(
    z.catch(z.nullable(z.object({ usedUsdCents: z.number(), limitUsdCents: z.optional(z.catch(z.number(), 0)) })), null),
  ),
});
const observationSchema = z.object({
  accountKey: z.optional(nullableString),
  observedAt: z.optional(z.catch(z.nullable(z.number()), null)),
  usage: z.object({
    status: z.string(),
    accountEmail: z.optional(nullableString),
    planLabel: z.optional(nullableString),
    plan: z.optional(z.catch(z.nullable(z.object({ id: z.string(), multiplier: z.nullable(z.number()) })), null)),
    message: z.optional(nullableString),
    windows: z.optional(z.array(z.unknown())),
  }),
});

const STATUSES = new Set<string>(["ok", "not_installed", "unauthenticated", "expired", "error"]);

// bb's usage card names plans by their id (normalizeUsageMeasurement in
// builtin-plugins/provider-usage), so both read the same.
const PLAN_NAMES: Record<string, string> = {
  free: "Free",
  go: "Go",
  plus: "Plus",
  pro: "Pro",
  max: "Max",
  ultra: "Ultra",
  team: "Team",
  business: "Business",
  enterprise: "Enterprise",
  education: "Education",
  edu: "Education",
};

function planLabelOf(usage: z.infer<typeof observationSchema>["usage"]): string | null {
  const name = usage.plan ? PLAN_NAMES[usage.plan.id] : undefined;
  if (name === undefined) return usage.planLabel ?? null;
  return usage.plan?.multiplier == null ? name : `${name} (${usage.plan.multiplier}x)`;
}

function windowsOf(raw: readonly unknown[]): UsageWindow[] {
  const windows: UsageWindow[] = [];
  for (const item of raw) {
    const parsed = windowSchema.safeParse(item);
    if (!parsed.success) continue;
    const { cost, model, kind, ...window } = parsed.data;
    windows.push({
      ...window,
      ...(kind === undefined ? {} : { kind }),
      model: model ?? null,
      // A cost without a limit gets a 0 limit.
      cost: cost ? { usedUsdCents: cost.usedUsdCents, limitUsdCents: cost.limitUsdCents ?? 0 } : null,
    });
  }
  return windows;
}

/** One usage entry from a source's resource and its observation. */
export function entryFromObservation(
  source: { pluginId: string; label: string | null },
  resource: z.infer<typeof resourceSchema>,
  observation: z.infer<typeof observationSchema> | Error,
  provider: ListedProvider | undefined,
): RawEntry {
  const shared = resource.scope.kind === "shared";
  const failed = observation instanceof Error;
  const usage = failed ? null : observation.usage;
  const status = (usage !== null && STATUSES.has(usage.status) ? usage.status : "error") as UsageStatus;
  return {
    key: `${source.pluginId}:${resource.id}`,
    providerId: resource.providerId,
    displayName: provider?.displayName ?? resource.label,
    hostId: resource.scope.kind === "host" ? resource.scope.hostId : `source:${source.pluginId}`,
    hostName: resource.scope.kind === "host" ? resource.scope.hostName : (source.label ?? resource.label),
    status,
    message: failed ? errorText(observation) : status === "error" ? (usage?.message ?? null) : null,
    planLabel: usage === null ? null : planLabelOf(usage),
    accountEmail: usage?.accountEmail ?? (shared ? resource.label : null),
    accountKey: (failed ? null : observation.accountKey) ?? resource.accountKey ?? null,
    observedAt: failed ? null : (observation.observedAt ?? null),
    refreshError: null,
    windows: status === "ok" ? windowsOf(usage?.windows ?? []) : [],
    provider: toProviderRef(provider ?? { id: resource.providerId, displayName: resource.label }),
  };
}

interface Source {
  pluginId: string;
  label: string | null;
  resources: z.infer<typeof resourceSchema>[];
}

/** Reads every published usage source. Null when this bb has no RPC discovery or no source answered. */
async function readSources(
  sdk: UsageSdk,
  hosts: readonly Host[],
  providers: ReadonlyMap<string, ListedProvider>,
  force: boolean,
): Promise<{ entries: RawEntry[]; error: string | null } | null> {
  const plugins = sdk.plugins;
  if (typeof plugins?.experimental_discoverRpc !== "function" || typeof plugins.callRpc !== "function") return null;
  const discover = plugins.experimental_discoverRpc.bind(plugins);
  const call = plugins.callRpc.bind(plugins);
  let published: readonly { pluginId: string; displayName: string }[];
  try {
    published = await discover({ method: LIST_RESOURCES });
  } catch {
    return null;
  }
  const rpc = <T>(pluginId: string, method: string, input: RpcInput, outputSchema: Parser<T>): Promise<T> =>
    call<T>({ pluginId, method, input, outputSchema, signal: AbortSignal.timeout(RPC_TIMEOUT_MS) });

  let error: string | null = null;
  const sources = (
    await mapLimit(published, CONCURRENCY, async ({ pluginId, displayName }): Promise<Source | null> => {
      try {
        const listed = await rpc(pluginId, LIST_RESOURCES, {}, listSchema);
        const resources = listed.resources.flatMap((raw) => {
          const parsed = resourceSchema.safeParse(raw);
          return parsed.success ? [parsed.data] : [];
        });
        return { pluginId, label: listed.label ?? null, resources };
      } catch (cause) {
        error ??= `${displayName}: ${errorText(cause)}`;
        return null;
      }
    })
  ).filter((source): source is Source => source !== null);
  if (sources.length === 0) return null;

  const readable = new Set(hosts.map((host) => host.id));
  const jobs = sources.flatMap((source) =>
    source.resources
      // Like bb's card: host resources only for connected, non-sandbox hosts.
      .filter((resource) => resource.scope.kind === "shared" || readable.has(resource.scope.hostId))
      .map((resource) => ({ source, resource })),
  );
  const entries = await mapLimit(jobs, CONCURRENCY, async ({ source, resource }) => {
    let observation: z.infer<typeof observationSchema> | Error;
    try {
      observation = await rpc(source.pluginId, GET_RESOURCE, { resourceId: resource.id, refresh: force }, observationSchema);
    } catch (cause) {
      observation = cause instanceof Error ? cause : new Error(String(cause));
    }
    return entryFromObservation(source, resource, observation, providers.get(resource.providerId));
  });
  return { entries, error };
}

/** The per-host read for a bb without usage sources. */
async function readHosts(
  sdk: UsageSdk,
  hosts: readonly Host[],
  force: boolean,
): Promise<{ entries: RawEntry[]; error: string | null }> {
  const entries: RawEntry[] = [];
  let error: string | null = null;
  let failedHosts = 0;
  await Promise.all(
    hosts.map(async (host) => {
      try {
        const [list, usage] = await Promise.all([
          sdk.providers.list({ hostId: host.id, capability: "usage" }),
          sdk.system.usageLimits({ hostId: host.id, refresh: force }),
        ]);
        for (const provider of list) {
          const entry = usage[provider.id];
          entries.push({
            key: `${host.id}:${provider.id}`,
            providerId: provider.id,
            displayName: provider.displayName,
            hostId: host.id,
            hostName: typeof host.name === "string" ? host.name : null,
            status: entry?.status ?? "error",
            message: entry?.status === "error" ? (entry.message ?? null) : null,
            planLabel: entry && typeof entry.planLabel === "string" ? entry.planLabel : null,
            accountEmail: entry && typeof entry.accountEmail === "string" ? entry.accountEmail : null,
            accountKey: accountKeyOf(entry),
            observedAt: null,
            refreshError: null,
            windows: entry?.status === "ok" ? windowsOf(entry.windows) : [],
            provider: toProviderRef(provider),
          });
        }
      } catch (cause) {
        failedHosts += 1;
        error ??= `${typeof host.name === "string" ? host.name : host.id}: ${errorText(cause)}`;
      }
    }),
  );
  if (hosts.length > 0 && failedHosts === hosts.length) throw new Error(error ?? "No machine could be read.");
  return { entries, error };
}

/** Display names and icons of the providers on the readable hosts. */
async function listProviders(sdk: UsageSdk, hosts: readonly Host[]): Promise<Map<string, ListedProvider>> {
  const providers = new Map<string, ListedProvider>();
  await Promise.all(
    hosts.map(async (host) => {
      try {
        for (const provider of await sdk.providers.list({ hostId: host.id })) {
          if (!providers.has(provider.id)) providers.set(provider.id, provider);
        }
      } catch {
        // A host that cannot list its providers only loses their icons.
      }
    }),
  );
  return providers;
}

/** Reads every source. Rejects when the hosts cannot be listed or nothing could be read. */
export async function loadSnapshot(sdk: UsageSdk, force = false, now: () => number = Date.now): Promise<Snapshot> {
  const hosts = readableHosts(await sdk.hosts.list());
  const fromSources = await readSources(sdk, hosts, await listProviders(sdk, hosts), force);
  const { entries, error } = fromSources ?? (await readHosts(sdk, hosts, force));
  // The same account signed in on several hosts is one quota: show it once.
  const merged = mergeSameAccounts(
    entries,
    hosts.map((host) => host.id),
  );
  merged.sort((a, b) => a.displayName.localeCompare(b.displayName));
  return { providers: merged, fetchedAt: now(), error, stale: false };
}

/**
 * Keeps what a provider showed when only its refresh failed: the windows of the
 * previous reading stay, marked with the error, so the ring can say "as of".
 */
export function carryOver(previous: Snapshot | null, next: Snapshot): Snapshot {
  if (previous === null) return next;
  const before = new Map(previous.providers.map((provider) => [provider.key, provider]));
  return {
    ...next,
    providers: next.providers.map((provider) => {
      const old = before.get(provider.key);
      if (provider.status !== "error" || old === undefined || old.status !== "ok") return provider;
      return {
        ...old,
        refreshError: provider.message ?? "Usage could not be read",
        observedAt: old.observedAt ?? previous.fetchedAt,
      };
    }),
  };
}

/** A result this young is reused instead of asking every source again. */
export const SHARED_FRESH_MS = 15_000;

export interface UsageStore {
  readonly snapshot: Snapshot | null;
  /** A read is in flight. */
  readonly loading: boolean;
  /** Calls `listener` with every new snapshot; returns the unsubscribe function. */
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  /** Calls `listener` whenever `snapshot` or `loading` changes; returns the unsubscribe function. */
  watch(listener: () => void): () => void;
  /** A fresh snapshot, coalesced with a pending read; `force` asks every provider again.
   * Never rejects: a failed read yields the previous snapshot marked stale. */
  load(force: boolean): Promise<Snapshot>;
}

// The pill and every thread-header display (one per visible pane) read the
// same store: one request in flight at a time, and a fresh result reaches
// every mounted display instead of each polling on its own.
export function createUsageStore(
  read: (force: boolean) => Promise<Snapshot>,
  now: () => number = Date.now,
): UsageStore {
  let snapshot: Snapshot | null = null;
  let inflight: { promise: Promise<Snapshot>; force: boolean } | null = null;
  // A forced read asked for while a background read was running.
  let queuedForce: Promise<Snapshot> | null = null;
  const listeners = new Set<(snapshot: Snapshot) => void>();
  const watchers = new Set<() => void>();
  const changed = () => {
    for (const watcher of watchers) watcher();
  };

  function load(force: boolean): Promise<Snapshot> {
    if (inflight) {
      if (!force || inflight.force) return inflight.promise;
      // The running read may serve cached numbers: ask again once it is done.
      queuedForce ??= inflight.promise.then(() => {
        queuedForce = null;
        return load(true);
      });
      return queuedForce;
    }
    if (!force && snapshot && now() - snapshot.fetchedAt < SHARED_FRESH_MS) {
      return Promise.resolve(snapshot);
    }
    const request = read(force)
      .then((next) => carryOver(snapshot, next))
      // A failed poll keeps what was shown and its time, so the display stays
      // stale and the next trigger reads again.
      .catch(
        (cause: unknown): Snapshot => ({
          providers: snapshot?.providers ?? [],
          fetchedAt: snapshot?.fetchedAt ?? 0,
          error: errorText(cause),
          stale: true,
        }),
      )
      .then((next) => {
        snapshot = next;
        inflight = null;
        for (const listener of listeners) listener(next);
        changed();
        return next;
      });
    inflight = { promise: request, force };
    changed();
    return request;
  }

  return {
    get snapshot() {
      return snapshot;
    },
    get loading() {
      return inflight !== null;
    },
    watch(listener) {
      watchers.add(listener);
      return () => {
        watchers.delete(listener);
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
  };
}
