// App entry: registers the usage displays. The floating pill and the header
// dialog share the app overlay, the thread-header rings use the header slot,
// the new-thread composer gets the same rings, and the settings section shows
// a live preview of the pill. Every display reads the same usage snapshot of
// all providers that report usage to bb. The code lives in src/app/.

import { definePluginApp, type PluginThreadActionRegistration } from "@get-bb/plugin-sdk/app";

import { UsageHeaderAction } from "./src/app/header/UsageHeaderAction.tsx";
import {
  UsageHeaderDialog,
  usageHeaderActionItem,
  useUsageHeaderActionData,
  type HeaderUsageActionData,
} from "./src/app/header/UsageHeaderDialog.tsx";
import { UsageNewThreadHeader } from "./src/app/header/UsageNewThreadHeader.tsx";
import { UsagePillSettings } from "./src/app/settings/UsagePillSettings.tsx";
import { UsagePill } from "./src/app/UsagePill.tsx";
import { registerHeaderUsageSlot, type HeaderUsageSlots } from "./src/header-order.ts";

function UsageOverlay() {
  return (
    <>
      <UsagePill />
      <UsageHeaderDialog />
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "usage-pill", component: UsageOverlay });
  registerHeaderUsageSlot(
    app.slots as unknown as HeaderUsageSlots<
      typeof UsageHeaderAction,
      PluginThreadActionRegistration<HeaderUsageActionData>
    >,
    {
      id: "usage",
      title: "Provider usage",
      component: UsageHeaderAction,
    },
    {
      id: "usage",
      title: "Provider usage",
      icon: "Gauge",
      group: "usage",
      placement: "header",
      useData: useUsageHeaderActionData,
      item: usageHeaderActionItem,
    },
  );
  app.composer.customize({
    id: "new-thread-usage-header",
    scopes: ["new-thread"],
    banners: [
      {
        id: "usage-header",
        chrome: "bare",
        component: UsageNewThreadHeader,
      },
    ],
  });
  app.slots.settingsSection({
    id: "usage-pill",
    title: "Usage pill preview",
    description: "Live preview of the floating quota pill — click a zone to move it.",
    component: UsagePillSettings,
  });
});
