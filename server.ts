import type { BbPluginApi } from "@get-bb/plugin-sdk";

import { registerProviders } from "./src/providers.ts";
import { SETTINGS } from "./src/settings-schema.ts";
import { registerUsageSource } from "./src/usage-source.ts";

export default async function plugin(bb: BbPluginApi) {
  // The provider launch settings (command, process model and refusal fallback)
  // are read for every new session through deriveProviderOptions. The
  // sessionless bridge options (health, usage, model list) take the command
  // read here at load: bb registers them once and settings.onChange cannot
  // replace them, so a changed command reaches them after a plugin reload, as
  // the setting's description says.
  const settings = bb.settings.define(SETTINGS);
  const { devinCommand, devinProcessModel, devinRefusalFallback } = await settings.get();

  registerProviders(bb, {
    devinCommand: devinCommand.trim() || "devin",
    devinProcessModel,
    devinRefusalFallback,
  });
  registerUsageSource(bb);
}
