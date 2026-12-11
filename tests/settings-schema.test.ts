import assert from "node:assert/strict";
import test from "node:test";

import type { BbPluginApi } from "@get-bb/plugin-sdk";

import plugin from "../server.ts";
import { optionOf, SETTINGS } from "../src/settings-schema.ts";

function fakeBb(stored: Record<string, unknown> = {}) {
  let defined: Record<string, { default?: unknown }> | null = null;
  const providers: string[] = [];
  const rpc: string[] = [];
  const bb = {
    settings: {
      define(descriptors: Record<string, { default?: unknown }>) {
        defined = descriptors;
        return {
          get: async () =>
            Object.fromEntries(Object.entries(descriptors).map(([key, descriptor]) => [key, stored[key] ?? descriptor.default])),
        };
      },
    },
    providers: {
      register(declaration: { id: string }) {
        providers.push(declaration.id);
      },
    },
    rpc: {
      register(contract: Record<string, unknown>) {
        rpc.push(...Object.keys(contract));
      },
    },
  } as unknown as BbPluginApi;
  return { bb, defined: () => defined, providers, rpc };
}

test("server.ts registers exactly the schema's settings with its defaults", async () => {
  const fake = fakeBb();
  await plugin(fake.bb);
  assert.equal(fake.defined(), SETTINGS);
  assert.deepEqual(fake.providers, ["devin-cli"]);
  assert.deepEqual(fake.rpc, ["provider-usage.v1.listResources", "provider-usage.v1.getResource"]);
});

test("every select default is one of its options", () => {
  for (const [key, descriptor] of Object.entries(SETTINGS)) {
    if (descriptor.type !== "select") continue;
    assert.ok((descriptor.options as string[]).includes(descriptor.default), key);
    for (const option of descriptor.options) {
      assert.ok(descriptor.experimental_optionLabels[option as keyof typeof descriptor.experimental_optionLabels], `${key}: ${option} has a label`);
    }
  }
});

test("optionOf returns a known option or the default", () => {
  assert.equal(optionOf("overlaySize", "large"), "large");
  assert.equal(optionOf("overlaySize", "huge"), "comfortable");
  assert.equal(optionOf("overlayPosition", undefined), "bottom-right");
  assert.equal(optionOf("overlayHeadline", 7), "weekly");
});
