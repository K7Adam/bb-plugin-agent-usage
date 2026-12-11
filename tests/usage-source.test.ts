import assert from "node:assert/strict";
import test from "node:test";

import type { BbPluginApi } from "@get-bb/plugin-sdk";

import { CACHE_MS, GET_RESOURCE, LIST_RESOURCES, MIN_REFRESH_MS, registerUsageSource, resourceIdFor } from "../src/usage-source.ts";

type Handlers = Record<typeof LIST_RESOURCES | typeof GET_RESOURCE, (input: never) => Promise<unknown>>;

interface FakeHost {
  id: string;
  name: string;
  status: string;
  type?: string;
}

interface SetupOptions {
  hosts?: FakeHost[];
  /** Throws for these hosts in providers.list. */
  failingHosts?: string[];
  /** Replaces usageLimits. */
  usageLimits?: (args: { hostId: string; providerId: string; refresh: boolean }) => Promise<Record<string, unknown>>;
}

function setup(
  usage: Record<string, unknown>,
  providerIds = ["devin-cli", "acp-antigravity", "codex"],
  options: SetupOptions = {},
) {
  const hosts = options.hosts ?? [{ id: "host_1", name: "OMEN", status: "connected" }];
  const warnings: string[] = [];
  let handlers = {} as Handlers;
  let registeredOptions: unknown;
  const calls: unknown[] = [];
  let clock = 1_000_000;
  const bb = {
    rpc: {
      register(_contract: unknown, registered: Handlers, opts: unknown) {
        handlers = registered;
        registeredOptions = opts;
      },
    },
    sdk: {
      hosts: { list: async () => hosts },
      providers: {
        list: async ({ hostId }: { hostId: string }) => {
          if (options.failingHosts?.includes(hostId)) throw new Error(`${hostId} offline`);
          return providerIds.map((id) => ({ id }));
        },
      },
      system: {
        usageLimits: async (args: { hostId: string; providerId: string; refresh: boolean }) => {
          calls.push(args);
          if (options.usageLimits) return options.usageLimits(args);
          return { [args.providerId]: usage[args.providerId] };
        },
      },
    },
    log: { debug() {}, info() {}, warn: (message: string) => warnings.push(message), error: (message: string) => warnings.push(message) },
  } as unknown as BbPluginApi;
  registerUsageSource(bb, () => clock);
  return { handlers, options: registeredOptions, calls, warnings, advance: (ms: number) => (clock += ms) };
}

const devinOk = {
  status: "ok",
  accountEmail: null,
  planLabel: "Pro",
  windows: [{ id: "daily", label: "Daily quota", usedPercent: 66, resetsAt: null, kind: "daily", model: null }],
};

const get = (handlers: Handlers, providerId: "devin-cli", refresh: boolean) =>
  handlers[GET_RESOURCE]({ resourceId: resourceIdFor("host_1", providerId), refresh } as never) as Promise<{
    usage: { status: string; planLabel: string | null; windows?: { id: string; kind: string; usedPercent: number }[] };
  }>;

test("registers as a discoverable usage source", () => {
  const { options } = setup({});
  assert.equal((options as { experimental_discoverable: boolean }).experimental_discoverable, true);
});

test("lists one resource per provider of this plugin on each host", async () => {
  const { handlers } = setup({});
  const result = (await handlers[LIST_RESOURCES]({} as never)) as { resources: { providerId: string; label: string }[] };
  // bb's own acp-antigravity reports its usage itself and is not listed twice.
  assert.deepEqual(
    result.resources.map((resource) => [resource.providerId, resource.label]),
    [["devin-cli", "Devin"]],
  );
});

test("lists nothing for providers without usage capability", async () => {
  const { handlers } = setup({}, ["codex"]);
  const result = (await handlers[LIST_RESOURCES]({} as never)) as { resources: unknown[] };
  assert.deepEqual(result.resources, []);
});

