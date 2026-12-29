"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { pop, swap } from "@/lib/motion-presets";

export type BadgeTone = "brand" | "danger" | "neutral";

export interface BadgeProps {
  /** Count mode. Renders nothing at 0 unless `dot` is set. */
  count?: number;
  /** Dot mode: presence only, no number. Wins over `count`. */
  dot?: boolean;
  /** Above this, renders `${max}+`. */
  max?: number;
  tone?: BadgeTone;
  /** Page-coloured halo so the pill separates from the glyph beneath. */
  ring?: boolean;
  /** Screen-reader text. */
  label?: string;
  /** Positioning only. The badge never positions itself. */
  className?: string;
}

const BASE_COUNT =
  "pointer-events-none inline-flex items-center justify-center h-[18px] min-w-[18px] px-[5px] rounded-pill font-sans text-[calc(10.5px*var(--ws-fs))] font-semibold leading-none tracking-[-0.01em] tabular-nums";

const BASE_DOT = "pointer-events-none inline-block h-2 w-2 rounded-pill";

/**
 * `danger` is the DEFAULT (owner ruling 2026-08-27, via Greg): an unread badge
 * is an alert, not a brand moment, and red is what a count on a bell means
 * everywhere else on a phone. It was `brand`, which the cyan rebrand turned
 * into a cyan dot on a cyan-accented nav — legible, but it stopped reading as
 * "you have something waiting".
 *
 * This is also why gold/brand stays reserved: the one place it appears on the
 * nav is the ACTIVE tab, so a brand-coloured badge competed with it.
 */
const TONE: Record<BadgeTone, string> = {
  brand: "bg-brand text-brand-on",
  /* White, not `text-page`. On dark, page ink is near-black on red — which is
     legible but reads as a warning chip rather than a notification count. Every
     platform draws this as white on red, and it is the same white in both
     themes because the badge fill does not change with the theme. */
  danger: "bg-danger text-white",
  /* The DS neutral tone: the ink wash with a hairline rim, so it reads on
     the page, on a surface and on a selected tab's thumb alike. */
  neutral: "bg-primary/10 text-primary shadow-[inset_0_0_0_1px_var(--cx-hairline)]",
};

/**
 * The one count/presence badge. Four hand-rolled variants used to drift across
 * the navs with different sizes, radii, offsets and caps.
 *
 * `ring-*` rather than `border-*`: the box is border-box, so a border eats the
 * dot's 8px instead of haloing it.
 *
 * Cap is 99, not 9. `min-w-4 px-1` already fits "99+", and every active account
 * sat permanently at "9+" before.
 */
export function Badge({
  count,
  dot = false,
  max = 99,
  tone = "danger",
  ring = true,
  label,
  className,
}: BadgeProps) {
  const n = count ?? 0;
  const text =
    n > max
      ? `${max}+`
      : n >= 1000
        ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
        : String(n);

  // The presence outlives the pill so the pill can leave. `initial={false}`:
  // a count that is already there on load is not news, only one that ARRIVES
  // gets the pop. Same for the digits: they roll when the number moves, and
  // other people's activity is what moves it, so it rolls, it never pops.
  return (
    <AnimatePresence initial={false}>
      {dot ? (
        <motion.span
          key="dot"
          role="status"
          {...pop}
          className={clsx(BASE_DOT, TONE[tone], ring && "ring-2 ring-page", className)}
        >
          <span className="sr-only">{label ?? "unread"}</span>
        </motion.span>
      ) : n > 0 ? (
        <motion.span
          key="count"
          role="status"
          aria-label={label ?? `${n} unread`}
          {...pop}
          className={clsx(
            BASE_COUNT,
            "overflow-hidden",
            TONE[tone],
            ring && "ring-1 ring-page",
            className,
          )}
        >
          <span className="relative inline-flex">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={text} {...swap} className="inline-block">
                {text}
              </motion.span>
            </AnimatePresence>
          </span>
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Icon with a badge pinned to it. One canonical anchor so the pill sits inside
 * the hit target instead of overhanging its corner.
 */
export function BadgedIcon({
  children,
  size = 22,
  className,
  ...badge
}: BadgeProps & { children: React.ReactNode; size?: number }) {
  return (
    <span
      className={clsx("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {children}
      <Badge {...badge} className="absolute -top-1 -right-1.5" />
    </span>
  );
}
