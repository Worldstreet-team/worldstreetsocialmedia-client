"use client";

import { type ReactNode, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { press, staggerParent, staggerPop, swap } from "@/lib/motion-presets";
import { useSetAtom } from "jotai";
import VerifiedIcon from "@/assets/icons/VerifiedIcon";
import { premiumOpenAtom } from "@/store/ui.atom";
import { formatCompact } from "@/lib/utils";
import Link from "next/link";
import { Calendar, Link as LinkIcon, MapPin } from "@/components/ui/icons";
import { renderRichText } from "@/components/ui/RichText";
import {
  UserBadges,
  type ProfileBadge,
} from "@/components/ui/UserBadges";
import { AdSlot } from "@/components/profile/AdSlot";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { Plus } from "@phosphor-icons/react";

export interface CommunityChip {
  id: string;
  name: string;
  slug: string;
  avatar?: string;
}

const BIO_TRUNCATE_LENGTH = 160;

/** A count that rolls when it moves (a follow lands) instead of blinking.
 *  No overflow clip: that would move the baseline the label aligns to. */
function RollingCount({ value }: { value: number }) {
  return (
    <span className="relative inline-flex font-sans text-[calc(14px*var(--ws-fs))] font-semibold leading-5 tabular-nums text-primary md:text-[calc(14.5px*var(--ws-fs))] md:font-bold md:transition-colors md:duration-300 md:group-hover:text-gold">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={value} {...swap} className="inline-block">
          {formatCompact(value)}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Identity, bio, metadata, and the two things that were fetched but never
 * shown: the topics this person follows and the communities they are in.
 * Both are what the ranking algorithm personalizes on, so a profile that
 * hides them hides the most useful thing on the page.
 */
export function ProfileAbout({
  fullName,
  username,
  isVerified,
  verification,
  badges,
  bio,
  location,
  website,
  createdAt,
  interests,
  communities,
  followsYou,
  followingCount,
  followersCount,
  onOpenFollows,
  onEditTopics,
  isMe,
  profileId,
  actions,
}: {
  fullName: string;
  username: string;
  isVerified?: boolean;
  /** Tier provenance — without it every tick renders gold. */
  verification?: { tier?: "bronze" | "silver" | "gold" } | null;
  badges?: ProfileBadge[];
  bio?: string;
  location?: string;
  website?: string;
  createdAt?: string;
  interests?: string[];
  communities: CommunityChip[];
  followsYou?: boolean;
  followingCount: number;
  followersCount: number;
  onOpenFollows: (tab: "followers" | "following") => void;
  onEditTopics: () => void;
  isMe: boolean;
  /** Mongo id of the profile being viewed — the ad slot is keyed on it. */
  profileId?: string;
  /** The action row (ProfileActions), placed under the identity block. */
  actions?: ReactNode;
}) {
  const t = useT();
  const [isBioExpanded, setIsBioExpanded] = useState(false);
  const bioTruncated = (bio?.length ?? 0) > BIO_TRUNCATE_LENGTH;

  const joined = new Date(createdAt || Date.now()).toLocaleDateString(t.locale, {
    month: "long",
    year: "numeric",
  });

  const setPremiumOpen = useSetAtom(premiumOpenAtom);

  return (
    // Left-aligned and compact (owner 2026-12-03, prototype port): name and
    // badges, handle, bio, ONE meta line, the counts on one row. It used to
    // be a centred stack with a 28px name and number-over-label counts.
    // The prototype's .pf (round 3): 0 16px 12px; name 10px under the
    // avatar band, the bio 10px either side, the counts on one row.
    // md and up; phones keep the Figma spacing (mobile first, owner
    // 2026-12-04).
    <div className="mt-2 flex flex-col items-start gap-3 px-4 text-left md:mt-0 md:gap-2.5 md:pb-3 md:pt-2.5">
      <div className="flex min-w-0 max-w-full flex-col items-start">
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <h2 className="flex min-w-0 items-center gap-1.5 font-display text-[calc(20px*var(--ws-fs))] font-bold leading-7 md:font-sans md:text-[calc(22px*var(--ws-fs))] tracking-[-0.01em] text-primary">
            <span className="truncate">{fullName}</span>
            {/* This was declared as a prop and never rendered, so the one
                place a person's marks matter most showed none of them. */}
            <UserBadges
              isVerified={isVerified}
              verification={verification}
              badges={badges}
              size={18}
            />
          </h2>
          {followsYou && (
            <span className="shrink-0 rounded-sm bg-primary/10 px-1.5 py-px font-sans text-[calc(11px*var(--ws-fs))] font-medium text-muted">
              {t("profile.followsYou")}
            </span>
          )}
          {/* X's grammar: an unverified OWN profile wears the invitation
              right where the tick would sit. Opens the Premium sheet. */}
          {isMe && !isVerified && (
            <motion.button
              {...press}
              type="button"
              onClick={() => setPremiumOpen(true)}
              className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
            >
              <VerifiedIcon size={{ width: "15", height: "15" }} />
              Get verified
            </motion.button>
          )}
        </div>
        <div className="max-w-full truncate font-sans text-[calc(14px*var(--ws-fs))] text-muted md:text-[calc(15px*var(--ws-fs))]">@{username}</div>
      </div>

      {/* break-words: one long unbroken token (a URL, a wallet address) used to
          push the whole column past the viewport. */}
      <div className="max-w-[60ch] break-words font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-primary/85 md:leading-[1.45] md:text-primary">
        {bio ? (
          <>
            {renderRichText(
              isBioExpanded || !bioTruncated
                ? bio
                : `${bio.slice(0, BIO_TRUNCATE_LENGTH)}...`,
            )}
            {bioTruncated && (
              <button
                type="button"
                onClick={() => setIsBioExpanded((prev) => !prev)}
                className="mt-1 block cursor-pointer font-medium text-gold hover:underline"
              >
                {isBioExpanded ? t("profile.bioSeeLess") : t("profile.bioSeeMore")}
              </button>
            )}
          </>
        ) : (
          <span className="text-subtle">{t("profile.noBio")}</span>
        )}
      </div>

      {/* One line: location and website truncate before the line wraps, and
          joined never shrinks (it is always there). */}
      <div className="flex w-full min-w-0 items-center gap-x-4 overflow-hidden whitespace-nowrap font-sans text-[calc(13.5px*var(--ws-fs))] text-muted">
        {location && (
          <span className="flex min-w-0 items-center gap-1">
            <MapPin className="h-4 w-4 shrink-0" />
            <span className="truncate">{location}</span>
          </span>
        )}
        {website && (
          <span className="flex min-w-0 items-center gap-1">
            <LinkIcon className="h-4 w-4 shrink-0" />
            <a
              href={website.startsWith("http") ? website : `https://${website}`}
              target="_blank"
              rel="noopener noreferrer"
              title={website}
              className="truncate text-gold hover:underline"
            >
              {website.replace(/^https?:\/\//, "")}
            </a>
          </span>
        )}
        <span className="flex shrink-0 items-center gap-1">
          <Calendar className="h-4 w-4" />
          {t("profile.joined")} {joined}
        </span>
      </div>

      {/* Allies first. It is the count people look for, and the follows modal
          opens its tabs in this same order — a profile that reads
          Allies-then-Aligned while the modal reads the reverse makes the
          reader re-find their place every time. One row, number then label
          (prototype port, owner 2026-12-03); each pair is still a button. */}
      {/* The prototype's .stats / .stat (round 3): 14.5px muted with the
          number in ink, 22px apart; a hover lays a wash behind the pair and
          turns the number brand. The wash is padded out by a negative
          margin so the words still sit on the column's edge. */}
      <div className="flex items-center gap-5 font-sans md:gap-[22px]">
        <button
          type="button"
          onClick={() => onOpenFollows("followers")}
          className="group flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border-none bg-transparent p-0 md:-mx-[9px] md:gap-[5px] md:rounded-[10px] md:px-[9px] md:py-[5px] md:transition-colors md:duration-300 md:hover:bg-primary/5"
        >
          <RollingCount value={followersCount} />
          <span className="text-[calc(14px*var(--ws-fs))] text-muted transition-colors group-hover:text-primary md:text-[calc(14.5px*var(--ws-fs))] md:group-hover:text-muted">
            {t("profile.followers")}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onOpenFollows("following")}
          className="group flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border-none bg-transparent p-0 md:-mx-[9px] md:gap-[5px] md:rounded-[10px] md:px-[9px] md:py-[5px] md:transition-colors md:duration-300 md:hover:bg-primary/5"
        >
          <RollingCount value={followingCount} />
          <span className="text-[calc(14px*var(--ws-fs))] text-muted transition-colors group-hover:text-primary md:text-[calc(14.5px*var(--ws-fs))] md:group-hover:text-muted">
            {t("profile.following")}
          </span>
        </button>
      </div>

      {actions && <div className="w-full">{actions}</div>}

      {/* Ad slot and communities keep the full column's left edge. */}
      <div className="flex w-full flex-col gap-3 text-left">
      {/* The ad slot lives where Topics does: a live campaign takes the
          space over, the Gold owner sees the sell affordance, and everyone
          else sees exactly what they always saw. */}
      {profileId && (
        <AdSlot profileId={profileId} username={username} isMe={isMe} />
      )}

      {/* Topics no longer render here (owner ruling 2026-08-29): the ad
          slot owns this position. Interests still feed the algorithm and stay
          editable in Edit profile → Topics — only the public chip list went. */}
      {communities.length > 0 && (
        <div className="mt-2">
          <h3 className="mb-2 font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">
            {t("profile.communities")}
          </h3>
          {/* One row that never wraps (owner 2026-12-04: "it should be
              scrollable, just like the feed"): the chips scroll sideways
              under a right-edge fade, and on your own profile a round + to
              find more communities sits fixed at the row's end, the feed
              tabs' bar exactly (FeedTabs). Mounts once, when the separate
              communities fetch lands. */}
          <div className="flex w-full items-center">
            <motion.div
              variants={staggerParent}
              initial="hidden"
              animate="show"
              className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {communities.map((c) => (
                <motion.div key={c.id} variants={staggerPop} className="flex shrink-0">
                  <Link
                    href={`/communities/${c.slug}`}
                    className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill bg-primary/5 pl-2 pr-3.5 md:h-9 md:pl-1.5 font-sans text-[calc(14px*var(--ws-fs))] md:text-[calc(15px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/10 hover:text-primary"
                  >
                    {/* Round, like the feed tabs' community faces (owner 2026-12-04). */}
                    <span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-raised">
                      {c.avatar ? (
                        <SafeAvatar src={c.avatar} className="object-cover" sizes="24px" />
                      ) : (
                        <span className="font-sans text-[calc(10px*var(--ws-fs))] font-bold uppercase text-subtle">
                          {c.name.charAt(0)}
                        </span>
                      )}
                    </span>
                    {c.name}
                  </Link>
                </motion.div>
              ))}
            </motion.div>
            {/* "Find more to join" only means something on your own profile. */}
            {isMe && (
              <div className="flex shrink-0 items-center pl-1">
                <Link
                  href="/communities?tab=explore"
                  aria-label={t("nav.communities")}
                  className="flex size-10 items-center justify-center rounded-pill bg-primary/5 text-muted md:size-9 ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <Plus size={18} />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
