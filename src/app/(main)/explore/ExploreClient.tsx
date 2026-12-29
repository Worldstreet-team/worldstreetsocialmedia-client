"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { Broadcast, GearSix, Hash, MagnifyingGlass, X } from "@phosphor-icons/react";
import {
  HeaderIconLink,
  MobileHeader,
  PHONE_FIELD,
  PHONE_FIELD_ICON,
} from "@/components/layout/MobileHeader";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { Compass } from "@/components/ui/icons";
import { useGatewayRead } from "@/hooks/useGateway";
import { searchPostsAction } from "@/lib/post.actions";
import { joinSpaceAction } from "@/lib/space.actions";
import { toggleCommunityAction } from "@/lib/community.actions";
import { PostCard, type PostProps } from "@/components/feed/PostCard";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegTabs } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useT } from "@/i18n/client";
import { mapApiPost } from "@/lib/post-mapper";
import { pop } from "@/lib/motion-presets";
import { useAtom } from "jotai";
import { syncUrlIfStillOn } from "@/lib/url-sync";
import { effectiveFollowing } from "@/lib/engagementStore";
import { useFollowVersion } from "@/hooks/useFollowState";
import { followingIdsAtom } from "@/store/ui.atom";
import type { SpaceRow } from "@/components/voice/SpaceCard";
import { useLiveNow } from "@/hooks/useLiveNow";

import { useExploreData } from "@/components/explore/useExploreData";
import { LiveStrip } from "@/components/explore/LiveStrip";
import { VoiceStrip } from "@/components/explore/VoiceStrip";
import { StreetGrid } from "@/components/explore/StreetGrid";
import { TopicBrowser } from "@/components/explore/TopicBrowser";
import { TrendingList } from "@/components/explore/TrendingList";
import { CommunityStrip, type CommunityRow } from "@/components/explore/CommunityStrip";
import { PeopleStrip } from "@/components/explore/PeopleStrip";
import { DisclosureRow, SEC_LABEL } from "@/components/explore/ExploreSection";
import {
  SearchResults,
  type SearchTab,
  type UserResult,
} from "@/components/explore/SearchResults";

/**
 * Explore.
 *
 * A short first view (owner 2026-12-04: "so much content on that page,
 * users will be overwhelmed ... make it minimal, like we did with the
 * feed"). Open, the page is: search, Trending (one chip row, five rows),
 * two quiet rows that unfold in place, "Happening now" (live, Space Voice,
 * The Space, communities to join) and "Browse topics" (the taxonomy), then
 * People to align with (three), then Popular as the reading feed. Nothing
 * was dropped: every block that used to stack here is one tap away, with
 * its own data, logic and "See all" link unchanged.
 *
 * Sections that have nothing to show render nothing at all — an empty
 * section is worse than no section. "Happening now" hides itself once all
 * four of its blocks have answered empty.
 *
 * Typing replaces the entire stack with results rather than interleaving,
 * so search never competes with discovery for the same screen.
 */
