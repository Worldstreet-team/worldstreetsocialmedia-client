"use client";

import type { ProfileBadge } from "@/components/ui/UserBadges";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import type { UserSuggestion } from "@/store/suggestions.atom";
import { ExploreSection } from "./ExploreSection";
import {
  press,
  snappySpring,
  staggerItem,
  staggerParent,
} from "@/lib/motion-presets";

/** How many people the section opens with. */
const FIRST_VIEW = 3;

/**
 * Follow suggestions, minus anyone already followed this session.
 *
 * Explore is their one home since the right rail went calm (owner
 * 2026-12-03, prototype port): the rail's "Suggested for you" read the same
 * atom and endpoint, so it moved here as this section's fold. Three people
 * first; Show more reveals the rest in place.
 *
 * Follow is bg-primary, never gold: it is a repeated action, and gold is
 * reserved for the one CTA per surface.
 */
export function PeopleStrip({
  people,
  loading,
  onFollow,
  delay,
}: {
  people: (UserSuggestion & { isVerified?: boolean; badges?: ProfileBadge[] })[];
  loading: boolean;
  onFollow: (id: string) => void;
  delay: number;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? people : people.slice(0, FIRST_VIEW);

  // Rows only re-measure when the set of people changes. Without this, a
  // strip loading above would send these gliding down the page after it.
  const layoutKey = shown.map((u) => u._id).join();

  if (!loading && shown.length === 0) return null;

  return (
    <ExploreSection
      label={t("explore.section.people")}
      delay={delay}
      collapsible
      sectionId="people"
    >
      <div className="relative -mx-2 flex flex-col md:mx-0">
        {loading
          ? [0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-2.5 md:gap-2.5 md:px-0 md:py-2">
                <div className="skeleton h-12 w-12 shrink-0 rounded-pill md:h-8 md:w-8" />
                <div className="flex-1">
                  <div className="skeleton mb-1.5 h-3.5 w-28 rounded-sm" />
                  <div className="skeleton h-3 w-20 rounded-sm" />
                </div>
              </div>
            ))
          : (
            // Cascade once when suggestions land. A followed row fades out,
            // the rest close the gap, and its replacement rises alone.
            <motion.div
              className="contents"
              variants={staggerParent}
              initial="hidden"
              animate="show"
            >
            {/* popLayout, not the default: the rows only measure on the
                render where the id set changes, so the leaving row has to
                be out of the flow on that same render or the rest snap. */}
            <AnimatePresence mode="popLayout">
            {shown.map((u) => {
              const name =
                u.firstName || u.lastName
                  ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim()
                  : u.username;
              return (
                <motion.div
                  key={u._id}
                  layout
                  layoutDependency={layoutKey}
                  variants={staggerItem}
                  // An object, not the "exit" label: a label would make the
                  // row its own variant root and drop it from the cascade.
                  exit={staggerItem.exit}
                  transition={{ layout: snappySpring }}
                  // The prototype's .prow: 8px 0, gap 10, a 32px face. md
                  // and up; phones keep the Figma 48px row (mobile first,
                  // owner 2026-12-04).
                  className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-primary/5 md:gap-2.5 md:rounded-none md:px-0 md:py-2 md:hover:bg-transparent"
                >
                  <Link
                    href={`/profile/${u.username}`}
                    className="relative h-12 w-12 shrink-0 overflow-hidden rounded-pill bg-raised md:h-8 md:w-8"
                  >
                    <SafeAvatar src={u.avatar} />
                  </Link>
                  <Link href={`/profile/${u.username}`} className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary hover:underline md:text-[calc(14px*var(--ws-fs))]">
                        {name}
                      </span>
                      <UserBadges
                        isVerified={u.isVerified}
                        verification={(u as any).verification}
                        badges={u.badges}
                        size={13}
                      />
                    </span>
                    <span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] text-muted md:text-[calc(13px*var(--ws-fs))]">
                      @{u.username}
                    </span>
                  </Link>
                  <motion.button
                    type="button"
                    onClick={() => onFollow(u._id)}
                    {...press}
                    // The prototype's .align: 34px, 0 16px, 14px 600, ink.
                    className="h-10 shrink-0 cursor-pointer rounded-pill md:h-[34px] md:whitespace-nowrap bg-primary px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-page transition-colors hover:bg-primary/85 active:translate-y-px"
                  >
                    {t("rail.follow")}
                  </motion.button>
                </motion.div>
              );
            })}
            </AnimatePresence>
            </motion.div>
          )}
        {!loading && people.length > FIRST_VIEW && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="min-h-10 cursor-pointer self-start rounded-pill px-2 py-2.5 text-left md:min-h-0 md:px-0 md:py-2 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
          >
            {expanded ? t("rail.showLess") : t("rail.showMore")}
          </button>
        )}
      </div>
    </ExploreSection>
  );
}