test("keeps window kind and id from the bridge", async () => {
  const { handlers } = setup({ "devin-cli": devinOk });
  const result = await get(handlers, "devin-cli", true);
  assert.equal(result.usage.status, "ok");
  assert.deepEqual(result.usage.windows?.map((window) => [window.id, window.kind, window.usedPercent]), [["daily", "daily", 66]]);
});

test("fills account fields for bare statuses", async () => {
  const { handlers } = setup({ "devin-cli": { status: "unauthenticated" } });
  const result = await get(handlers, "devin-cli", true);
  assert.equal(result.usage.status, "unauthenticated");
  assert.equal(result.usage.planLabel, null);
});

test("caches good results for the cache window and throttles manual refreshes", async () => {
  const { handlers, calls, advance } = setup({ "devin-cli": devinOk });
  await get(handlers, "devin-cli", false);
  advance(CACHE_MS - 1);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 1);
  advance(2);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 2);
  await get(handlers, "devin-cli", true);
  assert.equal(calls.length, 2);
  advance(MIN_REFRESH_MS);
  await get(handlers, "devin-cli", true);
  assert.equal(calls.length, 3);
  assert.equal((calls[2] as { refresh?: boolean }).refresh, true);
});

test("rejects resources of other providers", async () => {
  const { handlers } = setup({});
  for (const providerId of ["codex", "acp-antigravity", "antigravity-cli"]) {
    await assert.rejects(
      handlers[GET_RESOURCE]({ resourceId: JSON.stringify(["host_1", providerId]), refresh: true } as never),
      providerId,
    );
  }
});

const list = async (handlers: Handlers) =>
  (await handlers[LIST_RESOURCES]({} as never)) as { resources: { id: string; scope: { hostId: string } }[] };

test("listResources skips disconnected and ephemeral hosts and survives a failing host", async () => {
  const { handlers } = setup({}, ["devin-cli"], {
    hosts: [
      { id: "host_1", name: "OMEN", status: "connected", type: "persistent" },
      { id: "host_2", name: "Laptop", status: "disconnected", type: "persistent" },
      { id: "host_3", name: "Sandbox", status: "connected", type: "ephemeral" },
      { id: "host_4", name: "Server", status: "connected", type: "persistent" },
      { id: "host_5", name: "Restarting", status: "connected", type: "persistent" },
    ],
    failingHosts: ["host_2", "host_5"],
  });
  const result = await list(handlers);
  assert.deepEqual(
    result.resources.map((resource) => resource.scope.hostId),
    ["host_1", "host_4"],
  );
});

test("a failing read is logged once and retried with a growing backoff", async () => {
  const { handlers, calls, warnings, advance } = setup({}, ["devin-cli"], {
    usageLimits: async () => {
      throw new Error("bridge crashed");
    },
  });
  const first = await get(handlers, "devin-cli", false);
  assert.equal(first.usage.status, "error");
  assert.equal(calls.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? "", /bridge crashed/);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 1);
  advance(MIN_REFRESH_MS);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 2);
  // Second failure in a row: the wait doubles, and the same message is not logged again.
  advance(MIN_REFRESH_MS);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 2);
  advance(MIN_REFRESH_MS);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 3);
  assert.equal(warnings.length, 1);
  // A manual refresh always tries again.
  await get(handlers, "devin-cli", true);
  assert.equal(calls.length, 4);
});

test("an error status from the provider is not asked again on every read", async () => {
  const { handlers, calls, advance } = setup({
    "devin-cli": { status: "error", accountEmail: null, planLabel: null, message: "Devin usage request failed (HTTP 503)." },
  });
  for (let read = 0; read < 5; read += 1) {
    const result = await get(handlers, "devin-cli", false);
    assert.equal(result.usage.status, "error");
    advance(1_000);
  }
  assert.equal(calls.length, 1);
});

const getId = (handlers: Handlers, resourceId: string, refresh: boolean) =>
  handlers[GET_RESOURCE]({ resourceId, refresh } as never) as Promise<{
    observedAt: number | null;
    usage: { status: string; message?: string };
  }>;

