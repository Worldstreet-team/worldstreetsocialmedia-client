"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import clsx from "clsx";
import { motion, useReducedMotionConfig } from "framer-motion";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { motionReduced } from "@/lib/motion";
import { thumbSpring } from "@/lib/motion-presets";

/** How far into the row the edge fade reaches, in px. */
const FADE = 40;

export interface TopicChip<K extends string> {
  key: K;
  label: string;
}

/**
 * Space Voice's topic row (owner 2026-12-04: "the categories are just plain
 * text. I want each to have a rounded background. The active one shows a
 * WHITE background in dark mode and a BLACK background in light mode").
 *
 * Its own markup rather than the shared `ui/Tabs`, so the other tab rows in
 * the app keep their look. Every chip is a pill on the resting wash; the
 * selected one is the ink itself (`bg-primary`, white on black, black on
 * paper) with the page colour as its text, which is the prototype's
 * `.chip.on` (inverted). The ink is ONE element that slides between chips
 * (a per-instance `layoutId`); under reduced motion it simply sits on the
 * selected chip.
 *
 * Fourteen verticals never fit, so the row scrolls, fades whichever edge
 * has more and, with a mouse, puts a round arrow there (the 2026-10-15
 * ruling that came with Tabs: "I didn't even know it's swipable"). A
 * vertical wheel over the row scrolls it sideways, and the selected chip is
 * always scrolled into view.
 */
export function TopicChips<K extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: TopicChip<K>[];
  value: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  className?: string;
}) {
  const thumbId = useId();
  const reduced = useReducedMotionConfig();
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((e) =>
      e.left === left && e.right === right ? e : { left, right },
    );
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [measure]);

  // The selected chip is never left off-screen, on load or after a change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: value is the trigger.
  useEffect(() => {
    const el = row.current;
    const chip = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !chip) return;
    const from = chip.offsetLeft - FADE;
    const to = chip.offsetLeft + chip.offsetWidth + FADE - el.clientWidth;
    if (el.scrollLeft > from || el.scrollLeft < to)
      el.scrollTo({
        left: el.scrollLeft > from ? Math.max(0, from) : to,
        behavior: motionReduced() ? "auto" : "smooth",
      });
  }, [value]);

  const nudge = (dir: -1 | 1) => {
    const el = row.current;
    if (!el) return;
    el.scrollBy({
      left: dir * el.clientWidth * 0.7,
      behavior: motionReduced() ? "auto" : "smooth",
    });
  };

  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent" : "#000"}, #000 ${edges.left ? FADE : 0}px, #000 calc(100% - ${edges.right ? FADE : 0}px), ${edges.right ? "transparent" : "#000"})`
      : undefined;

  const arrow = (dir: -1 | 1) => (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      onClick={() => nudge(dir)}
      className={clsx(
        "absolute top-1/2 z-[1] hidden size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-pill bg-raised text-primary shadow-card ring-1 ring-inset ring-hairline transition-colors hover:bg-chip [@media(pointer:fine)]:flex",
        dir < 0 ? "left-0" : "right-0",
      )}
    >
      {dir < 0 ? (
        <CaretLeft size={15} weight="bold" />
      ) : (
        <CaretRight size={15} weight="bold" />
      )}
    </button>
  );

  return (
    <div className={clsx("relative min-w-0", className)}>
      {edges.left && arrow(-1)}
      {edges.right && arrow(1)}
      <motion.div
        ref={row}
        role="tablist"
        aria-label={ariaLabel}
        onScroll={measure}
        // The row scrolls sideways; without this the ink is measured as if
        // it did not, and slides from the wrong place.
        layoutScroll
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        className="flex gap-2 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map(({ key, label }) => {
          const active = key === value;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(key)}
              className={clsx(
                // 34px on a phone, 36px from md (TYPE-SPEC chips); 14px.
                "relative flex h-[34px] shrink-0 items-center whitespace-nowrap rounded-pill px-[15px] font-sans text-[calc(14px*var(--ws-fs))] transition-colors md:h-9",
                active
                  ? "font-semibold text-page"
                  : "cursor-pointer bg-primary/5 font-medium text-muted ring-1 ring-inset ring-hairline hover:bg-primary/10 hover:text-primary",
              )}
            >
              {active &&
                (reduced ? (
                  <span
                    aria-hidden
                    className="absolute inset-0 rounded-pill bg-primary"
                  />
                ) : (
                  <motion.span
                    aria-hidden
                    layoutId={thumbId}
                    transition={thumbSpring}
                    className="absolute inset-0 rounded-pill bg-primary"
                  />
                ))}
              {/* Positioned, so it paints above the ink. */}
              <span className="relative">{label}</span>
            </button>
          );
        })}
      </motion.div>
    </div>
  );
}
