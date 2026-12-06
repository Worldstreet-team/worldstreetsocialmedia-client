"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { AnimatePresence, motion } from "framer-motion";
import { Checks, GearSix } from "@phosphor-icons/react";
import { HeaderIconButton, HeaderIconLink } from "@/components/layout/MobileHeader";
import { useAtom, useSetAtom } from "jotai";
import { StateArt, type StateScene } from "@/components/ui/state-art/StateArt";
import { PageHeader, SegTabs } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useIsPhone } from "@/hooks/useIsPhone";
import { markNotificationsReadAction } from "@/lib/notification.actions";
import { useGatewayRead } from "@/hooks/useGateway";
import { cacheKeys, fetchCached,
  readCache, invalidate } from "@/lib/cache";

const NOTIFICATIONS_TTL = 60_000;
import { useUserEvents } from "@/hooks/useUserEvents";
import { useLiveEvents } from "@/hooks/useLiveNow";
import {
  followingIdsAtom,
  notificationFilterAtom,
  unreadNotificationsCountAtom,
} from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { mainScroller } from "@/lib/utils";
import { pop, swap } from "@/lib/motion-presets";
import { groupNotifications } from "@/components/notifications/notification-groups";
import {
  NotificationRow,
  NotificationRowSkeleton,
} from "@/components/notifications/NotificationRow";
import type {
  AppNotification,
  NotificationGroup,
} from "@/components/notifications/types";
import { SpaceRecapDeepLink } from "@/components/voice/SpaceRecapSheet";

type Filter = "all" | "mentions" | "follows" | "verified";

const FILTERS: { key: Filter; labelKey: string }[] = [
  { key: "all", labelKey: "notif.tab.all" },
  // Broader than type === "mention": anything asking for a response.
  { key: "mentions", labelKey: "notif.tab.mentions" },
  { key: "follows", labelKey: "notif.tab.follows" },
  { key: "verified", labelKey: "notif.tab.verified" },
];

// Each filter's empty state is a glyph of the state art, so switching tabs
// on an empty list morphs bell to @ to person to seal (owner 2026-10-15:
// "I want our notifications to be like an svg morph").
const EMPTY: Record<Filter, { scene: StateScene; title: string; caption: string }> = {
  all: { scene: "bell", title: "notif.empty.all.title", caption: "notif.empty.all.caption" },
  mentions: {
    scene: "mention",
    title: "notif.empty.mentions.title",
    caption: "notif.empty.mentions.caption",
  },
  follows: {
    scene: "align",
    title: "notif.empty.follows.title",
    caption: "notif.empty.follows.caption",
  },
  verified: {
    scene: "verified",
    title: "notif.empty.verified.title",
    caption: "notif.empty.verified.caption",
  },
};

function matches(n: AppNotification, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "mentions") return n.type === "mention" || n.type === "reply";
  if (filter === "follows") return n.type === "follow";
  return Boolean(n.sender.isVerified);
}

