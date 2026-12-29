"use client";

import Link from "next/link";
import Image from "next/image";
import clsx from "clsx";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import {
  ArrowUpRight,
  At,
  PaperPlaneRight,
  Bell,
  Broadcast,
  ChatCircle,
  Coins,
  Gift,
  Heart,
  Quotes,
  Repeat,
  ShieldWarning,
  UserPlus,
  type Icon,
  Megaphone,
  Waveform,
} from "@phosphor-icons/react";
import { useAtomValue } from "jotai";
import { userAtom } from "@/store/user.atom";
import { spaceRecapHref } from "@/components/voice/space-recap-link";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { renderRichText } from "@/components/ui/RichText";
import { formatTimeAgo, formatCompact } from "@/lib/utils";
import { useT } from "@/i18n/client";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { sendFormDirect } from "@/lib/upload-direct";
import {
  discloseItem,
  fanFace,
  pop,
  press,
  reveal,
  swap,
  unfold,
} from "@/lib/motion-presets";
import { senderName, type NotificationGroup, type NotificationType } from "./types";

/**
 * The type glyph in the row's 44px icon column (prototype `.nic`, owner
 * 2026-12-03 round 3): a bare glyph in the type's ink, no wash behind it.
 * Colours follow the app-wide notification map (like = danger, follow =
 * primary, reply = muted, repost = success, mention = gold, live = danger).
 */
const FALLBACK_CHIP = {
  classes: "text-muted",
  glyph: Bell,
  weight: "fill" as const,
};

const CHIP: Record<NotificationType, { classes: string; glyph: Icon; weight: "fill" | "bold" }> = {
  like: { classes: "text-danger", glyph: Heart, weight: "fill" },
  repost: { classes: "text-success", glyph: Repeat, weight: "bold" },
  quote: { classes: "text-success", glyph: Quotes, weight: "fill" },
  reply: { classes: "text-muted", glyph: ChatCircle, weight: "fill" },
  follow: { classes: "text-primary", glyph: UserPlus, weight: "fill" },
  mention: { classes: "text-gold", glyph: At, weight: "bold" },
  live: { classes: "text-danger", glyph: Broadcast, weight: "fill" },
  // Money reads as money: the success tone with a coin.
  sale: { classes: "text-success", glyph: Coins, weight: "fill" },
  gift: { classes: "text-success", glyph: Gift, weight: "fill" },
  // A platform notice, in the warning tone. Not a social event: it is the
  // platform telling you something happened to your content.
  moderation: { classes: "text-warning", glyph: ShieldWarning, weight: "fill" },
  message: { classes: "text-primary", glyph: ChatCircle, weight: "fill" },
  // The platform speaking to everyone at once: brand gold, a megaphone.
  announcement: { classes: "text-gold", glyph: Megaphone, weight: "fill" },
  // After a space: the Voice glyph from the nav, in plain ink.
  space_recap: { classes: "text-primary", glyph: Waveform, weight: "fill" },
};

/**
 * Phones keep the Figma row (mobile first, owner 2026-12-04): the glyph sits
 * on a coloured wash in a small chip pinned to the avatar. The wash per type,
 * under the same ink as `CHIP`.
 */
const PHONE_WASH: Partial<Record<NotificationType, string>> = {
  like: "bg-danger/15",
  repost: "bg-success/15",
  quote: "bg-success/15",
  follow: "bg-primary/12",
  mention: "bg-brand/15",
  live: "bg-danger/15",
  sale: "bg-success/15",
  gift: "bg-success/15",
  moderation: "bg-warning/15",
  announcement: "bg-brand/15",
};

/** Minor units to a readable figure. Money is never "1.2". */
const money = (minor?: number) =>
  minor == null ? null : `$${(minor / 100).toFixed(2)}`;

/** Two lines of an excerpt, without relying on a line-clamp plugin. */
const CLAMP_2 =
  "[display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden";
const CLAMP_1 =
  "[display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:1] overflow-hidden";

/** How many names a grouped like or repost fans out into before "and N more". */
const FAN_LIMIT = 8;

const profileHref = (username?: string) => (username ? `/profile/${username}` : "#");

/** The small pill used for the hover quick actions and the opened row's links. */
const QUICK =
  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/10";

/**
 * One notification. Rows that have a next step open IN PLACE (owner
 * 2026-12-03, prototype port: progressive disclosure) instead of navigating:
 * a reply or mention shows its words in full with an inline reply field, a
 * new ally shows Align back, and a grouped like or repost fans its faces out
 * into names. Every opened row keeps a way to the target ("View post" /
 * "View profile"), and the avatar and name stay links. Every other type is
 * still the plain link it always was. Opening marks read exactly like the
 * old tap did (`onOpen`); the page keeps one row open at a time.
 */
