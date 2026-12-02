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
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
          className="group flex w-[84px] shrink-0 flex-col items-center gap-2"
        >
          <span className="relative block size-[76px] overflow-hidden rounded-2xl bg-raised ring-1 ring-inset ring-hairline transition-opacity group-hover:opacity-90">
            {c.avatar ? (
              <SafeAvatar src={c.avatar} className="object-cover" sizes="76px" />
            ) : (
              <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-gold">
                {c.name.charAt(0).toUpperCase()}
              </span>
            )}
          </span>
          <span className="w-full truncate text-center font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary/85">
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
        className="flex w-[84px] shrink-0 cursor-pointer flex-col items-center gap-2"
      >
        <span className="flex size-[76px] items-center justify-center rounded-2xl border border-dashed border-[var(--cx-field-border)] bg-primary/5 text-muted transition-colors hover:border-gold hover:text-gold">
          <Plus size={22} />
        </span>
        <span className="w-full truncate text-center font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted">
          {t("community.create")}
        </span>
      </motion.button>
    </div>
  );
}
