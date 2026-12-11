import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";

const SUPPORTS_ANCHOR =
  typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("position-area: block-end");
/** Time the pointer has to move from the trigger onto the tip. */
const HIDE_DELAY_MS = 200;

/**
 * Tip state for a trigger: shown on mouse hover and on keyboard focus, hidden
 * on leave, blur and Esc, and kept open while the pointer is on the tip itself
 * (WCAG 1.4.13). The tip repeats the trigger's accessible name, so it is hidden
 * from assistive technology.
 */
export function useTriggerTip(enabled: boolean) {
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHide = useCallback(() => {
    if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    hideTimer.current = null;
  }, []);
  const show = useCallback(() => {
    cancelHide();
    setVisible(true);
  }, [cancelHide]);
  const hide = useCallback(() => {
    cancelHide();
    setVisible(false);
  }, [cancelHide]);
  const hideSoon = useCallback(() => {
    cancelHide();
    hideTimer.current = setTimeout(() => setVisible(false), HIDE_DELAY_MS);
  }, [cancelHide]);
  useEffect(() => cancelHide, [cancelHide]);

  return {
    visible: enabled && visible,
    hide,
    triggerProps: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse") show();
      },
      onPointerLeave: (event: PointerEvent) => {
        if (event.pointerType === "mouse") hideSoon();
      },
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (event.currentTarget.matches(":focus-visible")) show();
      },
      onBlur: hide,
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === "Escape") hide();
      },
    },
    tipProps: { onPointerEnter: cancelHide, onPointerLeave: hideSoon },
  };
}

/**
 * The tip itself: a manual popover in the top layer, so no header or overlay
 * clips it, placed next to the trigger with anchor positioning. Browsers
 * without anchor positioning show no tip; the trigger's name has the same text.
 */
export function TriggerTip({
  visible,
  anchorName,
  area,
  lines,
  tipProps,
}: {
  visible: boolean;
  anchorName: string;
  area: string;
  lines: readonly string[];
  tipProps: { onPointerEnter: () => void; onPointerLeave: () => void };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const show = SUPPORTS_ANCHOR && visible && lines.length > 0;
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const open = element.matches(":popover-open");
    if (show && !open) element.showPopover();
    else if (!show && open) element.hidePopover();
  }, [show]);
  if (!SUPPORTS_ANCHOR) return null;
  return (
    <div
      ref={ref}
      popover="manual"
      aria-hidden="true"
      {...tipProps}
      className="au-tip max-w-80 rounded-md border-0 bg-primary px-2.5 py-1.5 text-xs leading-snug text-primary-foreground shadow-md"
      style={{ ["--au-anchor" as string]: anchorName, ["--au-tip-area" as string]: area }}
    >
      {lines.map((line, index) => (
        <span key={index} className="block whitespace-nowrap">
          {line}
        </span>
      ))}
    </div>
  );
}
