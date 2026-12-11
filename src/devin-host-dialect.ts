// The Devin dialect that host.ts registers with bb's ACP bridge: the event
// hooks from devin-dialect.ts plus the maintenance hooks (login, update,
// account and usage). Kept apart from host.ts so tests can check it without
// registering anything.

import type { AcpDialect } from "@get-bb/plugin-sdk/provider-bridge/acp";

import { DEVIN_DIALECT_ID } from "./agents.ts";
import { readDevinAccount, readDevinUsage } from "./collectors/devin.ts";
import { devinDialectHooks } from "./devin-dialect.ts";

// `installation` is not declared for the provider, so bb never runs this
// installer. The bridge's dialect type requires one.
export const devinDialect = {
  id: DEVIN_DIALECT_ID,
  ...devinDialectHooks,
  maintenance: {
    loginCommand: "devin auth login",
    installer: () => ({ command: "devin", args: ["update"], displayCommand: "devin update" }),
    readAccount: readDevinAccount,
    readUsage: () => readDevinUsage(),
  },
} satisfies AcpDialect;
