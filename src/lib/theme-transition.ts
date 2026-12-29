"use client";

import { motionReduced } from "@/lib/motion";

import { flushSync } from "react-dom";

/** Where the reveal grows from: a click (or any pointer event), or a point. */
export type ThemeTransitionOrigin =
  | { clientX: number; clientY: number }
  | null
  | undefined;

/**
 * Wraps a theme change (mode, palette or ground) in the WorldStreet design
 * system's theme switch: the new theme is revealed as a circle growing from
 * where the person clicked (see `ws-theme-reveal` in globals.css).
 *
 * Preferred path: the View Transitions API. The browser snapshots the old
 * frame, `flushSync` applies the change inside the snapshot callback, and
 * the new frame is clipped to a growing circle centred on `origin` (top
 * centre when there is no click, as the DS does). --vt-r is the distance
 * to the farthest corner, so the circle always covers the page.
 *
 * Fallback: a `.theme-switching` class on <html> that turns on colour
 * transitions for one beat (see globals.css), then detaches.
 *
 * Under reduced motion (the OS or the in-app setting, see lib/motion) both
 * paths are skipped and the swap is instant.
 */
export function withThemeTransition(
  apply: () => void,
  origin?: ThemeTransitionOrigin,
) {
  if (typeof document === "undefined") {
    apply();
    return;
  }

  if (motionReduced()) {
    apply();
    return;
  }

  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => unknown;
  };

  if (typeof doc.startViewTransition === "function") {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = origin?.clientX ?? w / 2;
    const y = origin?.clientY ?? 0;
    const r = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    const root = document.documentElement;
    root.style.setProperty("--vt-x", `${x}px`);
    root.style.setProperty("--vt-y", `${y}px`);
    root.style.setProperty("--vt-r", `${r}px`);
    doc.startViewTransition(() => {
      flushSync(apply);
    });
    return;
  }

  const root = document.documentElement;
  root.classList.add("theme-switching");
  apply();
  // One state beat plus a small buffer so the tail is not clipped.
  window.setTimeout(() => root.classList.remove("theme-switching"), 300);
}
