import { experimental_usePanelTabs, experimental_usePluginId, useComposer } from "@get-bb/plugin-sdk/app";

import { PluginPortal } from "../components/UsageSheet.tsx";
import { useOverlayConfig } from "../hooks.ts";
import { UsageHeaderAction } from "./UsageHeaderAction.tsx";

/**
 * Header-style usage on bb's root compose surface. bb has no new-thread header
 * slot, so a bare composer customization supplies the surface-scoped composer
 * and panel state, while the control itself is portalled to the top-right of
 * the window. It hides while that surface's side panel owns the top strip. The
 * selected composer provider leads because no thread exists yet.
 */
export function UsageNewThreadHeader() {
  const config = useOverlayConfig();
  const composer = useComposer();
  const panel = experimental_usePanelTabs();
  const pluginId = experimental_usePluginId();
  const active = config.placement === "header" && !panel.open;
  const compact = config.form === "mobile";

  if (!active) return null;

  return (
    <PluginPortal pluginId={pluginId}>
      <div
        className="fixed"
        style={{
          zIndex: 39,
          top: `calc(${compact ? "0.375rem" : "0.625rem"} + env(safe-area-inset-top))`,
          right: `calc(${compact ? "3.5rem" : "3rem"} + env(safe-area-inset-right) + var(--bb-window-frame-lip, 0px))`,
        }}
      >
        <UsageHeaderAction
          isCompactViewport={compact}
          leadProviderId={composer.selection?.providerId}
          currentProviderLabel="selected provider"
        />
      </div>
    </PluginPortal>
  );
}