test("rejects malformed resource ids and hosts that are gone", async () => {
  const { handlers, calls } = setup({ "devin-cli": devinOk });
  for (const resourceId of ["not json", "[1,2]", JSON.stringify(["host_1"]), JSON.stringify({ hostId: "host_1" })]) {
    await assert.rejects(getId(handlers, resourceId, false), /no longer exists/, resourceId);
  }
  await assert.rejects(getId(handlers, resourceIdFor("host_gone", "devin-cli"), false), /no longer exists/);
  assert.equal(calls.length, 0);
});

test("a disconnected host answers with an error that keeps the last observedAt", async () => {
  const hosts = [{ id: "host_1", name: "OMEN", status: "connected" }];
  const { handlers, calls, advance } = setup({ "devin-cli": devinOk }, ["devin-cli"], { hosts });
  const good = await get(handlers, "devin-cli", false);
  assert.equal(good.usage.status, "ok");
  hosts[0] = { id: "host_1", name: "OMEN", status: "disconnected" };
  advance(CACHE_MS);
  const offline = await getId(handlers, resourceIdFor("host_1", "devin-cli"), true);
  assert.equal(offline.usage.status, "error");
  assert.equal(offline.usage.message, "Machine is disconnected.");
  assert.equal(offline.observedAt, 1_000_000);
  assert.equal(calls.length, 1);
});

test("listResources drops the cached reading of a host that left", async () => {
  const hosts = [{ id: "host_1", name: "OMEN", status: "connected" }];
  const { handlers, calls } = setup({ "devin-cli": devinOk }, ["devin-cli"], { hosts });
  await get(handlers, "devin-cli", false);
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 1, "the second read is served from the cache");
  hosts.length = 0;
  assert.deepEqual((await list(handlers)).resources, []);
  hosts.push({ id: "host_1", name: "OMEN", status: "connected" });
  await get(handlers, "devin-cli", false);
  assert.equal(calls.length, 2, "the pruned reading is read again");
});

function deferredUsage() {
  const pending: ((value: Record<string, unknown>) => void)[] = [];
  return {
    usageLimits: () => new Promise<Record<string, unknown>>((resolve) => pending.push(resolve)),
    resolveNext: (value: Record<string, unknown>) => pending.shift()?.(value),
    waiting: () => pending.length,
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("concurrent reads of one resource share a single request", async () => {
  const usage = deferredUsage();
  const { handlers, calls } = setup({}, ["devin-cli"], { usageLimits: usage.usageLimits });
  const first = get(handlers, "devin-cli", false);
  await tick();
  const second = get(handlers, "devin-cli", false);
  await tick();
  assert.equal(usage.waiting(), 1);
  usage.resolveNext({ "devin-cli": devinOk });
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a, b);
  assert.equal(calls.length, 1);
});

test("a forced refresh waits for a pending read and asks again when it failed", async () => {
  const usage = deferredUsage();
  const { handlers, calls } = setup({}, ["devin-cli"], { usageLimits: usage.usageLimits });
  const background = get(handlers, "devin-cli", false);
  await tick();
  const forced = get(handlers, "devin-cli", true);
  await tick();
  assert.equal(calls.length, 1, "the forced read waits for the pending one");
  usage.resolveNext({ "devin-cli": { status: "error", accountEmail: null, planLabel: null, message: "HTTP 503" } });
  assert.equal((await background).usage.status, "error");
  await tick();
  assert.equal(calls.length, 2, "then it asks the provider itself");
  assert.equal((calls[1] as { refresh: boolean }).refresh, true);
  usage.resolveNext({ "devin-cli": devinOk });
  assert.equal((await forced).usage.status, "ok");
});

test("passes the account key the dialect reports through to bb", async () => {
  const { handlers } = setup({ "devin-cli": { ...devinOk, accountKey: "devin:user:42" } });
  const result = (await get(handlers, "devin-cli", true)) as unknown as { accountKey: string | null };
  assert.equal(result.accountKey, "devin:user:42");
  const listed = (await handlers[LIST_RESOURCES]({} as never)) as { resources: { accountKey: string | null }[] };
  assert.equal(listed.resources[0]?.accountKey, "devin:user:42");
});
