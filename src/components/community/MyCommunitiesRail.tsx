"use client";

import Link from "next/link";
import { Plus } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { EASE, press } from "@/lib/motion-presets";

/** One easing for the rail breathing when a refresh lands. */
const LIST_TRANSITION = { duration: 0.26, ease: EASE };

export interface RailCommunity {
  id: string;
  name: string;
  slug: string;
  avatar?: string;
}

/**
 * The communities you are in, as art tiles.
 *
 * Art first, name under it: at a glance you recognise a community by its
 * icon, not by reading four names in a column.
 *
 * Sized as the prototype's `.myc` (owner 2026-12-03, round 3): 156px cards,
 * radius 18 on the surface fill, 86px of art, the name at 14px in 10px 12px
 * 12px, 12px apart. md and up; phones keep the Figma 76px tiles with the
 * name under them (mobile first, owner 2026-12-04).
 *
 * The icon is a CIRCLE at every width (owner 2026-12-04: "make them all
 * round", like the feed tabs' community faces). On md the card keeps its
 * 156px and its height: a 72px circle 14px down stands where the 86px art
 * band was, with the name centred under it.
 */
export function MyCommunitiesRail({
  communities,
  onCreate,
}: {
  communities: RailCommunity[];
  onCreate: () => void;
}) {
  const t = useT();
  const reduced = useReducedMotionConfig();

  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:pb-2 md:pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <AnimatePresence initial={false}>
      {communities.map((c) => (
        <motion.div
          key={c.id}
          layout={!reduced}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0 }}
          transition={LIST_TRANSITION}
          className="shrink-0"
        >
        <Link
          href={`/communities/${c.slug}`}
          className="group flex w-[84px] shrink-0 flex-col items-center gap-2 md:w-[156px] md:items-stretch md:gap-0 md:overflow-hidden md:rounded-[18px] md:bg-surface"
        >
          <span className="relative block size-[76px] overflow-hidden rounded-pill bg-raised ring-1 ring-inset ring-hairline transition-opacity group-hover:opacity-90 md:mx-auto md:mt-3.5 md:size-[72px]">
            {c.avatar ? (
              <SafeAvatar src={c.avatar} className="object-cover" sizes="76px" />
            ) : (
              <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-gold">
                {c.name.charAt(0).toUpperCase()}
              </span>
            )}
          </span>
          <span className="w-full truncate text-center font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary/85 md:line-clamp-2 md:whitespace-normal md:px-3 md:pb-3 md:pt-2.5 md:text-[calc(14px*var(--ws-fs))] md:font-semibold md:leading-[1.3] md:text-primary">
            {c.name}
          </span>
        </Link>
        </motion.div>
      ))}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={onCreate}
        {...press}
        className="group flex w-[84px] shrink-0 cursor-pointer flex-col items-center gap-2 md:w-[156px] md:items-stretch md:gap-0 md:overflow-hidden md:rounded-[18px] md:border md:border-dashed md:border-[var(--cx-field-border)] md:bg-primary/5 md:text-muted md:transition-colors md:hover:border-gold md:hover:text-gold"
      >
        <span className="flex size-[76px] items-center justify-center rounded-pill border border-dashed border-[var(--cx-field-border)] bg-primary/5 text-muted transition-colors hover:border-gold hover:text-gold md:h-[86px] md:w-full md:rounded-none md:border-0 md:bg-transparent md:text-inherit md:hover:text-inherit">
          <Plus size={22} />
        </span>
        <span className="w-full truncate text-center font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted md:px-3 md:pb-3 md:pt-2.5 md:text-[calc(14px*var(--ws-fs))] md:font-semibold md:text-inherit">
          {t("community.create")}
        </span>
      </motion.button>
    </div>
  );
}
