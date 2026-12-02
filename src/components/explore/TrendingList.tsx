"use client";

import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { compactTrendPosts } from "@/lib/utils";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useT } from "@/i18n/client";
import { resolveCategoryLabel } from "@/lib/categories";
import type { TrendingTopic } from "@/store/trends.atom";
import { ExploreSection } from "./ExploreSection";

/** One easing for the list breathing when a revalidation lands. */
const LIST_TRANSITION = { duration: 0.26, ease: [0.2, 0, 0, 1] as const };

/**
 * Ranked trends. Rows are buttons, not links: they drive the search box on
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
      ) : trends.length === 0 ? (
        <p className="px-2 py-3 font-sans text-[calc(14px*var(--ws-fs))] text-muted">{t("rail.noTrends")}</p>
      ) : (
        <div className="-mx-2 flex flex-col">
          <AnimatePresence initial={false}>
          {trends.slice(0, 8).map((trend, i) => {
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
                    a count. Same treatment as the rail. */}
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
        </div>
      )}
    </ExploreSection>
  );
}
