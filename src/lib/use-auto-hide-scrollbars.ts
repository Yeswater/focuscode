import { useEffect } from "react";

export const SCROLLBAR_HIDE_DELAY_MS = 1500;

export function useAutoHideScrollbars(delayMs = SCROLLBAR_HIDE_DELAY_MS) {
  useEffect(() => {
    const timers = new Map<Element, number>();

    function handleScroll(event: Event) {
      const target = event.target;
      const element =
        target instanceof Element
          ? target
          : document.scrollingElement ?? document.documentElement;
      const existing = timers.get(element);
      if (existing !== undefined) window.clearTimeout(existing);
      element.classList.add("is-scroll-visible");
      const timer = window.setTimeout(() => {
        timers.delete(element);
        element.classList.remove("is-scroll-visible");
      }, delayMs);
      timers.set(element, timer);
    }

    document.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("scroll", handleScroll, true);
      for (const [element, timer] of timers) {
        window.clearTimeout(timer);
        element.classList.remove("is-scroll-visible");
      }
      timers.clear();
    };
  }, [delayMs]);
}
