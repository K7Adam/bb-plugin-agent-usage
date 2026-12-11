import assert from "node:assert/strict";
import test from "node:test";

import type { BbPluginApi } from "@get-bb/plugin-sdk";

import plugin from "../server.ts";
import { DEVIN_DIALECT_ID, DEVIN_PROVIDER_ID } from "../src/agents.ts";
import { devinDialect } from "../src/devin-host-dialect.ts";

type Declaration = Parameters<BbPluginApi["providers"]["register"]>[0];

/** Loads the server entry against stored settings and returns the Devin declaration. */
async function loadWith(stored: Record<string, unknown>): Promise<Declaration> {
  const declarations = new Map<string, Declaration>();
  const bb = {
    settings: {
      define(descriptors: Record<string, { default?: unknown }>) {
        return {
          get: async () =>
            Object.fromEntries(Object.entries(descriptors).map(([key, d]) => [key, stored[key] ?? d.default])),
        };
      },
    },
    providers: {
      register(declaration: Declaration) {
        declarations.set(declaration.id, declaration);
      },
    },
    rpc: { register() {} },
  } as unknown as BbPluginApi;
  await plugin(bb);
  const devin = declarations.get(DEVIN_PROVIDER_ID);
  assert.ok(devin);
  return devin;
}

function launchCommand(declaration: Declaration): string {
  assert.ok(declaration.deriveProviderOptions);
  const options = declaration.deriveProviderOptions({
    threadId: "thr_test",
    projectId: "proj_test",
    model: "model",
    permissionMode: "accept-edits",
    settings: {},
  }) as { acpLaunchSpec: { command: string } };
  return options.acpLaunchSpec.command;
}

test("the server trims the stored Devin command", async () => {
  assert.equal(launchCommand(await loadWith({ devinCommand: "  C:/tools/devin.exe  " })), "C:/tools/devin.exe");
});

test("the server falls back to devin for a blank command", async () => {
  assert.equal(launchCommand(await loadWith({ devinCommand: "   " })), "devin");
  assert.equal(launchCommand(await loadWith({})), "devin");
});

test("the host dialect carries the Devin id and maintenance hooks", () => {
  assert.equal(devinDialect.id, DEVIN_DIALECT_ID);
  assert.equal(devinDialect.maintenance.loginCommand, "devin auth login");
  assert.deepEqual(devinDialect.maintenance.installer(), {
    command: "devin",
    args: ["update"],
    displayCommand: "devin update",
  });
  assert.equal(typeof devinDialect.maintenance.readAccount, "function");
  assert.equal(typeof devinDialect.maintenance.readUsage, "function");
  assert.equal(typeof devinDialect.toolIdentity, "function");
});
