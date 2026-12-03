"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { thumbSpring } from "@/lib/motion-presets";
import { compactTrendPosts } from "@/lib/utils";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useT } from "@/i18n/client";
import { resolveCategoryLabel } from "@/lib/categories";
import type { TrendingTopic } from "@/store/trends.atom";
import { ExploreSection } from "./ExploreSection";

/** One easing for the list breathing when a revalidation lands. */
const LIST_TRANSITION = { duration: 0.26, ease: [0.2, 0, 0, 1] as const };

/** The first view: five rows, Show more reveals up to eight (the rail's
 *  old numbers, kept when the section moved here). */
const FIRST_VIEW = 5;
const EXPANDED = 8;

/**
 * Ranked trends: Explore is trending's one home since the right rail went
 * calm (owner 2026-12-03, prototype port). The rail's "Happening now" moved
 * here whole: the same atom, its category chips (client-side filter over
 * the same list, no extra fetch) and its five-then-Show-more fold, so the
 * page opens short and grows only on a click.
 *
 * Rows are buttons, not links: they drive the search box on
 * this page rather than navigating, so the rank number stays meaningful.
 *
 * Rows carry framer `layout` so a background refresh reads as the list
 * reordering, not a repaint: moved rows glide, new ones rise in 8px.
 */
export function TrendingList({
  trends,
  loading,
  failed,
  onRetry,
  onPick,
  delay,
}: {
  trends: TrendingTopic[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  onPick: (title: string) => void;
  delay: number;
}) {
  const t = useT();
  const reduced = useReducedMotionConfig();
  // Per instance, so two lists could never trade thumbs.
  const chipThumbId = useId();
  const [category, setCategory] = useState<string>("all");
  const [expanded, setExpanded] = useState(false);
  const categories = [
    "all",
    ...Array.from(
      new Set(trends.map((tr) => tr.category).filter(Boolean) as string[]),
    ).slice(0, 3),
  ];
  const visible =
    category === "all" ? trends : trends.filter((tr) => tr.category === category);

  return (
    <ExploreSection
      label={t("explore.section.trending")}
      delay={delay}
      collapsible
      sectionId="trending"
      trailing={
        <span className="shrink-0 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted">
          {t("rail.scope")}
        </span>
      }
    >
      {!loading && !failed && categories.length > 2 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={clsx(
                "relative h-8 cursor-pointer rounded-pill bg-primary/5 px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-medium transition-colors",
                category === c ? "text-page" : "text-muted hover:text-primary",
              )}
            >
              {category === c && (
                // One fill that slides between chips, as in ui/Tabs.
                <motion.span
                  aria-hidden
                  layoutId={chipThumbId}
                  transition={thumbSpring}
                  className="absolute inset-0 rounded-pill bg-primary"
                />
              )}
              <span className="relative">{c === "all" ? t("search.filter.all") : resolveCategoryLabel(c)}</span>
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <div className="-mx-2 flex flex-col">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="px-2 py-2.5">
              <div className="skeleton mb-1.5 h-4 w-3/4 rounded-sm" />
              <div className="skeleton h-3.5 w-24 rounded-sm" />
            </div>
          ))}
        </div>
      ) : failed ? (
        <button
          type="button"
          onClick={onRetry}
          className="mx-2 my-2 h-10 cursor-pointer rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
        >
          {t("rail.retry")}
        </button>
      ) : visible.length === 0 ? (
        <p className="px-2 py-3 font-sans text-[calc(14px*var(--ws-fs))] text-muted">{t("rail.noTrends")}</p>
      ) : (
        <div className="-mx-2 flex flex-col">
          <AnimatePresence initial={false}>
          {visible.slice(0, expanded ? EXPANDED : FIRST_VIEW).map((trend, i) => {
            const title = trend.title.replace(/^#/, "");
            return (
              <motion.button
                key={trend.title}
                layout={!reduced}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0 }}
                transition={LIST_TRANSITION}
                type="button"
                onClick={() => onPick(title)}
                className="flex w-full cursor-pointer items-start gap-3.5 rounded-xl px-2 py-3 text-left transition-colors hover:bg-primary/5"
              >
                <span className="select-none pt-0.5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold tabular-nums text-gold">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary">
                    {title}
                  </span>
                  <span className="font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-muted">
                    {trend.category ? `${resolveCategoryLabel(trend.category)} · ` : ""}
                    {compactTrendPosts(trend)}
                  </span>
                </span>

                {/* Who is posting into this tag: five faces, then the rest as
                    a count. */}
                {trend.people && trend.people.length > 0 && (
                  <span className="flex shrink-0 items-center self-center pl-1">
                    {trend.people.slice(0, 5).map((person, pi) => (
                      <span
                        key={person.username}
                        title={`@${person.username}`}
                        className="relative -ml-2 h-6 w-6 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-page first:ml-0"
                        style={{ zIndex: 5 - pi }}
                      >
                        <SafeAvatar src={person.avatar} />
                      </span>
                    ))}
                    {(trend.peopleCount ?? 0) > 5 && (
                      <span className="relative -ml-2 flex h-6 shrink-0 items-center rounded-pill bg-raised px-1.5 font-sans text-[calc(10px*var(--ws-fs))] font-semibold tabular-nums text-muted ring-2 ring-page">
                        +{(trend.peopleCount ?? 0) - 5}
                      </span>
                    )}
                  </span>
                )}
              </motion.button>
            );
          })}
          </AnimatePresence>
          {/* Reveals the rest in place, never a navigation. */}
          {visible.length > FIRST_VIEW && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="cursor-pointer self-start rounded-pill px-2 py-2.5 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
            >
              {expanded ? t("rail.showLess") : t("rail.showMore")}
            </button>
          )}
        </div>
      )}
    </ExploreSection>
  );
}
