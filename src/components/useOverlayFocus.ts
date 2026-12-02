import { useEffect, type RefObject } from "react";

/** On open, focus moves to the overlay's close button; on close, it returns to whatever opened it. */
export function useOverlayFocus(close: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
    };
  }, [close]);
}
