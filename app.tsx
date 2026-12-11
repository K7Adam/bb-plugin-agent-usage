// App entry: registers the usage displays. The floating pill lives in the app
// overlay, the thread rings in the thread header (or, where bb has no header
// slot for custom content, in the context row above the composer), the
// new-thread composer gets the same rings in its action row, and the settings
// section shows a live preview of the pill. Every display reads the same usage
// snapshot of all providers that report usage to bb. The code lives in src/app/.

import {
  definePluginApp,
  experimental_lazy,
  type ExperimentalThreadContextSegmentRegistration,
} from "@get-bb/plugin-sdk/app";

import "./src/app/usage.css";
import { NewThreadUsage, ThreadContextUsage, ThreadHeaderUsage } from "./src/app/header/UsageRings.tsx";
import { useOverlayConfig } from "./src/app/hooks.ts";
import { UsagePill } from "./src/app/UsagePill.tsx";
import { registerHeaderUsageSlot, type HeaderUsageSlots } from "./src/header-order.ts";

/** The settings preview loads when someone opens the settings, not with the app. */
const UsagePillSettings = experimental_lazy(() =>
  import("./src/app/settings/UsagePillSettings.tsx").then((module) => ({ default: module.UsagePillSettings })),
);

function useHeaderPlacement(): boolean {
  return useOverlayConfig().placement === "header";
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "usage-pill", component: UsagePill });
  registerHeaderUsageSlot(
    app.slots as unknown as HeaderUsageSlots<typeof ThreadHeaderUsage, ExperimentalThreadContextSegmentRegistration>,
    { id: "usage", title: "Provider usage", component: ThreadHeaderUsage },
    { id: "usage", title: "Provider usage", group: "usage", summary: ThreadContextUsage, useVisible: useHeaderPlacement },
  );
  app.composer.customize({
    id: "new-thread-usage",
    scopes: ["new-thread"],
    actions: [{ id: "usage", component: NewThreadUsage }],
  });
  app.slots.settingsSection({
    id: "usage-pill",
    title: "Usage display",
    description: "Where usage shows, what it shows, and a live preview of the floating pill.",
    component: UsagePillSettings,
  });
});
