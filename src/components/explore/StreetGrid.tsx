"use client";

import { formatCompact } from "@/lib/utils";
import Link from "next/link";
import { motion } from "framer-motion";
import { Heart, Play } from "@phosphor-icons/react";
import { useT } from "@/i18n/client";
import { ExploreSection, SectionLink } from "./ExploreSection";
import { staggerItem, staggerParent } from "@/lib/motion-presets";

export interface StreetPost {
  _id: string;
  videos?: string[];
  stats?: { likes?: number };
}

/**
 * Six vertical video tiles into The Space.
 *
 * The feed returns no poster frame, so each tile seeks its own video to 0.1s
 * with preload="metadata" to get one. Never autoplay: six decoding videos on
 * a discovery page is not worth the frame.
 */
export function StreetGrid({
  posts,
  loading,
  delay,
}: {
  posts: StreetPost[];
  loading: boolean;
  delay: number;
}) {
  const t = useT();
  // One row of three (owner 2026-12-03, prototype port: a short first
  // view per section); See all opens the full reel.
  const withVideo = posts.filter((p) => p.videos?.[0]).slice(0, 3);

  if (!loading && withVideo.length === 0) return null;

  return (
    <ExploreSection
      label={t("explore.section.street")}
      delay={delay}
      // Edge to edge, like the prototype's .tiles.
      bleed
      trailing={<SectionLink href="/live">{t("rail.seeAll")}</SectionLink>}
    >
      {/* The prototype's .tiles: three 3:4 tiles, 3px apart, square
          corners, edge to edge (owner 2026-12-03, round 3). md and up:
          phones keep the Figma 9:16 rounded tiles inside 16px (mobile
          first, owner 2026-12-04). */}
      <div className="grid grid-cols-3 gap-1.5 px-4 sm:gap-2 md:gap-[3px] md:px-0">
        {loading
          ? [0, 1, 2].map((i) => (
              <div key={i} className="skeleton aspect-[9/16] rounded-xl md:aspect-[3/4] md:rounded-none" />
            ))
          : (
            // `contents` so the tiles stay the grid's own cells.
            <motion.div
              className="contents"
              variants={staggerParent}
              initial="hidden"
              animate="show"
            >
            {withVideo.map((p) => (
              <motion.div key={p._id} variants={staggerItem}>
              <Link
                href={`/live?v=${p._id}`}
                className="group relative block aspect-[9/16] overflow-hidden rounded-xl bg-raised md:aspect-[3/4] md:rounded-none md:bg-surface"
              >
                <video
                  src={`${p.videos?.[0]}#t=0.1`}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
                {/* A 46px play disc that settles in on hover (no zoom on
                    the tile itself). Fixed light ink: it sits on video. */}
                <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 md:opacity-100 md:transition-none">
                  <span className="flex items-center justify-center md:h-[46px] md:w-[46px] md:scale-[0.7] md:rounded-pill md:bg-[#fafaf9]/20 md:opacity-0 md:transition-[opacity,transform] md:duration-[450ms] md:ease-[var(--ws-ease)] md:group-hover:scale-100 md:group-hover:opacity-100 md:group-focus-visible:scale-100 md:group-focus-visible:opacity-100">
                    <Play size={22} weight="fill" className="text-[#fafaf9] drop-shadow md:size-[18px] md:drop-shadow-none" />
                  </span>
                </span>
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0c0a09]/85 to-transparent px-2 pb-1.5 pt-6 md:from-[#0c0a09]/70 md:pb-2">
                  <span className="flex items-center gap-1 font-sans text-[calc(11px*var(--ws-fs))] font-semibold tabular-nums text-[#fafaf9] md:text-[calc(12px*var(--ws-fs))] md:[text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
                    <Heart size={11} weight="fill" className="md:size-3" />
                    {formatCompact(p.stats?.likes ?? 0)}
                  </span>
                </span>
              </Link>
              </motion.div>
            ))}
            </motion.div>
          )}
      </div>
    </ExploreSection>
  );
}