export default function NotificationsPage() {
  const read = useGatewayRead();
  const t = useT();
  const { toast } = useToast();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  // Warm cache = no skeleton: the sync provider fetched this list on app
  // load, so remounts were flashing six skeleton rows over data already in
  // memory, with no network involved (audit 2026-09-01).
  const [loading, setLoading] = useState(
    () => !readCache(cacheKeys.notifications()),
  );
  const [failed, setFailed] = useState(false);
  // Try again from the failed state: the state view stays up and its art
  // morphs cloud to magnifier, instead of dropping to the skeleton.
  const [retrying, setRetrying] = useState(false);
  const [filter, setFilter] = useAtom(notificationFilterAtom);
  const [followingIds, setFollowingIds] = useAtom(followingIdsAtom);
  const setUnreadCount = useSetAtom(unreadNotificationsCountAtom);
  const [pending, setPending] = useState(0);
  const [liveStreams, setLiveStreams] = useState<Set<string>>(new Set());

  /**
   * Unread is rendered from a snapshot taken on first load, not from row.read.
   * The server rows flip to read the moment we mark them, so reading straight
   * off them makes the highlight vanish on the next render and destroys the
   * whole point of an unread state.
   */
  const unreadIds = useRef<Set<string>>(new Set());

  const load = useCallback(
    async (opts: { merge?: boolean } = {}) => {
      setLoading(!readCache(cacheKeys.notifications()));
      setFailed(false);
      // Shares the list NotificationCountSync already fetched on app load —
      // arriving here used to fire a second identical request. A pull-to-
      // refresh or a realtime arrival invalidates the key, so this is reuse,
      // not staleness.
      const res = await fetchCached(
        cacheKeys.notifications(),
        (() => read("/api/notifications")),
        NOTIFICATIONS_TTL,
      );
      if (res.success && Array.isArray(res.data)) {
        const rows = res.data as AppNotification[];
        const fresh = rows.filter((r) => !r.read).map((r) => r._id);
        if (opts.merge) {
          for (const id of fresh) unreadIds.current.add(id);
        } else {
          unreadIds.current = new Set(fresh);
        }
        setNotifications(rows);
        setUnreadCount(0);
        // After first paint, so the list is on screen before the round-trip.
        setTimeout(() => {
          void markNotificationsReadAction().then((r) => {
            if (!r.success) toast(t("notif.error.title"), { type: "error" });
          });
        }, 0);
      } else {
        setFailed(true);
      }
      setLoading(false);
    },
    [setUnreadCount, toast, t],
  );

  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void load();
  }, [load]);

  // New activity while the page is open: offer it, don't splice it in. The
  // realtime payload has no id, avatar or name, so an optimistic row would be
  // a grey circle that visibly rewrites itself on the next fetch.
  useUserEvents(() => setPending((n) => n + 1));

  // A live row should stop claiming LIVE the moment the stream ends.
  useLiveEvents((event, data) => {
    setLiveStreams((prev) => {
      const next = new Set(prev);
      if (event === "started" && data?.postId) next.add(String(data.postId));
      if (event === "ended" && data?.postId) next.delete(String(data.postId));
      return next;
    });
  });

  const showPending = useCallback(() => {
    setPending(0);
    mainScroller().scrollTo({ top: 0, behavior: "smooth" });
    // Explicit refresh: drop the shared entry first, or fetchCached hands back
    // exactly the list this button exists to replace.
    invalidate(cacheKeys.notifications());
    void load({ merge: true });
  }, [load]);

  const markAllRead = useCallback(async () => {
    unreadIds.current = new Set();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    const res = await markNotificationsReadAction();
    if (!res.success) toast(t("notif.error.title"), { type: "error" });
  }, [setUnreadCount, toast, t]);

  // One row open in place at a time (owner 2026-12-03, prototype port):
  // opening another folds the last one away.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const toggleRow = useCallback(
    (key: string, next: boolean) =>
      setOpenKey((cur) => (next ? key : cur === key ? null : cur)),
    [],
  );

  const openGroup = useCallback((group: NotificationGroup) => {
    for (const id of group.ids) unreadIds.current.delete(id);
    void markNotificationsReadAction(group.ids);
  }, []);

  const followBack = useCallback(
    async (profileId: string) => {
      // Without this guard a sender whose profile has since been deleted
      // sent `undefined` down the wire, the gateway answered 404, and the
      // user saw "Failed to align" for a row they could never act on.
      if (!profileId) return;
      setFollowingIds((prev) =>
        prev.includes(profileId) ? prev : [...prev, profileId],
      );
      const res = await followUserDirect(profileId);
      if (!res.success) {
        setFollowingIds((prev) => prev.filter((x) => x !== profileId));
        toast(res.message || t("rail.followFailed"), { type: "error" });
      }
    },
    [setFollowingIds, toast, t],
  );

  const counts = useMemo(() => {
    const out = {} as Record<Filter, number>;
    for (const f of FILTERS) {
      out[f.key] = notifications.filter(
        (n) => matches(n, f.key) && unreadIds.current.has(n._id),
      ).length;
    }
    return out;
  }, [notifications]);

  const groups = useMemo(
    () => groupNotifications(notifications.filter((n) => matches(n, filter))),
    [notifications, filter],
  );

  // Split by the unread SNAPSHOT (not row.read, see unreadIds), keeping the
  // list's own order inside each; `i` is the row's place on screen, which
  // drives the first-screen rise.
  const sections = (() => {
    const fresh: { group: NotificationGroup; unread: boolean; i: number }[] = [];
    const earlier: typeof fresh = [];
    for (const group of groups) {
      const unread = group.ids.some((id) => unreadIds.current.has(id));
      (unread ? fresh : earlier).push({ group, unread, i: 0 });
    }
    [...fresh, ...earlier].forEach((row, i) => {
      row.i = i;
    });
    return [
      { key: "new", labelKey: "notif.group.new", rows: fresh },
      { key: "earlier", labelKey: "notif.group.earlier", rows: earlier },
    ];
  })();

  const isPhone = useIsPhone();
  const renderRow = (group: NotificationGroup, unread: boolean, i: number) => (
    <NotificationRow
      key={group.key}
      group={group}
      unread={unread}
      isLive={group.post?._id ? liveStreams.has(group.post._id) : false}
      onOpen={openGroup}
      onFollowBack={followBack}
      open={openKey === group.key}
      onToggle={(next) => toggleRow(group.key, next)}
      followed={followingIds.includes(group.senders[0]?._id)}
      delay={Math.min(i * 30, 300)}
    />
  );

  const totalUnread = unreadIds.current.size;
  const empty = EMPTY[filter];

  return (
    <div className="flex min-h-dvh flex-col pb-nav md:pb-20">
      {/* The prototype's .vhead + .seg (owner 2026-12-03, round 3). */}
      <PageHeader
        title={t("nav.notifications")}
        // X's phone header (owner 2026-12-05): the title in the bar, the
        // settings gear on the right; Mark all read rides beside it as a
        // glyph while there is anything unread.
        phoneRight={
          <>
            {totalUnread > 0 && (
              <HeaderIconButton onClick={markAllRead} label={t("notif.markAllRead")}>
                <Checks size={20} />
              </HeaderIconButton>
            )}
            <HeaderIconLink href="/settings/notifications" label={t("header.notifSettings")}>
              <GearSix size={20} />
            </HeaderIconLink>
          </>
        }
        // X's desktop bar (owner 2026-12-06): the same bare glyphs as the
        // phone, Mark all read while there is anything unread, then the gear.
        trailing={
          <>
            <AnimatePresence>
              {totalUnread > 0 && (
                <motion.span key="mark-all-read" {...pop} className="flex">
                  <HeaderIconButton
                    onClick={markAllRead}
                    label={t("notif.markAllRead")}
                    className="hover:bg-primary/5"
                  >
                    <Checks size={20} />
                  </HeaderIconButton>
                </motion.span>
              )}
            </AnimatePresence>
            <HeaderIconLink href="/settings/notifications" label={t("header.notifSettings")}>
              <GearSix size={20} />
            </HeaderIconLink>
          </>
        }
        tabs={
          <SegTabs
            items={FILTERS.map(({ key, labelKey }) => ({
              key,
              label: t(labelKey),
              badge: counts[key],
            }))}
            value={filter}
            onChange={setFilter}
            ariaLabel={t("nav.notifications")}
            // X's strip at every width: 53px, 15px words.
            className="[&_[role=tab]]:h-[53px] [&_[role=tab]]:text-[calc(15px*var(--ws-fs))]"
          />
        }
      />

      <AnimatePresence>
        {pending > 0 && (
          <motion.button
            type="button"
            onClick={showPending}
            initial={{ opacity: 0, y: -8, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, x: "-50%", transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="fixed left-1/2 top-[72px] z-sticky flex h-10 cursor-pointer items-center gap-1.5 rounded-pill bg-brand pl-4 pr-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on shadow-pop transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta md:top-4"
          >
            {/* Other people's activity rolls the number; it never pops. */}
            <span className="relative inline-block tabular-nums">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={pending} {...swap} className="inline-block">
                  {pending}
                </motion.span>
              </AnimatePresence>
            </span>{" "}
            {t("notif.new")}
          </motion.button>
        )}
      </AnimatePresence>

      {/* A flat list: rows carry their own 14px 16px padding and a
          hairline under each (prototype .nrow, owner 2026-12-03 round 3). */}
      <div className="flex flex-col gap-0.5 px-2 pt-2 md:gap-0 md:px-0 md:pt-0">
        {loading && !retrying ? (
          [0, 1, 2, 3, 4, 5].map((i) => <NotificationRowSkeleton key={i} />)
        ) : failed || retrying || groups.length === 0 ? (
          // ONE art for every state here, so it morphs between them: the
          // filter's glyph, the cloud when the read failed, the magnifier
          // while Try again is in flight.
          <div className="flex animate-pop flex-col items-center gap-3 px-6 py-12 text-center md:gap-1 md:py-14">
            <StateArt
              scene={retrying ? "search" : failed ? "offline" : empty.scene}
              className="mb-1 size-28 md:mb-2.5"
            />
            <h2
              aria-live="polite"
              className="font-display text-[calc(17px*var(--ws-fs))] font-semibold text-primary md:font-sans md:text-[calc(17.5px*var(--ws-fs))] md:font-bold"
            >
              {retrying
                ? "Looking again"
                : failed
                  ? t("notif.error.title")
                  : t(empty.title)}
            </h2>
            <p className="max-w-[36ch] font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted md:text-[calc(15px*var(--ws-fs))] md:leading-[1.45]">
              {failed || retrying ? t("notif.error.caption") : t(empty.caption)}
            </p>
            {(failed || retrying) && (
              <button
                type="button"
                disabled={retrying}
                onClick={async () => {
                  setRetrying(true);
                  invalidate(cacheKeys.notifications());
                  await load();
                  setRetrying(false);
                }}
                className="mt-2 h-11 cursor-pointer rounded-pill bg-brand px-6 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta active:translate-y-px disabled:cursor-default disabled:opacity-60"
              >
                {t("common.retry")}
              </button>
            )}
          </div>
        ) : isPhone ? (
          // Phones keep the Figma list (mobile first, owner 2026-12-04):
          // one list in the gateway's order, no section labels.
          groups.map((group, i) =>
            renderRow(group, group.ids.some((id) => unreadIds.current.has(id)), i),
          )
        ) : (
          // "New" then "Earlier" (prototype .ngroup), each in its own
          // order; a section with nothing in it shows no label.
          sections.map((section) =>
            section.rows.length === 0 ? null : (
              <section key={section.key} aria-labelledby={`notif-group-${section.key}`}>
                <h2
                  id={`notif-group-${section.key}`}
                  className="px-4 pb-1.5 pt-4 font-sans text-[calc(12px*var(--ws-fs))] font-bold text-muted"
                >
                  {t(section.labelKey)}
                </h2>
                {section.rows.map(({ group, unread, i }) => renderRow(group, unread, i))}
              </section>
            ),
          )
        )}
      </div>

      {/* A space recap notification links here as ?recap=<id>; the sheet
          opens over the list and takes the parameter off when it closes. */}
      <SpaceRecapDeepLink />
    </div>
  );
}
