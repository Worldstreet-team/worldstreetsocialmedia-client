"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { CATEGORIES, VERTICALS } from "@/data/categories";
import { VERTICAL_ICON } from "@/data/verticalIcons";
import { useT } from "@/i18n/client";
import { ExploreSection, useEdgeFade } from "./ExploreSection";
import {
  press,
  staggerItem,
  staggerParentFast,
  swap,
  thumbSpring,
} from "@/lib/motion-presets";

/**
 * The taxonomy's first browse surface. Pick a vertical, get its categories.
 *
 * A chip sets the search query rather than routing to a topic page, so browse
 * and search share one code path and no new endpoint is needed.
 *
 * Sensitive categories are excluded. They are opt-in by contract, and a browse
 * grid is not opting in.
 *
 * `bare` (owner 2026-12-04, Explore audit): Explore now keeps topics behind
 * a "Browse topics" row, which carries its own title, so the browser
 * renders without a section header of its own.
 */
export function TopicBrowser({
  onPick,
  delay,
  bare = false,
}: {
  onPick: (label: string) => void;
  delay: number;
  bare?: boolean;
}) {
  const t = useT();
  const fade = useEdgeFade<HTMLDivElement>();
  const [vertical, setVertical] = useState("markets");
  // Per instance, so a second browser on the page never steals the thumb.
  const thumbId = useId();
  const active = VERTICALS.find((v) => v.id === vertical);

  const body = (
    <>
      {/* layoutScroll: the row scrolls sideways, and the thumb has to be
          measured inside that scroll or it slides from the wrong place. */}
      {/* The row fades at whichever edge has more chips past it, so a
          chip cut by the column edge reads as "scroll", not as clipped. */}
      <motion.div
        layoutScroll
        ref={fade.ref}
        style={fade.style}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-[22px] md:px-[22px] [&::-webkit-scrollbar]:hidden"
      >
        {VERTICALS.map((v) => {
          const Icon = VERTICAL_ICON[v.id];
          const on = vertical === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setVertical(v.id)}
              aria-pressed={on}
              className={clsx(
                // The prototype's .chip (owner 2026-12-03, round 3): 36px,
                // 0 15px, 14px 500 on the surface with a hairline; the one
                // that is on is inverted (the sliding ink fill below). md
                // and up; phones keep the Figma 40px wash chip (mobile first,
                // owner 2026-12-04).
                "relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] ring-1 ring-inset ring-hairline transition-colors md:h-9 md:border md:border-hairline md:bg-surface md:px-[15px] md:font-medium md:ring-0",
                on
                  ? "font-semibold text-page"
                  : "font-medium text-muted hover:text-primary md:text-primary/80",
              )}
            >
              {/* One fill that slides between chips, not a background each
                  chip switches on. */}
              {on && (
                <motion.span
                  aria-hidden
                  layoutId={thumbId}
                  transition={thumbSpring}
                  // -inset-px: covers the chip's hairline too, so the on
                  // chip reads as one inverted pill.
                  className="absolute inset-0 rounded-pill bg-primary md:-inset-px"
                />
              )}
              <span className="relative flex items-center gap-1.5">
                {Icon && <Icon size={15} weight={on ? "fill" : "duotone"} />}
                {v.label}
              </span>
            </button>
          );
        })}
      </motion.div>

      <AnimatePresence mode="wait" initial={false}>
        {active && (
          <motion.p
            key={active.id}
            {...swap}
            className="mt-3.5 font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted md:mt-3 md:leading-[1.45]"
          >
            {active.blurb}
          </motion.p>
        )}
      </AnimatePresence>

      {/* A wrapping stack (owner 2026-12-04, Explore audit): the two-row
          sideways rail it replaces cut its last chips off at the column
          edge with no sign there were more. The topics now sit behind a
          row of their own, so the few extra rows push nothing away. */}
      {/* Re-keyed per vertical, so picking one deals its chips in. The
          fast parent keeps eleven chips inside the cascade budget. */}
      <motion.div
        key={vertical}
        variants={staggerParentFast}
        initial="hidden"
        animate="show"
        className="mt-4 flex flex-wrap gap-2 md:mt-3.5"
      >
        {CATEGORIES.filter((c) => c.vertical === vertical && !c.sensitive).map((c) => (
          <motion.button
            key={c.id}
            type="button"
            variants={staggerItem}
            {...press}
            // The gateway's post search is a literal regex over content — the
            // display label ("Stocks & Equities") appears in no post, so a
            // click searches the category's strongest keyword instead.
            onClick={() => onPick(c.keywords[0] ?? c.label)}
            className="flex h-10 shrink-0 cursor-pointer items-center rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary/85 ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary md:h-9 md:border md:border-hairline md:bg-surface md:px-[15px] md:text-primary/80 md:ring-0 md:hover:border-primary/20 md:hover:bg-surface"
          >
            {c.label}
          </motion.button>
        ))}
      </motion.div>
    </>
  );

  if (bare) return <div className="px-4 pt-1 md:px-[22px]">{body}</div>;

  return (
    <ExploreSection
      label={t("explore.section.topics")}
      delay={delay}
      collapsible
      sectionId="topics"
    >
      {body}
    </ExploreSection>
  );
}
