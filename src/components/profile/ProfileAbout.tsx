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
    <span className="relative inline-flex font-sans text-[calc(22px*var(--ws-fs))] font-semibold leading-7 tabular-nums text-primary">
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
    <div className="mt-4 flex flex-col items-center gap-4 px-4 text-center">
      <div className="flex min-w-0 max-w-full flex-col items-center">
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
          <h2 className="flex min-w-0 items-center gap-1.5 font-display text-[calc(28px*var(--ws-fs))] font-semibold leading-9 tracking-[-0.01em] text-primary">
            <span className="truncate">{fullName}</span>
            {/* This was declared as a prop and never rendered, so the one
                place a person's marks matter most showed none of them. */}
            <UserBadges
              isVerified={isVerified}
              verification={verification}
              badges={badges}
              size={20}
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
        <div className="max-w-full truncate font-sans text-[calc(15px*var(--ws-fs))] text-muted">@{username}</div>
      </div>

      {/* Allies first. It is the count people look for, and the follows modal
          opens its tabs in this same order — a profile that reads
          Allies-then-Aligned while the modal reads the reverse makes the
          reader re-find their place every time. Figma: number over label. */}
      <div className="flex items-start justify-center gap-10 font-sans">
        <button
          type="button"
          onClick={() => onOpenFollows("followers")}
          className="group flex cursor-pointer flex-col items-center gap-0.5 rounded-md border-none bg-transparent p-0"
        >
          <RollingCount value={followersCount} />
          <span className="text-[calc(14px*var(--ws-fs))] text-muted transition-colors group-hover:text-primary">
            {t("profile.followers")}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onOpenFollows("following")}
          className="group flex cursor-pointer flex-col items-center gap-0.5 rounded-md border-none bg-transparent p-0"
        >
          <RollingCount value={followingCount} />
          <span className="text-[calc(14px*var(--ws-fs))] text-muted transition-colors group-hover:text-primary">
            {t("profile.following")}
          </span>
        </button>
      </div>

      {/* break-words: one long unbroken token (a URL, a wallet address) used to
          push the whole column past the viewport. */}
      <div className="max-w-[52ch] break-words font-sans text-[calc(16px*var(--ws-fs))] leading-relaxed text-primary/85">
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
                className="mx-auto mt-1 block cursor-pointer font-medium text-gold hover:underline"
              >
                {isBioExpanded ? t("profile.bioSeeLess") : t("profile.bioSeeMore")}
              </button>
            )}
          </>
        ) : (
          <span className="text-subtle">{t("profile.noBio")}</span>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 font-sans text-[calc(14px*var(--ws-fs))] text-muted">
        {location && (
          <span className="flex items-center gap-1">
            <MapPin className="h-4 w-4" />
            {location}
          </span>
        )}
        {website && (
          <span className="flex items-center gap-1">
            <LinkIcon className="h-4 w-4" />
            <a
              href={website.startsWith("http") ? website : `https://${website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-gold hover:underline"
            >
              {website.replace(/^https?:\/\//, "")}
            </a>
          </span>
        )}
        <span className="flex items-center gap-1">
          <Calendar className="h-4 w-4" />
          {t("profile.joined")} {joined}
        </span>
      </div>

      {actions && <div className="w-full">{actions}</div>}

      {/* Ad slot and communities keep the full column's left edge: they are
          cards and chips, not part of the centred identity. */}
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
          {/* Mounts once, when the separate communities fetch lands. */}
          <motion.div
            variants={staggerParent}
            initial="hidden"
            animate="show"
            className="flex flex-wrap gap-2"
          >
            {communities.slice(0, 6).map((c) => (
              <motion.div key={c.id} variants={staggerPop}>
              <Link
                href={`/communities/${c.slug}`}
                className="flex h-10 items-center gap-2 rounded-pill bg-primary/5 pl-1.5 pr-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
              >
                <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-md bg-raised">
                  {c.avatar ? (
                    <SafeAvatar src={c.avatar} className="object-cover" sizes="28px" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-display text-[calc(11px*var(--ws-fs))] font-semibold text-gold">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                {c.name}
              </Link>
              </motion.div>
            ))}
          </motion.div>
        </div>
      )}
      </div>
    </div>
  );
}
