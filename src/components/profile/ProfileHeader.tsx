"use client";

import type { ProfileBadge } from "@/components/ui/UserBadges";
import { formatCompact } from "@/lib/utils";

import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";
import { useAtomValue, useSetAtom } from "jotai";
import { Megaphone } from "@phosphor-icons/react";
import {
  profileAdHeaderAtom,
  profileRatesRequestAtom,
} from "@/store/ui.atom";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { menuStagger, pop, press, staggerItem, swap } from "@/lib/motion-presets";
import {
  ArrowLeft,
  Ban,
  Flag,
  Link2,
  Mail,
  MoreHorizontal,
  Settings,
  Share2,
  Volume2,
  VolumeX,
} from "@/components/ui/icons";
import { toast } from "sonner";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useT } from "@/i18n/client";

/**
 * Banner, avatar and the action row.
 *
 * The avatar carries a state ring: danger when they are broadcasting, brand
 * when they have an unseen story, a flat raised ring when the story is seen,
 * nothing otherwise. It is the same language the stories rail uses, so the
 * ring means one thing across the app.
 */
export type ProfileHeaderProps = {
  fullName: string;
  username: string;
  isVerified?: boolean;
  badges?: ProfileBadge[];
  postsCount: number;
  banner?: string;
  avatar?: string;
  isLive?: boolean;
  storyState?: "unseen" | "seen" | "none";
  isMe: boolean;
  isFollowing: boolean;
  followLoading: boolean;
  blockedByYou?: boolean;
  blockedByThem?: boolean;
  mutedByYou?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onFollowToggle: () => void;
  onMessage: () => void;
  canMessage?: boolean;
  onBlock: () => void;
  onUnblock: () => void;
  onMute: () => void;
  onUnmute: () => void;
  onReport: () => void;
  onShare: () => void;
  onAvatarClick?: () => void;
  /** Leave the action row out here; the caller places `ProfileActions`
   *  itself (e.g. through ProfileAbout's `actions` slot). Since the
   *  prototype port (owner 2026-12-03) the profile renders it HERE, on the
   *  avatar's band, so this is off there; the prop stays for other hosts. */
  hideActions?: boolean;
};