export function NotificationRow({
  group,
  unread,
  isLive,
  onOpen,
  onFollowBack,
  followed,
  delay,
  open = false,
  onToggle,
}: {
  group: NotificationGroup;
  unread: boolean;
  /** Only true while the stream is actually running. */
  isLive?: boolean;
  onOpen: (group: NotificationGroup) => void;
  onFollowBack: (userId: string) => void;
  followed: boolean;
  delay: number;
  /** Whether this row is the open one (the page holds one at a time). */
  open?: boolean;
  /** Without it the row never opens in place and stays a link. */
  onToggle?: (open: boolean) => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const reduced = useReducedMotionConfig() ?? false;
  const detailId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const replyRef = useRef<HTMLInputElement>(null);
  /** Set by the Reply quick action, so the field takes focus on any pointer. */
  const focusReply = useRef(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const { type, senders, post } = group;
  // Never index this map blind. The gateway's enum is the source of truth and
  // it already had a type this client did not know ("quote"): CHIP[type] came
  // back undefined and reading .glyph threw, which the error boundary turned
  // into a dead Notifications page for everyone with one quote in their feed.
  // A type we cannot name is worth showing as generic activity, not a crash.
  const chip = CHIP[type] ?? FALLBACK_CHIP;
  const Glyph = chip.glyph;
  const lead = senders[0];
  // Server truth first; `followed` is the optimistic session override, so the
  // button still disappears the instant you press it, before any refetch.
  const alreadyFollowing = followed || Boolean(lead?.isFollowing);
  // A space recap about your OWN room says so instead of naming you.
  const me = useAtomValue(userAtom);
  const ownRecap =
    type === "space_recap" && Boolean(me?._id) && String(lead?._id) === String(me?._id);

  const href =
    type === "message"
      ? group.conversation
        ? `/messages/${group.conversation}`
        : "/messages"
      : type === "announcement"
        ? group.href || "#"
        : type === "space_recap"
          ? group.space
            ? spaceRecapHref(group.space)
            : "/voice"
        : // A chat @mention carries a conversation, never a post — it lands in
          // the thread it happened in (group mentions, register 136).
          type === "mention" && !post?._id && group.conversation
          ? `/messages/${group.conversation}`
        : type === "follow"
          ? lead.username
            ? `/profile/${lead.username}`
            : "#"
          : post?._id
            ? `/post/${post._id}`
            : "#";

  const others = senders.length - 1;
  const excerpt = post?.content;
  const thumb = post?.images?.[0];

  // What opening the row reveals. A chat @mention (no post) keeps its link
  // to the thread; quotes keep theirs (which post they carry is not certain
  // enough to reply to).
  const replyable = (type === "reply" || type === "mention") && Boolean(post?._id);
  const allyRow = type === "follow" && Boolean(lead?.username);
  const fans = (type === "like" || type === "repost") && senders.length > 1 && Boolean(post?._id);
  const expandable = Boolean(onToggle) && (replyable || allyRow || fans);

  // Escape closes the open row and hands focus back to it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      onToggle?.(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onToggle]);

  // The inline reply takes focus once the row has opened: always from the
  // Reply quick action, and on a mouse from a plain open. Never on a touch
  // open, where it would throw the keyboard up over the row being read.
  useEffect(() => {
    if (!open || !replyable) return;
    const asked = focusReply.current;
    focusReply.current = false;
    if (!asked && !window.matchMedia("(pointer: fine)").matches) return;
    const id = window.setTimeout(
      () => replyRef.current?.focus({ preventScroll: true }),
      reduced ? 0 : 300,
    );
    return () => window.clearTimeout(id);
  }, [open, replyable, reduced]);

  const toggle = () => {
    const next = !open;
    // Opening is the tap the old link was: it marks the group read.
    if (next) onOpen(group);
    onToggle?.(next);
  };

  // Same door as CommentComposer: straight to the gateway's reply route.
  const sendReply = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending || !post?._id) return;
    setSending(true);
    const fd = new FormData();
    fd.append("content", text);
    const res = await sendFormDirect(`/api/posts/${post._id}/reply`, fd);
    setSending(false);
    if (res.success) {
      setDraft("");
      toast(t("notif.expand.sent").replace("{name}", senderName(lead)), { type: "success" });
      onToggle?.(false);
      toggleRef.current?.focus();
    } else {
      toast(res.message || t("notif.expand.failed"), { type: "error" });
    }
  };

  // Callers hand over a 30ms-per-row delay, capped; that is the row's index
  // in disguise. Only the first screenful rises (animate-rise, which this
  // replaces, is switched off once the app intro has played). Everything
  // past it, which is also every paginated row, mounts settled: a long list
  // never makes anyone wait for row 14.
  const order = Math.round(delay / 30);
  const rises = order < 6;

  // Phones (Figma): a 48x48 cluster, avatar (or a pile, when grouped)
  // plus the type chip. md and up use the icon column and faces below.
  const avatars = (
    <>
      {senders.length > 1 ? (
        senders
          .slice(0, 3)
          .reverse()
          .map((s, i) => (
            <span
              key={s.userId}
              className="absolute h-9 w-9 overflow-hidden rounded-pill bg-raised ring-2 ring-page"
              // Intra-row stacking only, far below the z-sticky floor.
              style={{ left: i * 6, top: i * 4, zIndex: i }}
            >
              <SafeAvatar src={s.avatar} />
            </span>
          ))
      ) : (
        <span className="relative block h-12 w-12 overflow-hidden rounded-pill bg-raised">
          <SafeAvatar src={lead.avatar} />
        </span>
      )}
      <span
        className={clsx(
          "absolute -bottom-0.5 -right-0.5 z-[3] flex h-5 w-5 items-center justify-center rounded-pill ring-2 ring-page",
          PHONE_WASH[type as NotificationType] ?? "bg-raised",
          chip.classes,
        )}
      >
        <Glyph size={11} weight={chip.weight} />
      </span>
    </>
  );

  // The 44px icon column (prototype `.nic`): the type glyph alone. md+.
  const icon = (
    <span
      aria-hidden
      className={clsx("hidden h-11 w-11 md:flex items-center justify-center rounded-pill", chip.classes)}
    >
      <Glyph size={22} weight={chip.weight} />
    </span>
  );

  // Who did it (prototype `.nstack`): 32px faces overlapping 10px, each
  // ringed in the page so the stack separates. Four at most; the words
  // carry the rest ("and N others").
  const faces = (
    <span className="hidden items-start md:flex">
      {senders.slice(0, 4).map((s, i) => (
        <span
          key={s.userId || i}
          className={clsx(
            "relative block h-8 w-8 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-page",
            i > 0 && "-ml-2.5",
          )}
          // Intra-row stacking only, far below the z-sticky floor.
          style={{ zIndex: 4 - i }}
        >
          <SafeAvatar src={s.avatar} />
        </span>
      ))}
    </span>
  );

  const name = ownRecap ? "Your space ended" : senderName(lead);

  // The words of the row. `linked`: the avatar and name are their own links
  // (an opening row); inside the plain link they are just text.
  const body = (linked: boolean) => (
    <span className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5 md:gap-0 md:pt-0">
      {linked ? (
        <Link
          href={profileHref(lead.username)}
          onClick={() => onOpen(group)}
          aria-label={senderName(lead)}
          tabIndex={-1}
          className="pointer-events-auto relative hidden w-fit md:block"
        >
          {faces}
        </Link>
      ) : (
        faces
      )}
      <span className="font-sans text-[calc(14px*var(--ws-fs))] leading-snug text-primary md:mt-1.5 md:text-[calc(15px*var(--ws-fs))] md:leading-[1.45] md:text-primary/80">
        {linked ? (
          <Link
            href={profileHref(lead.username)}
            onClick={() => onOpen(group)}
            className="pointer-events-auto relative font-semibold text-primary hover:underline"
          >
            {name}
          </Link>
        ) : (
          <span className="font-semibold text-primary">{name}</span>
        )}
        {/* No isVerified guard: UserBadges already returns null when there
            is nothing to show, so the guard only ever hid Wolf and
            developer marks from people who had not also bought a tick. */}
        {!ownRecap && (
          <span className="mx-0.5 inline-flex translate-y-[1px]">
            <UserBadges
              isVerified={lead.isVerified}
              verification={(lead as any).verification}
              badges={lead.badges}
              size={12}
            />
          </span>
        )}
        {others > 0 && (
          <span>
            {" "}
            {others === 1
              ? t("notif.others.one")
              : t("notif.others.many").replace("{n}", formatCompact(others))}
          </span>
        )}
        {!ownRecap && (
          <span className="text-primary/85 md:text-inherit">
            {" "}
            {type === "space_recap"
              ? "ended a space you listened to"
              : t(`notif.verb.${type}`)}
          </span>
        )}
        {/* The figure IS the notification for a money event; a sale that
            does not say how much is a riddle. */}
        {(type === "sale" || type === "gift") && money(group.amountMinor) && (
          <span className="font-semibold text-success">
            {" "}
            {money(group.amountMinor)}
          </span>
        )}
        <span className="tabular-nums text-subtle md:text-muted">
          {" "}
          <span className="hidden md:inline">· </span>
          {formatTimeAgo(group.createdAt)}
        </span>
      </span>

      {type === "announcement" && group.title && (
        <span className="font-sans text-[calc(14px*var(--ws-fs))] font-semibold leading-snug text-primary md:mt-1 md:text-[calc(15px*var(--ws-fs))]">
          {group.title}
        </span>
      )}
      {(type === "moderation" ||
        type === "message" ||
        type === "announcement" ||
        type === "space_recap") &&
        group.body && (
        <span className="whitespace-pre-line font-sans text-[calc(14px*var(--ws-fs))] leading-snug text-primary/85 md:mt-1 md:text-primary/80">
          {group.body}
        </span>
      )}

      {excerpt && (
        <span
          className={clsx(
            // The prototype's `.q`: the quoted words, 14px muted, under the
            // line. Likes and reposts clamp to one line, replies and
            // mentions to two; an opened row shows them whole.
            // md and up. A phone keeps the Figma: likes and reposts a
            // muted line, replies and mentions in a wash bubble.
            "font-sans text-[calc(13px*var(--ws-fs))] leading-snug md:mt-1 md:text-[calc(14px*var(--ws-fs))] md:text-muted",
            type === "like" || type === "repost"
              ? clsx("text-muted", open ? "md:whitespace-pre-line" : CLAMP_1)
              : clsx(
                  "mt-0.5 w-fit max-w-full rounded-xl bg-primary/5 px-3 py-2 text-primary/85 md:w-auto md:max-w-none md:rounded-none md:bg-transparent md:px-0 md:py-0",
                  open && "whitespace-pre-line",
                ),
          )}
        >
          {type === "like" || type === "repost" ? (
            excerpt
          ) : (
            // The clamp sits INSIDE the bubble (mobile audit 2026-12-05): a
            // line-clamp on a padded box lets the third line show through
            // the bottom padding, half cut.
            <span className={open ? "block" : CLAMP_2}>
              {type === "mention" ? renderRichText(excerpt) : excerpt}
            </span>
          )}
        </span>
      )}

      {/* The live set loads after the rows, and a stream can start or end
          while the list is open: the pill lands and leaves. initial={false}
          so a row that mounts already live does not pop on top of its rise. */}
      <AnimatePresence initial={false}>
        {type === "live" && isLive && (
          <motion.span
            key="live"
            {...pop}
            className="mt-1 flex h-5 w-fit items-center gap-1 rounded-pill bg-danger px-2 font-sans text-[calc(10px*var(--ws-fs))] font-semibold tracking-wide text-white"
          >
            <span className="h-1 w-1 animate-pulse rounded-pill bg-white" />
            {t("live.badge")}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );

  const thumbEl = thumb && (
    <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-raised md:mt-1 md:ring-1 md:ring-inset md:ring-hairline">
      <Image src={thumb} alt="" fill sizes="48px" className="object-cover" />
    </span>
  );

  const followBackButton = (
    <motion.button
      {...press}
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        // Profile id, not the Clerk id: this is the key
        // `followingIdsAtom` is built from everywhere else, and a
        // mismatch here is why the button never turned to "Aligned".
        if (lead?._id) onFollowBack(lead._id);
      }}
      disabled={alreadyFollowing}
      className={clsx(
        "h-9 w-fit shrink-0 rounded-pill px-4 md:h-[34px] font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-colors",
        alreadyFollowing
          ? "cursor-default bg-primary/5 text-muted ring-1 ring-inset ring-hairline"
          : "cursor-pointer bg-primary text-page hover:bg-primary/85",
      )}
    >
      {/* You align with a person; you JOIN a community. Borrowing the
          community string made an alignment read "Joined". */}
      {/* The person's own action, so the label rolls to its new state.
          inline-block: an inline box ignores transforms. */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={alreadyFollowing ? "following" : "follow-back"}
          {...swap}
          className="inline-block"
        >
          {alreadyFollowing ? t("profile.followingState") : t("notif.followBack")}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );

  const viewLink = (
    <Link
      href={href}
      onClick={() => onOpen(group)}
      className={QUICK}
    >
      {type === "follow" ? t("notif.expand.viewProfile") : t("notif.expand.viewPost")}
      <ArrowUpRight size={14} weight="bold" />
    </Link>
  );

  // The unread dot (prototype `.ndot`): 8px of brand at the row's top right.
  // It shrinks away when the row is read rather than blinking out.
  const dot = (
    <span
      aria-hidden
      className={clsx(
        "pointer-events-none absolute right-4 top-5 hidden h-2 w-2 rounded-pill md:block bg-brand transition-[transform,opacity] duration-[400ms] ease-[var(--ws-ease)]",
        unread ? "scale-100 opacity-100" : "scale-0 opacity-0",
      )}
    />
  );

  // md and up: 44px icon column + 1fr, gap 12, padding 14px 16px
  // (prototype `.nrow`), a hairline closing each row. Phones keep the
  // Figma row: a rounded flex row, 12px in, avatar cluster first.
  // Unread rows sit on a faint brand wash either way.
  const rowTone = unread
    ? "bg-brand/[0.07] hover:bg-brand/10 md:bg-brand/5 md:hover:bg-brand/5"
    : "hover:bg-primary/5 md:hover:bg-primary/[0.02]";
  const grid =
    "flex gap-3 px-3 py-3 md:grid md:grid-cols-[44px_minmax(0,1fr)] md:px-4 md:py-3.5";
  const rowEdge =
    "rounded-xl md:rounded-none md:border-b md:border-hairline md:duration-[350ms]";
  const content = (linked: boolean) => (
    <span className="flex min-w-0 flex-1 gap-3 md:pr-5">
      {body(linked)}
      {thumbEl}
    </span>
  );

  if (!expandable) {
    return (
      <motion.div
        initial={rises ? reveal(order).initial : false}
        animate={reveal(rises ? order : 0).animate}
      >
        <Link
          href={href}
          onClick={() => onOpen(group)}
          className={clsx(
            "relative transition-colors",
            rowEdge,
            grid,
            rowTone,
          )}
        >
          <span className="relative h-12 w-12 shrink-0 md:hidden">{avatars}</span>
          {icon}
          {content(false)}
          {dot}
        </Link>
      </motion.div>
    );
  }

  // A plain-text name for the toggle, since its visible words sit in
  // sibling links above it.
  const toggleLabel = `${ownRecap ? name : senderName(lead)}${
    others > 0
      ? ` ${others === 1 ? t("notif.others.one") : t("notif.others.many").replace("{n}", formatCompact(others))}`
      : ""
  } ${t(`notif.verb.${type}`)}`;

  return (
    <motion.div
      initial={rises ? reveal(order).initial : false}
      animate={reveal(rises ? order : 0).animate}
    >
      <div
        className={clsx(
          "group relative transition-colors",
          rowEdge,
          open ? "bg-primary/5 md:bg-primary/[0.03]" : rowTone,
        )}
      >
        <div className="relative">
          {/* The whole head is one toggle; the avatar, name and quick
              actions sit above it as their own controls (the PostCard
              overlay pattern, so no control nests inside another). */}
          <button
            ref={toggleRef}
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={toggleLabel}
            className="absolute inset-0 cursor-pointer rounded-xl md:rounded-none"
          />
          <div className={clsx("pointer-events-none relative", grid)}>
            <Link
              href={profileHref(lead.username)}
              onClick={() => onOpen(group)}
              aria-label={senderName(lead)}
              tabIndex={-1}
              className="pointer-events-auto relative h-12 w-12 shrink-0 md:hidden"
            >
              {avatars}
            </Link>
            {icon}
            {content(true)}
          </div>
          {dot}

          {/* Hover quick actions, mouse only (a touch screen has no hover;
              it opens the row). Keyboard focus inside the row shows them
              too. Hidden while the row is open: the detail has the same. */}
          {!open && (
            <div className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 translate-x-2 md:right-[30px] md:top-3 md:translate-y-0 items-center gap-1 rounded-pill bg-surface p-1 opacity-0 shadow-card transition-[opacity,transform] duration-[var(--ws-motion-base)] group-focus-within:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100 [@media(hover:hover)]:flex">
              {replyable && (
                <button
                  type="button"
                  onClick={() => {
                    focusReply.current = true;
                    if (!open) toggle();
                  }}
                  className={QUICK}
                >
                  {t("notif.expand.reply")}
                </button>
              )}
              {allyRow && !alreadyFollowing && (
                <button
                  type="button"
                  onClick={() => {
                    if (lead?._id) onFollowBack(lead._id);
                  }}
                  className={QUICK}
                >
                  {t("notif.followBack")}
                </button>
              )}
              {viewLink}
            </div>
          )}
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="detail"
              id={detailId}
              {...unfold(reduced)}
              className="overflow-hidden"
            >
              {/* Lines up under the words: 16 + 44 + 12 (prototype `.nx`). */}
              <div className="flex flex-col gap-3 pb-3 pl-[72px] pr-3 md:gap-2.5 md:pb-3.5 md:pr-4">
                {fans && (
                  <motion.ul {...discloseItem(0, reduced)} className="flex flex-col gap-1">
                    {senders.slice(0, FAN_LIMIT).map((s, j) => (
                      <motion.li key={s.userId} {...fanFace(j, reduced)}>
                        <Link
                          href={profileHref(s.username)}
                          onClick={() => onOpen(group)}
                          className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-primary/5"
                        >
                          <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-pill bg-raised">
                            <SafeAvatar src={s.avatar} />
                          </span>
                          <span className="min-w-0 truncate font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary md:font-semibold">
                            {senderName(s)}
                          </span>
                          <span className="min-w-0 truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
                            @{s.username}
                          </span>
                        </Link>
                      </motion.li>
                    ))}
                    {senders.length > FAN_LIMIT && (
                      <li className="px-0 py-1 font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-muted">
                        {t("notif.expand.more").replace(
                          "{n}",
                          formatCompact(senders.length - FAN_LIMIT),
                        )}
                      </li>
                    )}
                  </motion.ul>
                )}

                {replyable && (
                  <motion.form
                    {...discloseItem(0, reduced)}
                    onSubmit={sendReply}
                    className="flex items-center gap-2"
                  >
                    <input
                      ref={replyRef}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={t("notif.expand.replyPlaceholder").replace(
                        "{name}",
                        senderName(lead),
                      )}
                      aria-label={t("notif.expand.replyPlaceholder").replace(
                        "{name}",
                        senderName(lead),
                      )}
                      disabled={sending}
                      className="h-11 min-w-0 flex-1 rounded-pill md:h-10 border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-4 font-sans text-base text-primary md:text-[calc(14px*var(--ws-fs))] transition-[background-color,border-color,box-shadow] placeholder:text-subtle hover:bg-[var(--cx-field-hover)] focus-visible:border-[var(--cx-focus-border)] focus-visible:shadow-[var(--cx-focus-halo)] focus-visible:outline-none disabled:opacity-60"
                    />
                    <motion.button
                      {...press}
                      type="submit"
                      disabled={!draft.trim() || sending}
                      aria-label={t("notif.expand.send")}
                      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary text-page md:h-10 md:w-10 transition-colors hover:bg-primary/85 disabled:cursor-default disabled:opacity-40"
                    >
                      {sending ? (
                        <span className="h-4 w-4 animate-spin rounded-pill border-2 border-current border-t-transparent" />
                      ) : (
                        <PaperPlaneRight size={18} weight="fill" />
                      )}
                    </motion.button>
                  </motion.form>
                )}

                <motion.div
                  {...discloseItem(1, reduced)}
                  className="flex flex-wrap items-center gap-2"
                >
                  {allyRow && followBackButton}
                  {viewLink}
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

export function NotificationRowSkeleton() {
  return (
    // The row's own shape. Phones: the Figma row (avatar, two lines).
    // md and up: icon column, a face, the line, the quote.
    <>
      <div className="flex gap-3 rounded-xl px-3 py-3 md:hidden">
        <div className="skeleton h-12 w-12 shrink-0 rounded-pill" />
        <div className="flex-1 pt-1">
          <div className="skeleton mb-2 h-4 w-2/3 rounded-sm" />
          <div className="skeleton h-3.5 w-2/5 rounded-sm" />
        </div>
      </div>
      <div className="hidden grid-cols-[44px_minmax(0,1fr)] gap-3 border-b border-hairline px-4 py-3.5 md:grid">
        <div className="skeleton h-11 w-11 rounded-pill" />
        <div className="min-w-0">
          <div className="skeleton h-8 w-8 rounded-pill" />
          <div className="skeleton mt-2.5 h-4 w-2/3 rounded-sm" />
          <div className="skeleton mt-2 h-3.5 w-2/5 rounded-sm" />
        </div>
      </div>
    </>
  );
}
