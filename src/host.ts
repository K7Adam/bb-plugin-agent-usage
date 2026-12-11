// The plugin's `bb.host` entry: bb's ACP bridge (`provider-bridge/acp`) runs
// Devin. The Devin dialect adds `provider/health`, `provider/usage`, and
// Devin's `_meta` tool identity & exit-code preservation (`src/devin-dialect.ts`).

import {
  experimental_acpProviderBridge,
  experimental_registerAcpDialect,
} from "@get-bb/plugin-sdk/provider-bridge/acp";

import { DEVIN_DIALECT_ID } from "./agents.ts";
import { readDevinAccount, readDevinUsage } from "./collectors/devin.ts";
import { devinDialectHooks } from "./devin-dialect.ts";

// `installation` is not declared for the provider, so bb never runs this
// installer; the bridge's dialect type requires one.
experimental_registerAcpDialect({
  id: DEVIN_DIALECT_ID,
  ...devinDialectHooks,
  maintenance: {
    loginCommand: "devin auth login",
    installer: () => ({ command: "devin", args: ["update"], displayCommand: "devin update" }),
    readAccount: readDevinAccount,
    readUsage: () => readDevinUsage(),
  },
});

export const experimental_providerBridge = experimental_acpProviderBridge;