export function ProfileHeader(props: ProfileHeaderProps) {
  const {
    fullName,
    postsCount,
    banner,
    avatar,
    isLive,
    storyState,
    onBack,
    onAvatarClick,
    hideActions,
  } = props;
  const t = useT();
  const ring = isLive
    ? "ring-2 ring-danger"
    : storyState === "unseen"
      ? "ring-2 ring-brand"
      : storyState === "seen"
        ? "ring-2 ring-raised"
        : "";

  return (
    <>
      {/* X's profile bar (owner 2026-12-06, checked on x.com): a bare ←,
          then the name 17px 700 over "N posts" 13px muted, left-aligned
          beside the arrow, in a 53px solid bar with a hairline under it.
          md and up only: a phone shows the same thing in the global phone
          bar (`MobileHeader` in Profile.tsx), never a second row under it. */}
      <header className="sticky top-0 z-sticky hidden h-[53px] items-center gap-3 border-b border-hairline bg-page px-4 md:flex">
        <button
          type="button"
          aria-label={t("common.back")}
          onClick={onBack}
          className="-ml-1.5 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/5 active:bg-primary/10"
        >
          <ArrowLeft className="size-5" strokeWidth={2.4} />
        </button>
        <div className="flex min-w-0 flex-col">
          {/* No badges here. This bar is ALWAYS on screen, and ProfileAbout
              renders the same marks a couple of hundred pixels below it — so
              the tick appeared twice at once on every profile. The bar is
              navigation (back, whose profile, how many posts); the marks
              belong with the identity block that carries the handle, bio and
              counts. */}
          <h1 className="min-w-0 truncate font-display text-[calc(17px*var(--ws-fs))] font-bold leading-tight text-primary">
            {fullName}
          </h1>
          <span className="font-sans text-[calc(13px*var(--ws-fs))] leading-tight tabular-nums text-muted">
            {formatCompact(postsCount)} {t("profile.posts")}
          </span>
        </div>
      </header>

      {/* Compact and left-aligned (owner 2026-12-03, prototype port): a
          shorter cover, the avatar hanging off its bottom-LEFT corner, and
          the action row on the right of that same band, so the identity
          block below starts straight away instead of under a centred
          avatar and a full-width action row. */}
      <div className="relative">
        {/* The prototype's .cover: a fixed 170px (round 3), not 3:1. */}
        <div className="relative aspect-[3/1] max-h-[170px] w-full overflow-hidden bg-sunken md:aspect-auto md:h-[170px] md:max-h-none">
          {/* No banner is the sunken ground alone: the astronaut helmet that
              used to sit here was retired 2026-09-22. */}
          {banner && (
            <Image src={banner} alt="" fill sizes="620px" className="object-cover" />
          )}
          {/* md and up, no fade into the page: the prototype's cover ends
              clean and the avatar's page ring does the separating (round
              3). A phone keeps the Figma hero's fade. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-page md:hidden"
          />
        </div>

        {/* 96px with a 4px page ring, half of it over the cover
            (prototype .av.xl, margin-top -48px). */}
        <div className="absolute -bottom-[40px] left-4 rounded-pill border-4 border-page bg-page sm:-bottom-[48px]">
          <button
            type="button"
            onClick={onAvatarClick}
            disabled={!onAvatarClick}
            className={clsx(
              "relative block h-[80px] w-[80px] overflow-hidden rounded-pill bg-raised sm:h-[96px] sm:w-[96px] md:h-[88px] md:w-[88px]",
              ring,
              onAvatarClick && "cursor-pointer",
            )}
          >
            <SafeAvatar src={avatar} />
          </button>
          {/* The outer span keeps the centring; framer owns the inner
              one's transform, and the two must not share an element. */}
          <AnimatePresence initial={false}>
            {isLive && (
              <span
                key="live"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2"
              >
                <motion.span
                  {...pop}
                  className="flex h-5 items-center gap-1 rounded-pill bg-danger px-2 font-sans text-[calc(9px*var(--ws-fs))] font-semibold tracking-wide text-white"
                >
                  <span className="h-1 w-1 animate-pulse rounded-pill bg-white" />
                  {t("live.badge")}
                </motion.span>
              </span>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* The band beside the hanging avatar: the actions sit at its right,
          clear of the avatar (left padding = avatar + gutter). Without
          actions it only reserves the overlap. */}
      {/* 48px: the avatar's hanging half. The actions sit on its floor,
          like the prototype's .pf .top (align-items: flex-end). */}
      <div className="flex min-h-[44px] items-start justify-end pl-[108px] pr-4 pt-3 sm:min-h-[52px] sm:pl-[124px] md:min-h-12 md:items-end md:pt-0">
        {!hideActions && <ProfileActions {...props} />}
      </div>
    </>
  );
}

/**
 * The action row: the one primary (Follow / Edit profile) as a pill, then
 * round 40px icon buttons (message, ad space, overflow). Figma 08 ·
 * Profile → Profile Actions. Compact and right-aligned since the
 * prototype port (owner 2026-12-03): it sits on the avatar's band, so it
 * no longer stretches to 48px and the full column width.
 */
export function ProfileActions({
  username,
  isMe,
  isFollowing,
  followLoading,
  blockedByYou,
  blockedByThem,
  mutedByYou,
  onEdit,
  onFollowToggle,
  onMessage,
  canMessage,
  onBlock,
  onUnblock,
  onMute,
  onUnmute,
  onReport,
  onShare,
}: ProfileHeaderProps) {
  const t = useT();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // The overflow menu had no dismissal at all — once open it stayed open
  // through scrolling and navigation until you clicked the trigger again.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  // Hover label lives in state. Writing into the button's textContent, which
  // is what this used to do, edits a node React owns and desynchronises on the
  // next render.
  const [hoveringFollow, setHoveringFollow] = useState(false);

  // The prototype's .btn-ghost (round 3): 36px, 0 16px, 600, an inset
  // hairline. The round icon buttons match its 36px; a ::before reaches
  // 2px past each edge so the hit target stays at the 40px floor.
  const iconButton =
    "relative h-10 w-10 shrink-0 rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline flex items-center justify-center transition-colors hover:bg-primary/10 cursor-pointer text-primary md:h-9 md:w-9 md:bg-transparent md:hover:bg-surface md:before:absolute md:before:-inset-0.5 md:before:content-['']";
  const pill =
    "relative flex h-10 min-w-0 shrink items-center justify-center whitespace-nowrap rounded-pill px-4 sm:px-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-[background-color,box-shadow,color] active:translate-y-px md:h-9 md:px-4 md:text-[calc(15px*var(--ws-fs))] md:before:absolute md:before:-inset-x-0 md:before:-inset-y-0.5 md:before:content-['']";
  const menuItem =
    "flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5";
  const menuIcon = "h-[17px] w-[17px] shrink-0 text-muted";

  const canShare = !blockedByYou && !blockedByThem;
  const copyLink = async () => {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/profile/${username}`,
      );
      toast.success(t("share.linkCopied"));
    } catch {
      toast.error(t("share.failed"));
    }
  };

  // The ad-space affordance while a campaign occupies the slot: AdSlot
  // publishes here, and the header wears it as a glimmer icon among the
  // action buttons — same backdrop-and-gloss treatment as the book card it
  // replaces, shrunk to icon size.
  const adHeader = useAtomValue(profileAdHeaderAtom);
  const requestRates = useSetAtom(profileRatesRequestAtom);
  const showAdIcon =
    adHeader?.username === username && !blockedByYou && !blockedByThem;
  const adIconChrome = (
    <>
      <span
        aria-hidden
        className="absolute inset-0 scale-125 bg-[url('/images/onboarding/backdrop-dark.webp')] bg-cover bg-center blur-[3px] [[data-ws-theme='platform-light']_&]:bg-[url('/images/onboarding/backdrop-light.webp')]"
      />
      <span aria-hidden className="absolute inset-0 bg-page/60" />
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1/2 -translate-x-full bg-gradient-to-r from-transparent via-gold/25 to-transparent transition-transform duration-[320ms] group-hover/adicon:translate-x-[300%]"
      />
      <Megaphone size={17} weight="fill" className="relative text-gold" />
      {/* The hairline rides ON TOP: an inset ring on the button itself is
          painted under these absolutely placed layers, so the chip read as
          a borderless blob beside its ringed neighbours. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-pill ring-1 ring-inset ring-hairline" />
    </>
  );
  // Bordered like its neighbours: the message and overflow chips and the
  // Edit profile pill all carry border-hairline, so an unbordered chip in
  // the same row read as a floating blob rather than a control.
  const adIconClass =
    "group/adicon relative flex h-10 w-10 md:h-9 md:w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-pill ring-1 ring-inset ring-hairline";

  return (
    <>
      <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
        {isMe ? (
          <button
            type="button"
            onClick={onEdit}
            className={clsx(
              pill,
              "cursor-pointer bg-primary/5 text-primary ring-1 ring-inset ring-hairline hover:bg-primary/10 md:bg-transparent md:hover:bg-surface",
            )}
          >
            {t("profile.edit")}
          </button>
        ) : blockedByYou ? (
          <button
            type="button"
            onClick={onUnblock}
            className={clsx(pill, "cursor-pointer bg-danger text-white hover:opacity-90")}
          >
            {t("safety.unblock")}
          </button>
        ) : blockedByThem ? (
          <button
            type="button"
            disabled
            className={clsx(
              pill,
              "cursor-not-allowed bg-primary/5 text-muted ring-1 ring-inset ring-hairline",
            )}
          >
            Blocked
          </button>
        ) : (
          <motion.button
            {...press}
            type="button"
            onClick={onFollowToggle}
            disabled={followLoading}
            onMouseEnter={() => setHoveringFollow(true)}
            onMouseLeave={() => setHoveringFollow(false)}
            onFocus={() => setHoveringFollow(true)}
            onBlur={() => setHoveringFollow(false)}
            className={clsx(
              pill,
              "cursor-pointer",
              isFollowing
                ? "bg-primary/5 text-primary ring-1 ring-inset ring-hairline hover:bg-danger/10 hover:text-danger hover:ring-danger/30"
                : "bg-brand text-brand-on hover:bg-brand-active hover:glow-cta",
              followLoading && "opacity-70",
            )}
          >
            {/* "Following", not "Joined": you follow a person, you join a
                community — this was borrowing the community string. And its
                own key, not the stats-row one: that noun reads as
                "Abonnements"/"Subscriptions" in French, which is a list
                heading, not a button state. */}
            {/* Keyed on the follow state only: your own action rolls the
                label, the hover preview of "Unfollow" just cuts. */}
            <span className="relative inline-flex justify-center">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={isFollowing ? "following" : "follow"}
                  {...swap}
                  className="inline-block"
                >
                  {isFollowing
                    ? hoveringFollow
                      ? t("profile.unfollow")
                      : t("profile.followingState")
                    : t("profile.follow")}
                </motion.span>
              </AnimatePresence>
            </span>
          </motion.button>
        )}
        {/* The chip arrives late, when AdSlot publishes the atom, so it
            lands rather than blinking into the row. */}
        <AnimatePresence initial={false}>
        {showAdIcon && (
          <motion.div key="ad-icon" {...pop} className="shrink-0">
          {isMe ? (
            <button
              type="button"
              aria-label="Your ad space — rates"
              title="Your ad space"
              onClick={() => requestRates(true)}
              className={adIconClass}
            >
              {adIconChrome}
            </button>
          ) : (
            <Link
              href={`/bm?book=${encodeURIComponent(username)}`}
              aria-label="Book this profile's ad space"
              title={
                adHeader?.fromUsdMinor
                  ? `Book ad space · from $${(adHeader.fromUsdMinor / 100).toFixed(0)}/day`
                  : "Book ad space"
              }
              className={adIconClass}
            >
              {adIconChrome}
            </Link>
          )}
          </motion.div>
        )}
        </AnimatePresence>
        {!isMe && !blockedByThem && !blockedByYou && canMessage && (
          <button
            type="button"
            aria-label={t("profile.message")}
            onClick={onMessage}
            className={iconButton}
          >
            <Mail className="h-[18px] w-[18px]" />
          </button>
        )}

        {/* One overflow menu on every profile, yours included (owner
            2026-09-16): sharing lives here, not as a lone icon, alongside
            whatever else fits this profile. Sharing is hidden across a
            block in either direction. */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label={t("profile.more")}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={clsx(iconButton, menuOpen && "bg-primary/10 text-primary")}
          >
            <MoreHorizontal className="h-[18px] w-[18px]" />
          </button>
          {/* Unfolds from the trigger's corner and cascades its rows.
              animate-rise did nothing here: the intro kill-switch turns it
              off for the session, and it never had an exit. */}
          <AnimatePresence>
          {menuOpen && (
            <motion.div
              key="profile-menu"
              {...menuStagger("top-right")}
              role="menu"
              aria-label={t("profile.more")}
              className="absolute right-0 top-full z-dropdown mt-2 flex w-[240px] flex-col overflow-hidden rounded-xl bg-surface p-1.5 shadow-pop ring-1 ring-inset ring-hairline"
            >
              {canShare && (
                <>
                  <motion.button
                    variants={staggerItem}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onShare();
                    }}
                    className={menuItem}
                  >
                    <Share2 className={menuIcon} />
                    {t("profile.share")}
                  </motion.button>
                  <motion.button
                    variants={staggerItem}
                    type="button"
                    role="menuitem"
                    onClick={copyLink}
                    className={menuItem}
                  >
                    <Link2 className={menuIcon} />
                    {t("share.copyLink")}
                  </motion.button>
                </>
              )}
              {isMe ? (
                <motion.div variants={staggerItem}>
                  <Link
                    href="/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className={menuItem}
                  >
                    <Settings className={menuIcon} />
                    {t("nav.settings")}
                  </Link>
                </motion.div>
              ) : (
                <>
                  {canShare && (
                    <span aria-hidden className="mx-2 my-1 h-px bg-hairline" />
                  )}
                  <motion.button
                    variants={staggerItem}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onReport();
                    }}
                    className={menuItem}
                  >
                    <Flag className={menuIcon} />
                    {t("safety.report")} @{username}
                  </motion.button>
                  {/* Mute before Block: the quiet option first, the
                      severe one last and in red. Nothing to mute once
                      either side has blocked. */}
                  {!blockedByThem && !blockedByYou && (
                    <motion.button
                      variants={staggerItem}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        mutedByYou ? onUnmute() : onMute();
                      }}
                      className={menuItem}
                    >
                      {mutedByYou ? (
                        <Volume2 className={menuIcon} />
                      ) : (
                        <VolumeX className={menuIcon} />
                      )}
                      {mutedByYou ? "Unmute" : "Mute"} @{username}
                    </motion.button>
                  )}
                  {!blockedByThem && (
                    <motion.button
                      variants={staggerItem}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        blockedByYou ? onUnblock() : onBlock();
                      }}
                      className={clsx(
                        menuItem,
                        !blockedByYou && "text-danger hover:text-danger",
                      )}
                    >
                      <Ban className={clsx(menuIcon, !blockedByYou && "text-danger")} />
                      {blockedByYou ? t("safety.unblock") : t("safety.block")} @
                      {username}
                    </motion.button>
                  )}
                </>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </div>

      </div>
    </>
  );
}
