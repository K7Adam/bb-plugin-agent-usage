import assert from "node:assert/strict";
import test from "node:test";

import type { Snapshot } from "../src/app/model.ts";
import { carryOver, createUsageStore, loadSnapshot, SHARED_FRESH_MS, type UsageSdk } from "../src/app/snapshot.ts";
import { entry, window } from "./fixtures.ts";

interface FakeHost {
  id: string;
  name: string;
  status: string;
  type?: string;
}

function fakeSdk(
  hosts: FakeHost[] | Error,
  perHost: Record<string, { providers: { id: string; displayName: string }[]; usage: Record<string, unknown> } | Error>,
) {
  const calls: { hostId: string; refresh: boolean }[] = [];
  const sdk = {
    hosts: {
      list: async () => {
        if (hosts instanceof Error) throw hosts;
        return hosts;
      },
    },
    providers: {
      list: async ({ hostId }: { hostId: string }) => {
        const host = perHost[hostId];
        if (host === undefined || host instanceof Error) throw host ?? new Error("unknown host");
        return host.providers;
      },
    },
    system: {
      usageLimits: async (args: { hostId: string; refresh: boolean }) => {
        calls.push(args);
        const host = perHost[args.hostId];
        if (host === undefined || host instanceof Error) throw host ?? new Error("unknown host");
        return host.usage;
      },
    },
  } as unknown as UsageSdk;
  return { sdk, calls };
}

const devin = { id: "devin-cli", displayName: "Devin" };
const codex = { id: "codex", displayName: "Codex" };
const weekly = (usedPercent: number, extra: Record<string, unknown> = {}) => ({
  status: "ok",
  accountEmail: "dev@example.com",
  planLabel: "Pro",
  windows: [{ label: "Weekly quota", usedPercent, resetsAt: "2026-12-18T08:00:00Z", ...extra }],
});

test("maps usageLimits entries per host and provider", async () => {
  const { sdk, calls } = fakeSdk([{ id: "h1", name: "OMEN", status: "connected" }], {
    h1: {
      providers: [devin, codex],
      usage: {
        "devin-cli": { ...weekly(40, { cost: { usedUsdCents: 120 } }), accountKey: "devin:account:1" },
        codex: { status: "error", message: "Rate limited" },
      },
    },
  });
  const snapshot = await loadSnapshot(sdk, true, () => 42);
  assert.deepEqual(calls, [{ hostId: "h1", refresh: true }]);
  assert.equal(snapshot.fetchedAt, 42);
  assert.equal(snapshot.error, null);
  const [first, second] = snapshot.providers;
  assert.equal(first?.displayName, "Codex");
  assert.equal(first?.status, "error");
  assert.equal(first?.message, "Rate limited");
  assert.deepEqual(first?.windows, []);
  assert.equal(second?.key, "h1:devin-cli");
  assert.equal(second?.accountKey, "devin:account:1");
  assert.equal(second?.planLabel, "Pro");
  // A cost without a limit gets a 0 limit.
  assert.deepEqual(second?.windows[0]?.cost, { usedUsdCents: 120, limitUsdCents: 0 });
});

test("a provider without a usage entry reads as an error", async () => {
  const { sdk } = fakeSdk([{ id: "h1", name: "OMEN", status: "connected" }], {
    h1: { providers: [devin], usage: {} },
  });
  const snapshot = await loadSnapshot(sdk);
  assert.equal(snapshot.providers[0]?.status, "error");
  assert.equal(snapshot.providers[0]?.message, null);
});

test("disconnected hosts are skipped and a failing host is reported", async () => {
  const { sdk, calls } = fakeSdk(
    [
      { id: "h1", name: "OMEN", status: "connected" },
      { id: "h2", name: "Laptop", status: "disconnected" },
      { id: "h3", name: "Server", status: "connected" },
    ],
    { h1: { providers: [devin], usage: { "devin-cli": weekly(10) } }, h3: new Error("boom") },
  );
  const snapshot = await loadSnapshot(sdk);
  assert.deepEqual(
    calls.map((call) => call.hostId),
    ["h1", "h3"],
  );
  assert.equal(snapshot.providers.length, 1);
  assert.equal(snapshot.error, "Server: boom");
});

