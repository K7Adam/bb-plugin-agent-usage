import assert from "node:assert/strict";
import test from "node:test";

import type { Snapshot } from "../src/app/model.ts";
import { createUsageStore, loadSnapshot, SHARED_FRESH_MS, type UsageSdk } from "../src/app/snapshot.ts";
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
