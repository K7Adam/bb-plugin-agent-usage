// The plugin's `bb.host` entry: bb's ACP bridge (`provider-bridge/acp`) runs
// Devin. The Devin dialect adds `provider/health`, `provider/usage`, and
// Devin's `_meta` tool identity & exit-code preservation (`src/devin-dialect.ts`).

import {
  experimental_acpProviderBridge,
  experimental_registerAcpDialect,
} from "@get-bb/plugin-sdk/provider-bridge/acp";

import { devinDialect } from "./devin-host-dialect.ts";

experimental_registerAcpDialect(devinDialect);

export const experimental_providerBridge = experimental_acpProviderBridge;