test("a poll fails when hosts cannot be listed or no host can be read", async () => {
  await assert.rejects(loadSnapshot(fakeSdk(new Error("offline"), {}).sdk), /offline/);
  const allFailing = fakeSdk([{ id: "h1", name: "OMEN", status: "connected" }], { h1: new Error("boom") });
  await assert.rejects(loadSnapshot(allFailing.sdk), /OMEN: boom/);
  // No readable host is not a failure: there is nothing to read.
  const none = await loadSnapshot(fakeSdk([], {}).sdk);
  assert.deepEqual(none.providers, []);
  assert.equal(none.error, null);
});

test("the same account on two hosts is merged into one entry", async () => {
  const { sdk } = fakeSdk(
    [
      { id: "h1", name: "OMEN", status: "connected" },
      { id: "h2", name: "Laptop", status: "connected" },
    ],
    {
      h1: { providers: [devin], usage: { "devin-cli": weekly(10) } },
      h2: { providers: [devin], usage: { "devin-cli": weekly(12) } },
    },
  );
  const snapshot = await loadSnapshot(sdk);
  assert.equal(snapshot.providers.length, 1);
  assert.deepEqual(snapshot.providers[0]?.alsoOnHosts, ["Laptop"]);
});

function snapshot(fetchedAt: number, error: string | null = null): Snapshot {
  return { providers: [], fetchedAt, error, stale: false };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("store: concurrent loads share one read and notify every listener", async () => {
  let clock = 1_000;
  const reads: boolean[] = [];
  const pending = deferred<Snapshot>();
  const store = createUsageStore(
    (force) => {
      reads.push(force);
      return pending.promise;
    },
    () => clock,
  );
  const seen: number[] = [];
  const unsubscribe = store.subscribe((next) => seen.push(next.fetchedAt));
  const a = store.load(false);
  const b = store.load(false);
  pending.resolve(snapshot(clock));
  assert.equal(await a, await b);
  assert.deepEqual(reads, [false]);
  assert.deepEqual(seen, [1_000]);
  assert.equal(store.snapshot?.fetchedAt, 1_000);
  unsubscribe();
  clock += 1;
});

test("store: a fresh snapshot is reused unless forced", async () => {
  let clock = 1_000;
  const reads: boolean[] = [];
  const store = createUsageStore(
    async (force) => {
      reads.push(force);
      return snapshot(clock);
    },
    () => clock,
  );
  await store.load(false);
  clock += SHARED_FRESH_MS - 1;
  await store.load(false);
  assert.deepEqual(reads, [false]);
  await store.load(true);
  assert.deepEqual(reads, [false, true]);
  clock += SHARED_FRESH_MS;
  await store.load(false);
  assert.deepEqual(reads, [false, true, false]);
});

test("ephemeral (sandbox) hosts are not read", async () => {
  const { sdk, calls } = fakeSdk(
    [
      { id: "h1", name: "OMEN", status: "connected", type: "persistent" },
      { id: "sbx", name: "Sandbox", status: "connected", type: "ephemeral" },
    ],
    {
      h1: { providers: [devin], usage: { "devin-cli": weekly(10) } },
      sbx: { providers: [devin], usage: { "devin-cli": weekly(50) } },
    },
  );
  const snapshot = await loadSnapshot(sdk);
  assert.deepEqual(
    calls.map((call) => call.hostId),
    ["h1"],
  );
  assert.equal(snapshot.providers.length, 1);
});

test("store: a forced refresh during a poll runs a fresh read right after it", async () => {
  let clock = 1_000;
  const reads: boolean[] = [];
  const first = deferred<Snapshot>();
  const store = createUsageStore(
    (force) => {
      reads.push(force);
      return force ? Promise.resolve(snapshot(clock + 1)) : first.promise;
    },
    () => clock,
  );
  const poll = store.load(false);
  const manual = store.load(true);
  const again = store.load(true);
  first.resolve(snapshot(clock));
  assert.equal((await poll).fetchedAt, 1_000);
  assert.equal((await manual).fetchedAt, 1_001);
  assert.equal(await again, await manual);
  assert.deepEqual(reads, [false, true]);
  assert.equal(store.snapshot?.fetchedAt, 1_001);
});

test("store: a failed poll keeps the last good snapshot, marks it stale and keeps its time", async () => {
  let clock = 1_000;
  let fail = false;
  const good: Snapshot = { ...snapshot(1_000), providers: [entry({ windows: [window("Weekly", 30)] })] };
  const store = createUsageStore(
    async () => {
      if (fail) throw new Error("offline");
      return { ...good, fetchedAt: clock };
    },
    () => clock,
  );
  const first = await store.load(false);
  assert.equal(first.stale, false);
  fail = true;
  clock += SHARED_FRESH_MS;
  const failed = await store.load(false);
  assert.deepEqual(failed.providers, first.providers);
  assert.equal(failed.fetchedAt, 1_000);
  assert.equal(failed.error, "offline");
  assert.equal(failed.stale, true);
  fail = false;
  const recovered = await store.load(false);
  assert.equal(recovered.stale, false);
  assert.equal(recovered.error, null);
  assert.equal(recovered.fetchedAt, clock);
});

test("store: a first poll that fails has no fetch time, so every trigger retries", async () => {
  const store = createUsageStore(async () => {
    throw new Error("offline");
  });
  const failed = await store.load(false);
  assert.deepEqual(failed, { providers: [], fetchedAt: 0, error: "offline", stale: true });
});

interface FakeSource {
  displayName: string;
  label?: string;
  resources: unknown[] | Error;
  observations: Record<string, unknown>;
}

/** A bb with provider-usage.v1 sources next to the per-host read. */
function sourceSdk(hosts: FakeHost[], sources: Record<string, FakeSource>) {
  const { sdk, calls } = fakeSdk(hosts, Object.fromEntries(hosts.map((host) => [host.id, { providers: [devin, codex], usage: {} }])));
  const rpcCalls: { pluginId: string; method: string; input: unknown }[] = [];
  const plugins = {
    experimental_discoverRpc: async ({ method }: { method: string }) => {
      assert.equal(method, "provider-usage.v1.listResources");
      return Object.entries(sources).map(([pluginId, source]) => ({ pluginId, displayName: source.displayName }));
    },
    callRpc: async ({ pluginId, method, input, outputSchema }: { pluginId: string; method: string; input: { resourceId?: string }; outputSchema: { parse(value: unknown): unknown } }) => {
      rpcCalls.push({ pluginId, method, input });
      const source = sources[pluginId];
      if (source === undefined) throw new Error("no such plugin");
      if (method === "provider-usage.v1.listResources") {
        if (source.resources instanceof Error) throw source.resources;
        return outputSchema.parse({ label: source.label, resources: source.resources });
      }
      const observation = source.observations[input.resourceId ?? ""];
      if (observation instanceof Error) throw observation;
      return outputSchema.parse(observation);
    },
  };
  return { sdk: { ...sdk, plugins } as UsageSdk, calls, rpcCalls };
}

const claudeResource = (hostId: string, id = `${hostId}:claude`) => ({
  accountKey: "claude:acct",
  id,
  providerId: "claude-code",
  label: "Claude Code",
  scope: { kind: "host", hostId, hostName: hostId.toUpperCase() },
});

test("reads every provider-usage.v1 source instead of each host", async () => {
  const { sdk, calls, rpcCalls } = sourceSdk(
    [
      { id: "h1", name: "OMEN", status: "connected" },
      { id: "h2", name: "sandbox", status: "connected", type: "ephemeral" },
    ],
    {
      "provider-claude-code": {
        displayName: "Claude Code",
        resources: [claudeResource("h1"), claudeResource("h2"), { broken: true }],
        observations: {
          "h1:claude": {
            accountKey: "claude:acct",
            observedAt: 1_000,
            usage: {
              status: "ok",
              plan: { id: "max", multiplier: 20 },
              windows: [
                { label: "Current session", kind: "five-hour", usedPercent: 10, resetsAt: null },
                { label: "Fable", kind: "weekly", model: "fable", usedPercent: 97, resetsAt: null },
                { label: "broken" },
              ],
            },
          },
        },
      },
      "account-pooler": {
        displayName: "Account Pooler",
        label: "Pool",
        resources: [{ accountKey: "codex:pool-a", id: "pool-a", providerId: "codex", label: "Team pool", scope: { kind: "shared" } }],
        observations: { "pool-a": { usage: { status: "unauthenticated" } } },
      },
    },
  );
  const snapshot = await loadSnapshot(sdk, true, () => 5);
  assert.deepEqual(calls, [], "no per-host read when sources answer");
  // The sandbox host's resource is not read.
  assert.equal(rpcCalls.filter((call) => call.method.endsWith("getResource")).length, 2);
  assert.deepEqual(rpcCalls.find((call) => call.method.endsWith("getResource"))?.input, { resourceId: "h1:claude", refresh: true });
  const [claude, pool] = snapshot.providers;
  assert.equal(claude?.key, "provider-claude-code:h1:claude");
  assert.equal(claude?.hostName, "H1");
  assert.equal(claude?.planLabel, "Max (20x)");
  assert.equal(claude?.observedAt, 1_000);
  assert.deepEqual(claude?.windows.map((window) => [window.label, window.model]), [
    ["Current session", null],
    ["Fable", "fable"],
  ]);
  assert.equal(pool?.status, "unauthenticated");
  assert.equal(pool?.hostId, "source:account-pooler");
  assert.equal(pool?.hostName, "Pool");
});

test("a source that fails to answer for one resource marks only that entry", async () => {
  const { sdk } = sourceSdk([{ id: "h1", name: "OMEN", status: "connected" }], {
    "provider-claude-code": {
      displayName: "Claude Code",
      resources: [claudeResource("h1")],
      observations: { "h1:claude": new Error("timed out") },
    },
    broken: { displayName: "Broken", resources: new Error("boom"), observations: {} },
  });
  const snapshot = await loadSnapshot(sdk, false, () => 5);
  assert.equal(snapshot.providers.length, 1);
  assert.equal(snapshot.providers[0]?.status, "error");
  assert.equal(snapshot.providers[0]?.message, "timed out");
  assert.equal(snapshot.error, "Broken: boom");
});

test("without any answering source the per-host read is used", async () => {
  const { sdk, calls } = sourceSdk([{ id: "h1", name: "OMEN", status: "connected" }], {
    broken: { displayName: "Broken", resources: new Error("boom"), observations: {} },
  });
  await loadSnapshot(sdk, false, () => 5);
  assert.deepEqual(calls, [{ hostId: "h1", refresh: false }]);
});

test("carryOver keeps the last good windows when a refresh of that provider fails", () => {
  const good = entry({ windows: [window("Weekly", 40)], observedAt: 100 });
  const previous: Snapshot = { providers: [good], fetchedAt: 200, error: null, stale: false };
  const failed = entry({ status: "error", message: "Rate limited" });
  const next = carryOver(previous, { providers: [failed], fetchedAt: 300, error: null, stale: false });
  assert.equal(next.providers[0]?.status, "ok");
  assert.deepEqual(next.providers[0]?.windows, good.windows);
  assert.equal(next.providers[0]?.refreshError, "Rate limited");
  assert.equal(next.providers[0]?.observedAt, 100);
  assert.equal(next.fetchedAt, 300);
  // A signed-out provider is not covered up with old numbers.
  const signedOut = entry({ status: "unauthenticated" });
  assert.equal(carryOver(previous, { providers: [signedOut], fetchedAt: 300, error: null, stale: false }).providers[0], signedOut);
});

test("store: loading is true while a read is in flight and watchers hear both changes", async () => {
  let resolve: (snapshot: Snapshot) => void = () => {};
  const store = createUsageStore(() => new Promise<Snapshot>((done) => (resolve = done)));
  const seen: boolean[] = [];
  const stop = store.watch(() => seen.push(store.loading));
  const pending = store.load(true);
  assert.equal(store.loading, true);
  resolve({ providers: [], fetchedAt: 1, error: null, stale: false });
  await pending;
  assert.equal(store.loading, false);
  assert.deepEqual(seen, [true, false]);
  stop();
});
