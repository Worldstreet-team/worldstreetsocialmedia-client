"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "@phosphor-icons/react";
import { useAtom, useSetAtom } from "jotai";
import { StateArt, type StateScene } from "@/components/ui/state-art/StateArt";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast/ToastContext";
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
import { pop, press, swap } from "@/lib/motion-presets";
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

  const totalUnread = unreadIds.current.size;
  const empty = EMPTY[filter];

  return (
    <div className="flex min-h-dvh flex-col pb-nav md:pb-20">
      <header className="sticky top-0 z-sticky border-b border-hairline bg-page md:top-0">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="font-display text-[calc(22px*var(--ws-fs))] font-semibold leading-tight text-primary">
              {t("nav.notifications")}
            </h1>
            <span className="mt-0.5 block font-sans text-[calc(13px*var(--ws-fs))] text-muted">
              {t("notif.eyebrow")}
            </span>
          </div>
          <AnimatePresence>
            {totalUnread > 0 && (
              <motion.button
                key="mark-all-read"
                {...pop}
                {...press}
                type="button"
                onClick={markAllRead}
                className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
              >
                <Check size={16} />
                {t("notif.markAllRead")}
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <Tabs
          items={FILTERS.map(({ key, labelKey }) => ({
            key,
            label: t(labelKey),
            badge: counts[key],
          }))}
          value={filter}
          onChange={setFilter}
          ariaLabel={t("nav.notifications")}
          className="px-4 pb-3"
        />
      </header>

      <AnimatePresence>
        {pending > 0 && (
          <motion.button
            type="button"
            onClick={showPending}
            initial={{ opacity: 0, y: -8, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, x: "-50%", transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="fixed left-1/2 top-[72px] z-sticky flex h-10 cursor-pointer items-center gap-1.5 rounded-pill bg-brand pl-4 pr-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on shadow-pop transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta md:top-16"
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

      <div className="flex flex-col gap-0.5 px-2 pt-2">
        {loading && !retrying ? (
          [0, 1, 2, 3, 4, 5].map((i) => <NotificationRowSkeleton key={i} />)
        ) : failed || retrying || groups.length === 0 ? (
          // ONE art for every state here, so it morphs between them: the
          // filter's glyph, the cloud when the read failed, the magnifier
          // while Try again is in flight.
          <div className="flex animate-pop flex-col items-center gap-3 px-6 py-12 text-center">
            <StateArt
              scene={retrying ? "search" : failed ? "offline" : empty.scene}
              className="mb-1 size-28"
            />
            <h2
              aria-live="polite"
              className="font-display text-[calc(20px*var(--ws-fs))] font-semibold text-primary"
            >
              {retrying
                ? "Looking again"
                : failed
                  ? t("notif.error.title")
                  : t(empty.title)}
            </h2>
            <p className="max-w-[36ch] font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted">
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
        ) : (
          groups.map((group, i) => (
            <NotificationRow
              key={group.key}
              group={group}
              unread={group.ids.some((id) => unreadIds.current.has(id))}
              isLive={group.post?._id ? liveStreams.has(group.post._id) : false}
              onOpen={openGroup}
              onFollowBack={followBack}
              open={openKey === group.key}
              onToggle={(next) => toggleRow(group.key, next)}
              followed={followingIds.includes(group.senders[0]?._id)}
              delay={Math.min(i * 30, 300)}
            />
          ))
        )}
      </div>

      {/* A space recap notification links here as ?recap=<id>; the sheet
          opens over the list and takes the parameter off when it closes. */}
      <SpaceRecapDeepLink />
    </div>
  );
}
