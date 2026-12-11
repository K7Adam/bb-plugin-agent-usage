import type { BbPluginApi } from "@get-bb/plugin-sdk";

import { registerProviders } from "./src/providers.ts";
import { SETTINGS } from "./src/settings-schema.ts";
import { registerUsageSource } from "./src/usage-source.ts";

export default async function plugin(bb: BbPluginApi) {
  // Settings are read once per load: reload the plugin after changing one. The
  // provider launch settings (command, process model and refusal fallback)
  // are also read for every new session.
  const settings = bb.settings.define(SETTINGS);
  const { devinCommand, devinProcessModel, devinRefusalFallback } = await settings.get();

  registerProviders(bb, {
    devinCommand: devinCommand.trim() || "devin",
    devinProcessModel,
    devinRefusalFallback,
  });
  registerUsageSource(bb);
}
