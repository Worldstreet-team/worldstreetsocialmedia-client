"use client";

import Link from "next/link";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { formatCompact as fmt } from "@/lib/utils";
import { resolveCategoryLabel } from "@/lib/categories";
import { useT } from "@/i18n/client";
import { press, swap } from "@/lib/motion-presets";
import { useIsPhone } from "@/hooks/useIsPhone";

export interface DiscoverCommunity {
  id: string;
  name: string;
  slug: string;
  description?: string;
  category: string;
  avatar?: string;
  membersCount: number;
  joined: boolean;
  memberSample?: { username: string; avatar?: string }[];
}

/**
 * Phones keep the Figma discovery row (mobile first, owner 2026-12-04):
 * 56px art, name, members · topic, the faces, and Join at the right edge.
 * The round-3 card below is md and up.
 */
function DiscoverRowPhone({
  row,
  onToggle,
}: {
  row: DiscoverCommunity;
  onToggle: (row: DiscoverCommunity) => void;
}) {
  const t = useT();
  const faces = row.memberSample ?? [];

  return (
    <div className="mx-2 flex items-center gap-3.5 rounded-2xl px-2 py-2.5 transition-colors hover:bg-primary/5">
      <Link
        href={`/communities/${row.slug}`}
        className="relative h-14 w-14 shrink-0 overflow-hidden rounded-pill bg-raised ring-1 ring-inset ring-hairline"
      >
        {row.avatar ? (
          <SafeAvatar src={row.avatar} className="object-cover" sizes="56px" />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-gold">
            {row.name.charAt(0).toUpperCase()}
          </span>
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          href={`/communities/${row.slug}`}
          className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary hover:underline"
        >
          {row.name}
        </Link>
        <span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
          {/* Rolls with the optimistic join or leave; still on first paint. */}
          <span className="relative inline-flex overflow-hidden align-bottom font-semibold tabular-nums text-primary">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={row.membersCount} {...swap} className="inline-block">
                {fmt(row.membersCount)}
              </motion.span>
            </AnimatePresence>
          </span>{" "}
          {t("community.members")}
          {/* One line, as designed: members · topic. */}
          {row.category && <> · {resolveCategoryLabel(row.category) || row.category}</>}
        </span>

        {faces.length > 0 && (
          <span className="mt-1 flex items-center">
            {faces.slice(0, 4).map((m, i) => (
              <span
                key={m.username}
                className="relative -ml-1.5 h-6 w-6 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-page first:ml-0"
                // Intra-row stacking, far below the z-sticky floor.
                style={{ zIndex: 4 - i }}
              >
                <SafeAvatar src={m.avatar} />
              </span>
            ))}
          </span>
        )}
      </div>

      <motion.button
        type="button"
        onClick={() => onToggle(row)}
        {...press}
        className={clsx(
          "h-9 shrink-0 cursor-pointer self-center rounded-pill px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-colors active:translate-y-px",
          row.joined
            ? "bg-primary/5 text-muted ring-1 ring-inset ring-hairline hover:bg-danger/10 hover:text-danger"
            : "bg-primary text-page hover:bg-primary/85",
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={row.joined ? "joined" : "join"}
            {...swap}
            className="block"
          >
            {row.joined ? t("community.joined") : t("community.join")}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </div>
  );
}

/**
 * A discovery card: art, name, member count, topic, and a stack of real
 * faces. The faces are the point. A bare "24 members" says nothing about
 * whether a community is worth joining.
 *
 * The prototype's `.ccard` (owner 2026-12-03, round 3): 16px from the
 * column edges and 10px apart, radius 22 with a 1px hairline, a 96px cover
 * (the community's own art, as the prototype does), a 54px icon riding
 * 24px up over it, a 16px name over a 13px meta line, the description at
 * 14.5px and the faces at the foot. Hover lightens the edge only; the
 * prototype's lift and cover zoom stay out (no hover zoom on cards).
 */
export function DiscoverRow({
  row,
  onToggle,
}: {
  row: DiscoverCommunity;
  onToggle: (row: DiscoverCommunity) => void;
}) {
  const t = useT();
  const isPhone = useIsPhone();
  const faces = row.memberSample ?? [];
  if (isPhone) return <DiscoverRowPhone row={row} onToggle={onToggle} />;
  const initial = (
    <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-gold">
      {row.name.charAt(0).toUpperCase()}
    </span>
  );

  return (
    <article className="mx-4 my-2.5 overflow-hidden rounded-[22px] border border-hairline bg-sunken transition-colors hover:border-primary/20">
      <Link
        href={`/communities/${row.slug}`}
        tabIndex={-1}
        aria-hidden
        className="relative block h-24 overflow-hidden bg-raised"
      >
        {row.avatar ? (
          <SafeAvatar src={row.avatar} className="object-cover" sizes="660px" />
        ) : null}
      </Link>

      <div className="px-4 pb-4">
        <div className="-mt-6 flex items-end gap-3">
          <Link
            href={`/communities/${row.slug}`}
            tabIndex={-1}
            aria-hidden
            className="relative h-[54px] w-[54px] shrink-0 overflow-hidden rounded-pill border-[3px] border-sunken bg-surface"
          >
            {row.avatar ? (
              <SafeAvatar src={row.avatar} className="object-cover" sizes="54px" />
            ) : (
              initial
            )}
          </Link>

          <div className="flex min-w-0 flex-1 flex-col pt-7">
            <Link
              href={`/communities/${row.slug}`}
              className="truncate font-sans text-[calc(16px*var(--ws-fs))] font-bold text-primary hover:underline"
            >
              {row.name}
            </Link>
            <span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
              {/* One line, as designed: topic · members. */}
              {row.category && <>{resolveCategoryLabel(row.category) || row.category} · </>}
              {/* Rolls with the optimistic join or leave; still on first paint. */}
              <span className="relative inline-flex overflow-hidden align-bottom font-semibold tabular-nums text-primary">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={row.membersCount} {...swap} className="inline-block">
                    {fmt(row.membersCount)}
                  </motion.span>
                </AnimatePresence>
              </span>{" "}
              {t("community.members")}
            </span>
          </div>

          <motion.button
            type="button"
            onClick={() => onToggle(row)}
            {...press}
            className={clsx(
              "h-10 shrink-0 cursor-pointer self-end rounded-pill px-4 md:h-[34px] font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-colors active:translate-y-px",
              row.joined
                ? "bg-primary/5 text-muted ring-1 ring-inset ring-hairline hover:bg-danger/10 hover:text-danger"
                : "bg-primary text-page hover:bg-primary/85",
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={row.joined ? "joined" : "join"}
                {...swap}
                className="block"
              >
                {row.joined ? t("community.joined") : t("community.join")}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>

        {row.description && (
          <p className="my-2.5 line-clamp-2 font-sans text-[calc(14.5px*var(--ws-fs))] text-primary/80">
            {row.description}
          </p>
        )}

        {faces.length > 0 && (
          <span className={clsx("flex items-center", !row.description && "mt-2.5")}>
            {faces.slice(0, 4).map((m, i) => (
              <span
                key={m.username}
                className="relative -ml-2 h-[22px] w-[22px] shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-sunken first:ml-0"
                // Intra-row stacking, far below the z-sticky floor.
                style={{ zIndex: 4 - i }}
              >
                <SafeAvatar src={m.avatar} />
              </span>
            ))}
          </span>
        )}
      </div>
    </article>
  );
}
