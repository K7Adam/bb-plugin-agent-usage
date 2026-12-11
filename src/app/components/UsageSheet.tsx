import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";

/** The header displays' panel shell: a click-away backdrop and the dialog,
 * as a bottom sheet with a grab handle on a phone or a popover otherwise. */
export function UsageSheet({
  compact,
  style,
  onClose,
  children,
}: {
  compact: boolean;
  style: CSSProperties;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div
        onClick={onClose}
        className={compact ? "bg-black/40" : undefined}
        style={{ position: "fixed", inset: 0, zIndex: 1000 }}
      />
      <div
        role="dialog"
        aria-label="Provider usage"
        className={`overflow-hidden border border-border bg-popover text-foreground shadow-xl ${
          compact ? "rounded-t-2xl border-b-0" : "rounded-[10px]"
        }`}
        style={style}
      >
        {compact && (
          <div aria-hidden="true" className="flex justify-center pt-2">
            <span className="h-1 w-9 rounded-full bg-muted-foreground/30" />
          </div>
        )}
        {children}
      </div>
    </>
  );
}

/** Renders into <body>. bb scopes this plugin's stylesheet to
 * [data-bb-plugin=<id>]: a portal leaves that scope unless it carries the marker. */
export function PluginPortal({ pluginId, children }: { pluginId: string; children: ReactNode }) {
  return createPortal(
    <div data-bb-plugin-root="" data-bb-plugin={pluginId} className="contents">
      {children}
    </div>,
    document.body,
  );
}
