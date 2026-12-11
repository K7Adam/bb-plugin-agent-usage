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
  assert.equal(optionOf("overlayHeadline", 7), "tightest");
});

type Validated = { issues?: readonly { message: string }[] };

function validate(key: keyof typeof SETTINGS, value: unknown): boolean {
  const descriptor = SETTINGS[key] as { experimental_schema?: { "~standard": { validate(v: unknown): unknown } } };
  assert.ok(descriptor.experimental_schema, `${key} declares a schema`);
  const result = descriptor.experimental_schema["~standard"].validate(value) as Validated;
  assert.ok(!(result instanceof Promise), `${key} validates synchronously`);
  return result.issues === undefined;
}

test("every setting's default passes its own schema", () => {
  for (const [key, descriptor] of Object.entries(SETTINGS)) {
    if (!("experimental_schema" in descriptor)) continue;
    assert.ok(validate(key as keyof typeof SETTINGS, descriptor.default), key);
  }
});

test("the number settings reject values outside their range", () => {
  assert.ok(validate("overlayRefreshMinutes", 0));
  assert.ok(validate("overlayRefreshMinutes", 1440));
  assert.ok(!validate("overlayRefreshMinutes", -1));
  assert.ok(!validate("overlayRefreshMinutes", 99999));
  assert.ok(validate("overlayWarnBelow", 0));
  assert.ok(!validate("overlayWarnBelow", 150));
  assert.ok(!validate("overlayCritBelow", -5));
  assert.ok(!validate("overlayCritBelow", Number.NaN));
});

test("the custom color must be a CSS hex color", () => {
  for (const ok of ["#abc", "#abcd", "#8b5cf6", "#8B5CF680"]) assert.ok(validate("overlayCustomColor", ok), ok);
  for (const bad of ["", "8b5cf6", "#12", "#1234567", "purple", "#ggg"]) assert.ok(!validate("overlayCustomColor", bad), bad);
});

test("the dock must be edge:fraction or empty", () => {
  for (const ok of ["", "right:0.62", "left:0", "top:1", "bottom:0.5"]) assert.ok(validate("overlayDock", ok), ok);
  for (const bad of ["right", "middle:0.5", "right:1.5", "right:-0.1", "0.62"]) assert.ok(!validate("overlayDock", bad), bad);
});

test("the provider filter must be comma-separated ids or empty", () => {
  for (const ok of ["", "devin-cli", "claude-code,codex", "claude-code, codex"]) assert.ok(validate("overlayProviders", ok), ok);
  for (const bad of ["claude code", "a,,b", ",a", "a;b"]) assert.ok(!validate("overlayProviders", bad), bad);
});
