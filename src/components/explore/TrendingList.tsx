"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useSetAtom } from "jotai";
import { CaretDown, MagnifyingGlass, PencilSimple } from "@phosphor-icons/react";
import {
  discloseItem,
  fanFace,
  press,
  thumbSpring,
  unfold,
} from "@/lib/motion-presets";
import { composeOpenAtom } from "@/store/ui.atom";
import { pendingDraftAtom } from "@/store/drafts.atom";
import { compactTrendPosts } from "@/lib/utils";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useT } from "@/i18n/client";
import { resolveCategoryLabel } from "@/lib/categories";
import type { TrendingTopic } from "@/store/trends.atom";
import { ExploreSection, useEdgeFade } from "./ExploreSection";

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
 * Rows open in place (owner 2026-12-03, prototype port: progressive
 * disclosure): a tap unfolds the faces into names, the post count and two
 * doors, "See posts" (what the tap used to do: drive the search box on this
 * page) and "Post about" (the compose window prefilled through
 * `pendingDraftAtom`, the channel the drafts sheet and Vivid already use).
 * One row open at a time; Escape folds it. No chart: there is no series
 * behind a trend to draw one from.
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
  // The one row open in place, by title.
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const setPendingDraft = useSetAtom(pendingDraftAtom);
  const setComposeOpen = useSetAtom(composeOpenAtom);
  const listRef = useRef<HTMLDivElement>(null);
  const chipFade = useEdgeFade<HTMLDivElement>();

  // Escape folds the open row and puts focus back on its head.
  useEffect(() => {
    if (!openTitle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const head = listRef.current?.querySelector<HTMLElement>(
        '[aria-expanded="true"][data-trend-head]',
      );
      setOpenTitle(null);
      head?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openTitle]);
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
      // Rows run edge to edge with 16px sides (prototype .trend). Phones
      // keep the Figma inset rows (8px in, mobile first, owner 2026-12-04)
      // through the px-2 on the lists below.
      bleed
      trailing={
        <span className="shrink-0 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted">
          {t("rail.scope")}
        </span>
      }
    >
      {!loading && !failed && categories.length > 2 && (
        // One sideways row, never a wrap (owner 2026-12-04, Explore audit:
        // "one row of topic chips"); it fades at an edge with more past it.
        <div
          ref={chipFade.ref}
          style={chipFade.style}
          className="mb-3 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:mb-2.5 md:px-[22px] md:pt-1 [&::-webkit-scrollbar]:hidden"
        >
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setOpenTitle(null);
              }}
              aria-pressed={category === c}
              // The prototype's .chip: 36px, 0 15px, 14px 500; on = inverted.
              className={clsx(
                "relative h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-pill bg-primary/5 px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-medium transition-colors md:h-9 md:border md:border-hairline md:bg-surface md:px-[15px] md:text-[calc(14px*var(--ws-fs))]",
                category === c ? "text-page" : "text-muted hover:text-primary md:text-primary/80",
              )}
            >
              {category === c && (
                // One fill that slides between chips, as in ui/Tabs.
                <motion.span
                  aria-hidden
                  layoutId={chipThumbId}
                  transition={thumbSpring}
                  className="absolute inset-0 rounded-pill bg-primary md:-inset-px"
                />
              )}
              <span className="relative">{c === "all" ? t("search.filter.all") : resolveCategoryLabel(c)}</span>
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <div className="flex flex-col px-2 md:px-0">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i}>
              <div className="px-2 py-2.5 md:hidden">
                <div className="skeleton mb-1.5 h-4 w-3/4 rounded-sm" />
                <div className="skeleton h-3.5 w-24 rounded-sm" />
              </div>
              <div className="hidden items-center gap-3.5 px-[22px] py-3 md:flex">
                <div className="skeleton h-4 w-5 rounded-sm" />
                <div className="flex-1">
                  <div className="skeleton mb-1.5 h-3 w-24 rounded-sm" />
                  <div className="skeleton mb-1.5 h-4 w-3/4 rounded-sm" />
                  <div className="skeleton h-3 w-16 rounded-sm" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : failed ? (
        <button
          type="button"
          onClick={onRetry}
          className="mx-6 my-2 h-10 cursor-pointer md:mx-[22px] rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
        >
          {t("rail.retry")}
        </button>
      ) : visible.length === 0 ? (
        <p className="px-6 py-3 md:px-[22px] font-sans text-[calc(14px*var(--ws-fs))] text-muted">{t("rail.noTrends")}</p>
      ) : (
        <div ref={listRef} className="flex flex-col px-2 md:px-0">
          <AnimatePresence initial={false}>
          {visible.slice(0, expanded ? EXPANDED : FIRST_VIEW).map((trend, i) => {
            const title = trend.title.replace(/^#/, "");
            const isOpen = openTitle === trend.title;
            const detailId = `${chipThumbId}-trend-${i}`;
            // A one-word trend posts as a hashtag; a phrase posts as itself
            // (a "#" in front of a phrase would tag only its first word).
            const tag = /\s/.test(title) ? title : `#${title}`;
            const people = trend.people ?? [];
            const peopleCount = Math.max(trend.peopleCount ?? 0, people.length);
            return (
              <motion.div
                key={trend.title}
                // Position only: the open row grows by its own height
                // animation, and a size layout would stretch it on the way.
                layout={reduced ? false : "position"}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0 }}
                transition={LIST_TRANSITION}
                // An open row takes the brand wash (prototype .trend li.open).
                className={clsx(
                  "rounded-xl transition-colors md:rounded-none md:duration-[350ms]",
                  isOpen && "bg-primary/5 md:bg-brand/[0.07]",
                )}
              >
              <button
                type="button"
                data-trend-head
                aria-expanded={isOpen}
                aria-controls={detailId}
                onClick={() => setOpenTitle(isOpen ? null : trend.title)}
                className={clsx(
                  // The prototype's .trend li: 12px 16px, gap 14.
                  "flex w-full cursor-pointer items-start gap-3.5 rounded-xl px-2 py-3 text-left transition-colors md:items-center md:rounded-none md:px-[22px]",
                  !isOpen && "hover:bg-primary/5 md:hover:bg-primary/[0.02]",
                )}
              >
                {/* Rank: 20px wide, 600, muted (prototype .rk). */}
                <span className="hidden w-5 shrink-0 select-none font-sans text-[calc(15px*var(--ws-fs))] font-semibold tabular-nums text-muted md:inline">
                  {i + 1}
                </span>
                {/* Phones: the Figma "01" in brand ink. */}
                <span className="select-none pt-0.5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold tabular-nums text-gold md:hidden">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {/* Category over the title over the count, 12.5 / 15.5 /
                    12.5 (prototype .tx). */}
                <span className="flex min-w-0 flex-1 flex-col">
                  {trend.category && (
                    <span className="hidden truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted md:block">
                      {resolveCategoryLabel(trend.category)}
                    </span>
                  )}
                  {/* Two lines before it ends, never one (owner 2026-12-04,
                      Explore audit): a phrase trend lost its point to an
                      ellipsis on a phone. */}
                  <span className="line-clamp-2 break-words font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary md:text-[calc(15.5px*var(--ws-fs))]">
                    {title}
                  </span>
                  {/* One line on a phone (mobile audit 2026-12-05): a long
                      category ellipsises, the post count never wraps under it. */}
                  <span className="flex min-w-0 font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-muted md:block md:text-[calc(12.5px*var(--ws-fs))]">
                    {trend.category && (
                      <span className="min-w-0 truncate whitespace-pre md:hidden">{`${resolveCategoryLabel(trend.category)} · `}</span>
                    )}
                    <span className="shrink-0 whitespace-nowrap">{compactTrendPosts(trend)}</span>
                  </span>
                </span>

                {/* Who is posting into this tag: five faces, then the rest as
                    a count. They fan out into names when the row opens. */}
                {!isOpen && people.length > 0 && (
                  <span className="flex shrink-0 items-center self-center pl-1">
                    {/* Three faces on a phone, five from md (mobile audit
                        2026-12-05: five crushed the title column at 375). */}
                    {people.slice(0, 5).map((person, pi) => (
                      <span
                        key={person.username}
                        title={`@${person.username}`}
                        className={clsx(
                          "relative -ml-2 h-6 w-6 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-page first:ml-0",
                          pi >= 3 && "hidden md:block",
                        )}
                        style={{ zIndex: 5 - pi }}
                      >
                        <SafeAvatar src={person.avatar} />
                      </span>
                    ))}
                    {peopleCount > 3 && (
                      <span className="relative -ml-2 flex h-6 shrink-0 items-center rounded-pill bg-raised pl-2.5 pr-1.5 font-sans text-[calc(10px*var(--ws-fs))] font-semibold tabular-nums text-muted ring-2 ring-page md:hidden">
                        +{peopleCount - Math.min(3, people.length)}
                      </span>
                    )}
                    {(trend.peopleCount ?? 0) > 5 && (
                      <span className="relative -ml-2 hidden h-6 shrink-0 items-center rounded-pill bg-raised pl-2.5 pr-1.5 font-sans text-[calc(10px*var(--ws-fs))] font-semibold tabular-nums text-muted ring-2 ring-page md:flex">
                        +{(trend.peopleCount ?? 0) - 5}
                      </span>
                    )}
                  </span>
                )}
                <CaretDown
                  size={14}
                  weight="bold"
                  aria-hidden
                  className={clsx(
                    "mt-1 shrink-0 self-start text-subtle transition-transform md:mt-0 md:self-center duration-[var(--ws-motion-base)]",
                    isOpen && "rotate-180",
                  )}
                />
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    key="detail"
                    id={detailId}
                    {...unfold(reduced ?? false)}
                    className="overflow-hidden"
                  >
                    {/* Under the words: 22 + 20 + 14 from md. */}
                    <div className="flex flex-col gap-3 pb-3 pl-[46px] pr-2 md:pb-4 md:pl-[56px] md:pr-[22px] md:pt-1">
                      {people.length > 0 && (
                        <motion.div {...discloseItem(0, reduced ?? false)} className="flex flex-col gap-1.5">
                          <span className="font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-muted">
                            {peopleCount === 1
                              ? t("explore.trend.peopleOne")
                              : t("explore.trend.peopleMany").replace(
                                  "{n}",
                                  String(peopleCount),
                                )}
                          </span>
                          <ul className="flex flex-wrap gap-1.5">
                            {people.slice(0, 5).map((person, j) => (
                              <motion.li key={person.username} {...fanFace(j, reduced ?? false)}>
                                <Link
                                  href={`/profile/${person.username}`}
                                  className="flex h-8 items-center gap-1.5 rounded-pill bg-primary/5 pl-1 pr-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/10"
                                >
                                  <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-pill bg-raised">
                                    <SafeAvatar src={person.avatar} />
                                  </span>
                                  @{person.username}
                                </Link>
                              </motion.li>
                            ))}
                          </ul>
                        </motion.div>
                      )}
                      <motion.div
                        {...discloseItem(1, reduced ?? false)}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <motion.button
                          {...press}
                          type="button"
                          onClick={() => onPick(title)}
                          className="inline-flex h-10 cursor-pointer items-center md:h-9 gap-1.5 rounded-pill bg-primary px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-page transition-colors hover:bg-primary/85"
                        >
                          <MagnifyingGlass size={15} weight="bold" />
                          {t("explore.trend.seePosts")}
                        </motion.button>
                        <motion.button
                          {...press}
                          type="button"
                          onClick={() => {
                            setPendingDraft(`${tag} `);
                            setComposeOpen(true);
                          }}
                          className="inline-flex h-10 max-w-full cursor-pointer md:h-9 items-center gap-1.5 rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
                        >
                          <PencilSimple size={15} />
                          <span className="truncate" title={tag}>
                            {t("explore.trend.postAbout").replace("{tag}", tag)}
                          </span>
                        </motion.button>
                      </motion.div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              </motion.div>
            );
          })}
          </AnimatePresence>
          {/* Reveals the rest in place, never a navigation. */}
          {visible.length > FIRST_VIEW && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="min-h-10 cursor-pointer self-start rounded-pill px-2 py-2.5 text-left md:px-[22px] font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
            >
              {expanded ? t("rail.showLess") : t("rail.showMore")}
            </button>
          )}
        </div>
      )}
    </ExploreSection>
  );
}