export default function ExploreClient({
  initialResults,
  initialQuery,
}: {
  initialResults: UserResult[];
  initialQuery: string;
}) {
  const read = useGatewayRead();
  const t = useT();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  // The phone's copy of the field, in the global bar (owner 2026-12-05).
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>("top");
  /**
   * Adopt a NEW `initialQuery` when one actually arrives.
   *
   * `useState(initialQuery)` reads the prop once, on mount. Clicking a trend
   * navigates to /explore?q=… while this component is already mounted, so
   * React reuses the instance: the server re-renders with the new `q` and the
   * state ignores it. First trend worked (arriving from another page mounts
   * fresh), every trend after it changed the URL and nothing else.
   *
   * Compared against a ref of what we last adopted, NOT against `query` —
   * typing deliberately drives the URL through history.replaceState, so
   * `query` and `initialQuery` diverge constantly while someone types, and
   * comparing them would wipe the box mid-word.
   */
  const adoptedQueryRef = useRef(initialQuery);
  useEffect(() => {
    if (initialQuery === adoptedQueryRef.current) return;
    adoptedQueryRef.current = initialQuery;
    setQuery(initialQuery);
  }, [initialQuery]);
  const [userResults, setUserResults] = useState<UserResult[]>(initialResults);
  const [usersLoading, setUsersLoading] = useState(false);
  const [postResults, setPostResults] = useState<PostProps[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [followingIds, setFollowingIds] = useAtom(followingIdsAtom);

  const {
    trends,
    popularPosts,
    people,
    setPeople,
    spaces,
    communities,
    setCommunities,
    street,
    loading,
    trendsFailed,
    retryTrends,
  } = useExploreData();

  const searchUsers = useCallback(async (q: string) => {
    setUsersLoading(true);
    try {
      const res = await read(
        `/api/users/search?q=${encodeURIComponent(q)}`,
        (b) => b.data,
      );
      setUserResults(res.success ? res.data : []);
    } catch {
      setUserResults([]);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const searchPosts = useCallback(async (q: string) => {
    setPostsLoading(true);
    try {
      const res = await searchPostsAction(q);
      setPostResults(
        res.success
          ? res.data.map(mapApiPost)
          : [],
      );
    } catch {
      setPostResults([]);
    } finally {
      setPostsLoading(false);
    }
  }, []);

  /**
   * Keep the search term in the URL without going through the router.
   *
   * Two things this must not do, both of which it used to:
   *
   * 1. Pass `null` as the state. The App Router keeps its own tree in
   *    `window.history.state`; nulling it leaves the entry with no router
   *    state, and a later back/forward then restores the wrong page —
   *    which is why leaving explore could bounce you back to it. Pass the
   *    existing state straight through instead.
   * 2. Hardcode "/explore". Locale-prefixed paths (/es/explore) are a
   *    rewrite in proxy.ts, so a literal path silently dropped the prefix.
   *    location.pathname already carries it.
   */
  const mountPathRef = useRef<string | null>(null);
  useEffect(() => {
    mountPathRef.current = window.location.pathname;
  }, []);
  const syncUrl = useCallback((url: string) => {
    // The 400ms debounce can outlive a navigation away; the helper's
    // still-on-this-page guard (against the pathname captured at mount,
    // locale prefix included) keeps a late write from rewriting the NEXT
    // page's history entry.
    if (mountPathRef.current)
      syncUrlIfStillOn(mountPathRef.current, url);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();

    if (!trimmed) {
      setUserResults([]);
      setPostResults([]);
      setUsersLoading(false);
      setPostsLoading(false);
      syncUrl(window.location.pathname);
      return;
    }

    setUsersLoading(true);
    setPostsLoading(true);

    const handler = setTimeout(() => {
      syncUrl(
        `${window.location.pathname}?q=${encodeURIComponent(trimmed)}`,
      );
      void searchUsers(trimmed);
      void searchPosts(trimmed);
    }, 400);

    return () => clearTimeout(handler);
  }, [query, searchUsers, searchPosts, syncUrl]);

  /** Every entry point into search goes through here. */
  const runSearch = useCallback((term: string) => {
    setQuery(term);
    setTab("posts");
    // Whichever field is on screen: the bar's on a phone, the header's above.
    const phone = phoneInputRef.current;
    (phone && phone.offsetParent !== null ? phone : inputRef.current)?.focus();
  }, []);

  const remindSpace = useCallback(
    async (row: SpaceRow) => {
      const res = await joinSpaceAction(row.id);
      if (res.success) toast(t("voice.reminded"));
    },
    [toast, t],
  );

  const joinCommunity = useCallback(
    async (row: CommunityRow) => {
      setCommunities((prev) =>
        prev.map((c) => (c.id === row.id ? { ...c, joined: true } : c)),
      );
      const res = await toggleCommunityAction(row.id, true);
      if (!res.success) {
        setCommunities((prev) =>
          prev.map((c) => (c.id === row.id ? { ...c, joined: false } : c)),
        );
        toast(res.message ?? "Could not join", { type: "error" });
      }
    },
    [setCommunities, toast],
  );

  const follow = useCallback(
    async (id: string) => {
      setFollowingIds((prev) => [...prev, id]);
      const res = await followUserDirect(id);
      if (!res.success) {
        setFollowingIds((prev) => prev.filter((x) => x !== id));
        toast(t("rail.followFailed"), { type: "error" });
      }
    },
    [setFollowingIds, toast, t],
  );

  // What the two folded rows open. Not remembered: the page should open
  // short every time.
  const [nowOpen, setNowOpen] = useState(false);
  const [topicsOpen, setTopicsOpen] = useState(false);
  // The same shared store LiveStrip reads (one poll for the whole app), so
  // the row can say who is live without a second request.
  const { entries: liveEntries, loaded: liveLoaded } = useLiveNow();

  const isSearching = query.trim().length > 0;
  useFollowVersion();
  const unfollowed = people.filter(
    (u) => !followingIds.includes(u._id) && !effectiveFollowing(u._id, false),
  );

  // The "Happening now" row's caption: the live counts when there are any,
  // a plain description of what it opens when there are none.
  const count = (one: string, many: string, n: number) =>
    n === 1 ? t(one) : t(many).replace("{n}", String(n));
  const nowParts: string[] = [];
  if (liveEntries.length > 0)
    nowParts.push(count("explore.now.liveOne", "explore.now.liveMany", liveEntries.length));
  if (spaces.live.length > 0)
    nowParts.push(count("explore.now.roomsOne", "explore.now.roomsMany", spaces.live.length));
  else if (spaces.upcoming.length > 0)
    nowParts.push(
      count("explore.now.upcomingOne", "explore.now.upcomingMany", spaces.upcoming.length),
    );
  const nowCaption = nowParts.length > 0 ? nowParts.join(" · ") : t("explore.now.caption");
  const nowEmpty =
    liveLoaded &&
    liveEntries.length === 0 &&
    !loading.spaces &&
    spaces.live.length === 0 &&
    spaces.upcoming.length === 0 &&
    !loading.street &&
    !street.some((p) => p.videos?.[0]) &&
    !loading.communities &&
    !communities.some((c) => !c.joined);

  return (
    <div className="w-full min-w-0 pb-nav md:pb-10">
      {/* Phones (owner 2026-12-05, X's Explore): the search sits in the
          middle of the global bar and the gear on its right goes to Feed &
          topics; the page's own "Explore / Discover" title and its search
          row are gone on a phone. Same state as the desktop field. */}
      <MobileHeader
        center={
          <div className="group relative w-full">
            <MagnifyingGlass className={PHONE_FIELD_ICON} />
            <input
              ref={phoneInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // X's short "Search": the long line truncated in the bar.
              placeholder={t("search.title")}
              aria-label={t("explore.placeholder")}
              className={clsx(PHONE_FIELD, query && "pr-10")}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  phoneInputRef.current?.focus();
                }}
                aria-label={t("explore.clear")}
                className="absolute inset-y-0 right-0 my-auto flex size-10 cursor-pointer items-center justify-center rounded-pill text-muted"
              >
                <span className="flex size-5 items-center justify-center rounded-pill bg-primary/10">
                  <X size={11} weight="bold" />
                </span>
              </button>
            )}
          </div>
        }
        right={
          <HeaderIconLink href="/settings/feed" label={t("header.feedSettings")}>
            <GearSix size={20} />
          </HeaderIconLink>
        }
      />

      {/* X's Explore header (owner 2026-12-06, checked on x.com): on a
          desktop a 53px bar of the search and the gear, no title; the
          search tabs under it while a query is live. A phone has the
          search and gear in the global bar, so only the tabs show here.
          Solid ground, never blurred. */}
      <header
        className={clsx(
          "sticky top-0 z-sticky bg-page",
          !isSearching && "hidden md:block",
        )}
      >
        <h1 className="sr-only">{t("nav.explore")}</h1>
        <div
          className={clsx(
            "hidden h-[53px] items-center gap-2 px-4 md:flex",
            !isSearching && "border-b border-hairline",
          )}
        >
          <div className="group relative min-w-0 flex-1">
            <MagnifyingGlass
              size={19}
              className="pointer-events-none absolute left-4 top-1/2 md:left-3.5 md:size-[18px] -translate-y-1/2 text-muted transition-colors group-focus-within:text-primary"
            />
            {/* X's search: a 42px pill on the surface that takes the
                brand border and halo on focus. */}
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("explore.placeholder")}
              // text-base on mobile or iOS Safari zooms the page on focus.
              className="h-12 w-full rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-12 pr-12 font-sans text-base text-primary outline-none transition-[border-color,background-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)] sm:text-[calc(15px*var(--ws-fs))] md:h-[42px] md:border-transparent md:bg-surface md:pl-10 md:pr-11 md:placeholder:text-muted md:focus:border-brand md:focus:bg-page"
            />
            {/* The X answers a keystroke, so it cuts in (initial={false})
                and only the leaving is animated. Centred with auto margins,
                not a translate class: framer owns the transform here. */}
            <AnimatePresence initial={false}>
              {query && (
                <motion.button
                  key="clear"
                  {...pop}
                  initial={false}
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  aria-label={t("explore.clear")}
                  className="absolute inset-y-0 right-1 my-auto md:right-0.5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:text-primary"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-pill bg-primary/10">
                    <X size={12} weight="bold" />
                  </span>
                </motion.button>
              )}
            </AnimatePresence>
          </div>
          <HeaderIconLink href="/settings/feed" label={t("header.feedSettings")}>
            <GearSix size={20} />
          </HeaderIconLink>
        </div>
        {isSearching && (
          <SegTabs
            items={[
              { key: "top" as const, label: t("explore.tab.top") },
              { key: "users" as const, label: t("explore.tab.users") },
              { key: "posts" as const, label: t("explore.tab.posts") },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel={t("nav.explore")}
            // X's strip at every width: 53px, 15px words.
            className="[&_[role=tab]]:h-[53px] [&_[role=tab]]:text-[calc(15px*var(--ws-fs))]"
          />
        )}
      </header>

      {isSearching ? (
        <SearchResults
          query={query}
          tab={tab}
          users={userResults}
          usersLoading={usersLoading}
          posts={postResults}
          postsLoading={postsLoading}
          onPickTopic={runSearch}
        />
      ) : (
        <>
          {/* Trending's one home (owner 2026-12-03, prototype port): the
              right rail went calm and its "Happening now" moved here, chips
              and fold included, so it shows at every width now. */}
          <TrendingList
            trends={trends}
            loading={loading.trends}
            failed={trendsFailed}
            onRetry={retryTrends}
            onPick={runSearch}
            delay={100}
          />

          {/* The folded rows (owner 2026-12-04, Explore audit). Six blocks
              used to stack here, each with its own header and rail. */}
          <div
            className="animate-rise mt-8 border-t border-hairline md:mt-7"
            style={{ animationDelay: "160ms" }}
          >
            {!nowEmpty && (
              <DisclosureRow
                icon={<Broadcast size={22} weight={nowOpen ? "fill" : "regular"} />}
                title={t("explore.now.title")}
                caption={nowCaption}
                live={liveEntries.length > 0 || spaces.live.length > 0}
                open={nowOpen}
                onToggle={() => setNowOpen((v) => !v)}
              >
                <LiveStrip delay={0} />
                <VoiceStrip
                  live={spaces.live}
                  upcoming={spaces.upcoming}
                  loading={loading.spaces}
                  onRemind={remindSpace}
                  delay={60}
                />
                <StreetGrid posts={street} loading={loading.street} delay={120} />
                <CommunityStrip
                  communities={communities}
                  loading={loading.communities}
                  onJoin={joinCommunity}
                  delay={180}
                />
              </DisclosureRow>
            )}
            <DisclosureRow
              icon={<Hash size={22} weight={topicsOpen ? "bold" : "regular"} />}
              title={t("explore.section.topics")}
              caption={t("explore.topics.caption")}
              open={topicsOpen}
              onToggle={() => setTopicsOpen((v) => !v)}
            >
              <TopicBrowser onPick={runSearch} delay={0} bare />
            </DisclosureRow>
          </div>

          <PeopleStrip
            people={unfollowed}
            loading={loading.people}
            onFollow={follow}
            delay={220}
          />

          <section
            className="animate-rise pt-8 md:pt-7"
            style={{ animationDelay: "280ms" }}
          >
            {/* The same section label as every block above it. */}
            <h2 className={`${SEC_LABEL} mb-3 block px-4 md:mb-2.5 md:px-[22px]`}>
              {t("explore.section.popular")}
            </h2>
            {loading.trends ? (
              [0, 1, 2].map((i) => <PostSkeleton key={i} />)
            ) : popularPosts.length === 0 ? (
              <EmptyState
                icon={Compass}
                title={t("explore.emptyTitle")}
                caption={t("explore.emptyCaption")}
              />
            ) : (
              <div className="animate-content-in">
                {popularPosts.map((post, i) => (
                  <ImpressionSensor key={post.id} meta={{ post: post.id, author: post.author?.id ?? "", surface: "explore", position: i }}>
                    <PostCard post={post} />
                  </ImpressionSensor>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
