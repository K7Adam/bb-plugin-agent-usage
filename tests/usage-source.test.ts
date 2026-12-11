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
