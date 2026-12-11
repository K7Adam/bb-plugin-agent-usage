import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import type { Box } from "../placement.ts";

/** Anchor positioning is there: the popover needs no measured placement. */
const SUPPORTS_ANCHOR =
  typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("position-area: block-end");
/** `closedby` gives a modal dialog light dismiss; Safari does not have it yet. */
const SUPPORTS_CLOSEDBY = typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;

export interface SurfaceAnchor {
  /** A dashed ident unique to this trigger, set as `--au-anchor` on it and the popover. */
  name: string;
  /** Where the popover opens next to the trigger, a `position-area` value. */
  area: string;
  /** Measured placement for browsers without anchor positioning. */
  fallback(trigger: Box, popover: { width: number; height: number }): { left: number; top: number };
}

function focusInitial(container: HTMLElement): void {
  container.querySelector<HTMLElement>("[data-autofocus]")?.focus();
}

/** Desktop: a non-modal popover dialog next to its trigger, with light dismiss. */
function Popover({
  open,
  trigger,
  anchor,
  titleId,
  onClose,
  className,
  children,
}: {
  open: boolean;
  trigger: RefObject<HTMLElement | null>;
  anchor: SurfaceAnchor;
  titleId: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [placed, setPlaced] = useState<{ left: number; top: number } | null>(null);
  const { fallback } = anchor;

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const onToggle = (event: Event) => {
      if ((event as ToggleEvent).newState !== "closed") return;
      // Esc and light dismiss close the popover on their own: hand focus back
      // to the trigger unless the person moved it somewhere else.
      const active = document.activeElement;
      if (active === null || active === document.body || element.contains(active)) trigger.current?.focus();
      onClose();
    };
    element.addEventListener("toggle", onToggle);
    return () => element.removeEventListener("toggle", onToggle);
  }, [onClose, trigger]);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const shown = element.matches(":popover-open");
    if (open && !shown) {
      try {
        // The trigger as source: a click on it does not light-dismiss, and it
        // becomes the implicit anchor.
        (element.showPopover as (options?: { source?: HTMLElement }) => void)({ source: trigger.current ?? undefined });
      } catch {
        element.showPopover();
      }
      focusInitial(element);
    } else if (!open && shown) {
      element.hidePopover();
    }
  }, [open, trigger]);

  // Without anchor positioning: measure, place, and place again when the content resizes.
  useEffect(() => {
    if (SUPPORTS_ANCHOR || !open) return;
    const element = ref.current;
    if (element === null) return;
    const place = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (box === undefined) return;
      const own = element.getBoundingClientRect();
      setPlaced(fallback(box, { width: own.width, height: own.height }));
    };
    const frame = requestAnimationFrame(place);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [open, fallback, trigger]);

  const style = {
    "--au-anchor": anchor.name,
    "--au-area": anchor.area,
    ...(SUPPORTS_ANCHOR
      ? {}
      : { position: "fixed", inset: "auto", margin: 0, left: placed?.left ?? 0, top: placed?.top ?? 0, visibility: placed ? "visible" : "hidden" }),
  } as CSSProperties;

  return (
    <dialog ref={ref} popover="auto" aria-labelledby={titleId} className={`au-popover ${className}`} style={style}>
      {open && children}
    </dialog>
  );
}

/** Phone: a modal bottom sheet. The page behind is inert; Esc, the back gesture and a tap outside close it. */
function Sheet({
  open,
  trigger,
  titleId,
  onClose,
  className,
  children,
}: {
  open: boolean;
  trigger: RefObject<HTMLElement | null>;
  titleId: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const onDialogClose = () => {
      // The dialog hands focus back to what had it before. A tap does not
      // focus a button on every platform, so make sure it is the trigger.
      const active = document.activeElement;
      if (active === null || active === document.body || element.contains(active)) trigger.current?.focus();
      onClose();
    };
    element.addEventListener("close", onDialogClose);
    if (SUPPORTS_CLOSEDBY) return () => element.removeEventListener("close", onDialogClose);
    // Light dismiss where `closedby` is missing: a press and a release outside the sheet.
    const outside = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    let pressedOutside = false;
    const onDown = (event: PointerEvent) => {
      pressedOutside = outside(event);
    };
    const onUp = (event: PointerEvent) => {
      if (pressedOutside && outside(event)) element.close();
    };
    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointerup", onUp);
    return () => {
      element.removeEventListener("close", onDialogClose);
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointerup", onUp);
    };
  }, [onClose, trigger]);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      focusInitial(element);
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      closedby="any"
      aria-labelledby={titleId}
      className={`au-sheet rounded-t-2xl border-b-0 backdrop:bg-black/40 ${className}`}
    >
      {open && children}
    </dialog>
  );
}

/**
 * Where the details open: a popover next to the trigger on a desktop, a modal
 * bottom sheet on a phone. Both stay mounted and closed until `open`, take the
 * focus to their close button and give it back to the trigger.
 */
export function UsageSurface({
  open,
  compact,
  trigger,
  anchor,
  titleId,
  onClose,
  children,
}: {
  open: boolean;
  compact: boolean;
  trigger: RefObject<HTMLElement | null>;
  anchor: SurfaceAnchor;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const className = "overflow-hidden border border-border bg-popover p-0 text-foreground shadow-xl";
  return compact ? (
    <Sheet open={open} trigger={trigger} titleId={titleId} onClose={onClose} className={className}>
      {children}
    </Sheet>
  ) : (
    <Popover
      open={open}
      trigger={trigger}
      anchor={anchor}
      titleId={titleId}
      onClose={onClose}
      className={`w-[min(320px,calc(100vw-16px))] max-h-[min(70dvh,560px)] rounded-[10px] ${className}`}
    >
      {children}
    </Popover>
  );
}
