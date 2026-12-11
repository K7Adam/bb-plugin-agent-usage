// Reads usage from every host and shares one snapshot between all mounted
// displays. Pure module: the SDK comes in as a narrow interface, so it runs
// under node --test with fakes.

import type { useSdk } from "@get-bb/plugin-sdk/app";

import { mergeSameAccounts } from "../usage-dedupe.ts";
import { toProviderRef, type ProviderEntry, type Snapshot } from "./model.ts";

type AppSdk = ReturnType<typeof useSdk>;

/** The part of the app SDK the usage displays read. */
export interface UsageSdk {
  hosts: Pick<AppSdk["hosts"], "list">;
  providers: Pick<AppSdk["providers"], "list">;
  system: Pick<AppSdk["system"], "usageLimits">;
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

/** Hosts whose providers the displays ask for usage: connected machines, not
 * sandboxes (bb's own usage card skips ephemeral hosts too). */
export function readableHosts(hosts: readonly Host[]): Host[] {
  return hosts.filter((host) => host.status !== "disconnected" && host.type !== "ephemeral");
}

/** Reads every host. Rejects when the hosts cannot be listed or no host could be read. */
export async function loadSnapshot(sdk: UsageSdk, force = false, now: () => number = Date.now): Promise<Snapshot> {
  const providers: Omit<ProviderEntry, "alsoOnHosts" | "issuesOnHosts">[] = [];
  let error: string | null = null;
  let failedHosts = 0;
  const hosts = await sdk.hosts.list();
  const readable = readableHosts(hosts);
  await Promise.all(
    readable.map(async (host) => {
      try {
        const [list, usage] = await Promise.all([
          sdk.providers.list({ hostId: host.id, capability: "usage" }),
          sdk.system.usageLimits({ hostId: host.id, refresh: force }),
        ]);
        for (const provider of list) {
          const entry = usage[provider.id];
          providers.push({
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
            windows:
              entry?.status === "ok"
                ? entry.windows.map((window) => ({
                    ...window,
                    cost:
                      window.cost && typeof window.cost.usedUsdCents === "number"
                        ? {
                            usedUsdCents: window.cost.usedUsdCents,
                            limitUsdCents: typeof window.cost.limitUsdCents === "number" ? window.cost.limitUsdCents : 0,
                          }
                        : null,
                  }))
                : [],
            provider: toProviderRef(provider),
          });
        }
      } catch (cause) {
        failedHosts += 1;
        error ??= `${typeof host.name === "string" ? host.name : host.id}: ${errorText(cause)}`;
      }
    }),
  );
  if (readable.length > 0 && failedHosts === readable.length) throw new Error(error ?? "No machine could be read.");
  // The same account signed in on several hosts is one quota: show it once.
  const merged = mergeSameAccounts(
    providers,
    hosts.map((host) => host.id),
  );
  merged.sort((a, b) => a.displayName.localeCompare(b.displayName));
  return { providers: merged, fetchedAt: now(), error, stale: false };
}

/** A result this young is reused instead of asking every host again. */
export const SHARED_FRESH_MS = 15_000;

export interface UsageStore {
  readonly snapshot: Snapshot | null;
  /** Calls `listener` with every new snapshot; returns the unsubscribe function. */
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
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
        for (const listener of listeners) listener(next);
        return next;
      })
      .finally(() => {
        inflight = null;
      });
    inflight = { promise: request, force };
    return request;
  }

  return {
    get snapshot() {
      return snapshot;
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
