"use client";

import { usePreferences } from "@/components/providers/PreferencesProvider";
import { saverOn } from "@/lib/preferences";
import { useGatewayRead } from "@/hooks/useGateway";

import { mainScrollTop, mainScroller } from "@/lib/utils";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useSwipeTabs } from "@/hooks/useSwipeTabs";
import { haptic } from "@/lib/haptics";

import {
	useState,
	useEffect,
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FRESH_GROW, press, swap } from "@/lib/motion-presets";
import { motionReduced } from "@/lib/motion";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { feedAtom } from "@/store/feed.atom";
import { type FeedTab, feedTabAtom } from "@/store/ui.atom";
import {
	autoTranslateAtom,
	translationsAtom,
	type TranslationEntry,
} from "@/store/translate.atom";
import { prefetchTranslations } from "@/lib/translate.prefetch";
import {
	hasRenderableBody,
	PostCard,
	PostProps,
} from "@/components/feed/PostCard";
import { PostComposer } from "@/components/feed/PostComposer";
import axios from "axios";
import { useAuth } from "@clerk/nextjs";
import { BACKEND_URL } from "@/const";
import { LOCALE_COOKIE } from "@/i18n/config";
// 03-icons: `plus`, `user-plus` and `arrow-up` are all in the standardized set.
import { ArrowUp, Plus, UserPlus } from "@/components/ui/icons";
import { usePulse, useToast } from "@/components/ui/Toast/ToastContext";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { EmptyState } from "@/components/ui/EmptyState";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
	peekHandle,
	requestHandle,
	subscribeMentions,
} from "@/lib/mentionCache";
import { DEFAULT_AVATAR } from "@/const";
import { useT } from "@/i18n/client";
import { useFeedEvents } from "@/hooks/useUserEvents";
import { cacheKeys, invalidate, invalidatePrefix } from "@/lib/cache";
import { loadFeedSnapshot, saveFeedSnapshot } from "@/lib/feedCache";
import { userAtom } from "@/store/user.atom";
import { mapApiPost } from "@/lib/post-mapper";

/**
 * A post the realtime `feed` channel has announced but the timeline has not
 * shown yet. `postId` is what makes the pill honest: the announced post is
 * fetched by that id on click, so what was counted is what appears.
 */
interface PendingPost {
	postId: string;
	author: string;
	username: string;
}

/** Posts per page. Matches the gateway's own default. */
const FEED_PAGE_SIZE = 10;
/**
 * How many posts to keep loaded ahead of the reader, and the ceiling on pages
 * fetched in one burst.
 *
 * 30 is roughly three screens. It was 60 with a 4-page burst, which meant one
 * page load could fire five feed requests before the reader scrolled anything
 * — and the feed query is the most expensive thing the gateway serves.
 * Production logs showed the cost: nearly three thousand "Too many requests"
 * on the feed alone. The sentinel still tops up three screens from the end, so
 * the runway is rebuilt as it is spent rather than bought all at once.
 */
const BUFFER_TARGET = 30;
const MAX_CHAINED_PAGES = 2;
/** Pause before the single retry of a failed foreground feed fetch. */
const RETRY_DELAY_MS = 2_000;
/** Faces in the stack before the rest collapse into "+n". */
const MAX_FACES = 3;
/** Ceiling on the by-id fetch, for a tab left open all afternoon. */
const MAX_PENDING_FETCH = 20;
/**
 * How long posts accumulate before the pill offers them.
 *
 * This is a batching window, not a cosmetic beat. Announcing per post meant a
 * timer, a state update and a re-render for every post published anywhere on
 * the platform, plus an immediate fetch for each — work that scales with how
 * busy everyone else is, on every open tab. One window collapses a whole burst
 * into a single update, and gives the preloads two minutes of quiet time to
 * land before anything is offered to the reader.
 *
 * Two minutes is also long enough that the pill reads as news rather than a
 * twitch: a reader mid-sentence is not interrupted by someone else typing.
 */
const PILL_DELAY_MS = 120_000;

/** The Pulse key for the "N new posts" note. */
const NEW_POSTS_PULSE = "feed:new-posts";
/** Ceiling on the preload map — a tab left open must not grow without bound. */
const MAX_PRELOADED = 30;


/**
 * Merge keeping the FIRST occurrence of each id, so ordering expresses
 * precedence. Without this, any repeat fetch of the same page (StrictMode
 * double-effect, remount, retry) appends duplicates and React throws "two
 * children with the same key".
 */
function mergeById(posts: PostProps[]): PostProps[] {
	const byId = new Map<string, PostProps>();
	for (const post of posts) {
		if (!byId.has(post.id)) byId.set(post.id, post);
	}
	return [...byId.values()];
}

/** The first For-You page, fetched and mapped on the server so the posts are
 *  in the streamed HTML instead of costing a client round trip after
 *  hydration. */
export interface FeedSeed {
	posts: PostProps[];
	cursor: string | null;
	hasMore: boolean;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || BACKEND_URL;

/** The reader's locale, straight from the cookie the middleware maintains —
 *  the gateway pre-translates the page when it knows the language. */
/**
 * A post that arrives during the session grows into place (owner
 * 2026-12-03, prototype port, PROTOTYPE-NOTES 3.8): height from 0 with a
 * 10px rise, 460ms, `order` steps it 70ms behind the one above. One-shot
 * WAAPI on this wrapper at mount, so nothing re-renders per frame and no
 * layout prop rides the list (the feed is a plain map, not virtualised, but
 * the rule holds anyway). The height animation ends with `fill: backwards`,
 * so the wrapper returns to auto height: an image landing later still
 * grows the card. Reduced motion (either trigger): no grow, the post is
 * simply there.
 */
function FreshGrow({
	order,
	onGrown,
	children,
}: {
	/** Stagger slot; undefined = an ordinary row, no grow. */
	order?: number;
	onGrown?: () => void;
	children: React.ReactNode;
}) {
	const ref = useRef<HTMLDivElement>(null);
	// Mount only: a row that is already on screen never grows again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: one-shot at mount
	useLayoutEffect(() => {
		const el = ref.current;
		if (order === undefined || !el) return;
		onGrown?.();
		if (motionReduced() || typeof el.animate !== "function") return;
		const h = el.offsetHeight;
		el.style.overflow = "hidden";
		const anim = el.animate(
			[
				{
					height: "0px",
					opacity: 0,
					transform: `translateY(-${FRESH_GROW.rise}px) scale(${FRESH_GROW.scale})`,
				},
				{ height: `${h}px`, opacity: 1, transform: "none" },
			],
			{
				duration: FRESH_GROW.duration,
				delay: order * FRESH_GROW.stagger,
				easing: FRESH_GROW.easing,
				fill: "backwards",
			},
		);
		const done = () => {
			el.style.overflow = "";
		};
		anim.onfinish = done;
		return () => {
			anim.cancel();
			done();
		};
	}, []);
	return <div ref={ref}>{children}</div>;
}

function localeParam(): string {
	const m = document.cookie.match(
		new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]+)`),
	);
	return m ? decodeURIComponent(m[1]) : "";
}

export default function Feed({
	initialData = null,
}: {
	initialData?: FeedSeed | null;
}) {
	const t = useT();
	// Data settings: how far ahead the timeline fetches, and how deep it
	// buffers. "Fewer" is one screen and one page instead of three and two.
	const { prefs: wsPrefs } = usePreferences();
	const wsLight =
		wsPrefs.data.preloadPosts === "light" ||
		(wsPrefs.data.preloadPosts === "auto" && saverOn(wsPrefs));
	const wsBufferTarget = wsLight ? 10 : BUFFER_TARGET;
	const [feedState, setFeedState] = useAtom(feedAtom);
	// Held in a ref so it can be retired (tab switch) without a re-render.
	// Never repopulated: the seed describes one page load, not a subscription.
	const initialRef = useRef(initialData);
	const tab = useAtomValue(feedTabAtom);
	const setFeedTab = useSetAtom(feedTabAtom);
	const autoTranslate = useAtomValue(autoTranslateAtom);
	// Written, never subscribed: the feed re-rendering (and with it every
	// card) once per arriving translation was the scroll hitch when a page
	// landed. Reads go straight to the store; each card watches its own entry.
	const setTranslations = useSetAtom(translationsAtom);
	const store = useStore();
	// Seeded from the atom as well as SSR data: a soft navigation back to
	// home carries no initialData, but the timeline is still sitting in
	// feedAtom — opening with skeletons over posts we already hold was the
	// single biggest "the app reloads itself" feeling (audit 2026-09-01).
	const lastScrollRef = useRef(0);
	const [loading, setLoading] = useState(
		!initialData?.posts?.length && feedState.posts.length === 0,
	);
	// New posts announce themselves, they don't jump in: yanking the timeline
	// under someone mid-read is worse than letting them choose when to see
	// them. Held as the actual posts rather than a count so the pill can show
	// who posted, and so the click can fetch exactly what it advertised.
	const [pending, setPending] = useState<PendingPost[]>([]);
	const [refreshing, setRefreshing] = useState(false);
	const refreshingRef = useRef(false);
	/**
	 * Pull-to-refresh. A pull delivers whatever the pill has announced, then
	 * reconciles the top of the timeline silently. Refs, because the handler
	 * is declared long before showNewPosts/fetchFeed exist below.
	 */
	const showNewPostsRef = useRef<() => void>(() => {});
	const fetchFeedRef = useRef<
		((reset: boolean, opts?: { silent?: boolean }) => Promise<unknown>) | null
	>(null);
	// Same order the tab bar offers; swiping left walks toward "newest".
	const TAB_ORDER: readonly FeedTab[] = ["foryou", "following", "newest"];
	const swipeApi = useSwipeTabs<FeedTab>(TAB_ORDER, tab, setFeedTab);
	/** Which way the new timeline should enter: it slides in FROM the
	 *  direction of travel, whether the switch came from a swipe or a tap.
	 *  Refs, not derived-per-render state: the class must SURVIVE later
	 *  re-renders (deriving it stripped the class mid-animation the moment
	 *  anything else re-rendered), and it replays anyway because the tab
	 *  key remounts the container. First load stays on the intro rise. */
	const prevTabRef = useRef<FeedTab>(tab);
	const slideClassRef = useRef("");
	if (prevTabRef.current !== tab) {
		const d =
			TAB_ORDER.indexOf(tab) - TAB_ORDER.indexOf(prevTabRef.current);
		slideClassRef.current =
			d > 0 ? "animate-slide-in-r" : "animate-slide-in-l";
		prevTabRef.current = tab;
	}
	const slideClass = slideClassRef.current;
	const pullApi = usePullToRefresh(async () => {
		if (refreshingRef.current) return;
		showNewPostsRef.current();
		await fetchFeedRef.current?.(true, { silent: true });
	});
	/**
	 * Announced posts, fetched the moment they are announced rather than on
	 * click. The click then has nothing to wait for.
	 */
	const preloadedRef = useRef<Map<string, PostProps>>(new Map());
	/** Pending announce timers, so unmounting mid-beat doesn't set state. */
	const announceTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(
		new Set(),
	);
	/** Posts that have arrived but are not yet offered — the current window. */
	const bufferRef = useRef<PendingPost[]>([]);
	/** The open batching window, if any. One at a time. */
	const windowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Preloads in flight, so a burst can't fetch the same post twice. */
	const inFlightRef = useRef<Set<string>>(new Set());
	/**
	 * Posts prepended by the pill. A `fetchFeed(true)` REPLACES the list with
	 * the ranked page, and the ranker puts a seconds-old post nowhere near the
	 * first ten — so without re-pinning these, the background reconcile would
	 * quietly delete the very posts the click just delivered.
	 */
	const prependedRef = useRef<PostProps[]>([]);
	/**
	 * Posts that arrived during this session (your own, or the "N new posts"
	 * reveal), by id, with their stagger slot. They grow in and wear the
	 * fresh wash; the entry drops once the wash has faded. `grownRef` keeps a
	 * remount (a tab switch inside the window) from growing them twice.
	 * Initial load and pagination never land here.
	 */
	const [freshPosts, setFreshPosts] = useState<Map<string, number>>(
		() => new Map(),
	);
	const grownRef = useRef<Set<string>>(new Set());
	const freshTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(
		new Set(),
	);
	useEffect(() => {
		const timers = freshTimersRef.current;
		return () => {
			for (const timer of timers) clearTimeout(timer);
			timers.clear();
		};
	}, []);
	const markFresh = (ids: string[]) => {
		if (ids.length === 0) return;
		setFreshPosts((prev) => {
			const next = new Map(prev);
			ids.forEach((id, i) => next.set(id, i));
			return next;
		});
		const timer = setTimeout(
			() => {
				freshTimersRef.current.delete(timer);
				setFreshPosts((prev) => {
					const next = new Map(prev);
					for (const id of ids) next.delete(id);
					return next;
				});
			},
			FRESH_GROW.duration +
				FRESH_GROW.stagger * (ids.length - 1) +
				FRESH_GROW.wash,
		);
		freshTimersRef.current.add(timer);
	};
	const me = useAtomValue(userAtom);
	const { getToken } = useAuth();
	const read = useGatewayRead();
	const [isPosting, setIsPosting] = useState(false);
	const { toast } = useToast();

	// First paint gets the orchestrated stagger; after that, new posts
	// (pagination, tab switches, prepends) rise in without queueing delays.
	const introPlayedRef = useRef(false);
	useEffect(() => {
		if (!loading && feedState.posts.length > 0) {
			const timer = setTimeout(() => {
				introPlayedRef.current = true;
			}, 700);
			return () => clearTimeout(timer);
		}
	}, [loading, feedState.posts.length]);

	// Build the runway as soon as page one is on screen, in the background.
	// Deferred past the intro so the fetch never competes with first paint —
	// the reader is still on post one, and by the time they are scrolling
	// there are already several screens beneath them.
	//
	// Depends on posts.length, and that is the whole point: on the seeded path
	// `loading` is already false during the first render, when the atom is
	// still empty. Watching only [loading, mode] meant this ran once, bailed on
	// the empty check, and never ran again — the runway was never built and the
	// feed still paged one screen at a time. The ref keeps it to one burst per
	// tab despite the wider deps.
	const toppedUpForRef = useRef<string | null>(null);
	useEffect(() => {
		if (loading || feedState.posts.length === 0) return;
		if (!wsPrefs.content.autoLoadMore) return;
		if (toppedUpForRef.current === feedState.mode) return;
		if (feedState.posts.length >= wsBufferTarget || !feedState.hasMore) return;
		toppedUpForRef.current = feedState.mode;
		const timer = setTimeout(() => void fillBuffer(false), 600);
		return () => clearTimeout(timer);
	}, [loading, feedState.mode, feedState.posts.length, feedState.hasMore]);

	// Infinite scroll: a sentinel above the "Show more" button auto-loads the
	// next page as it approaches the viewport; the button stays as fallback.
	const loadMoreRef = useRef<HTMLDivElement>(null);
	const fetchingMoreRef = useRef(false);
	// Pagination read through refs, not the atom.
	//
	// `fetchFeed` used to take the cursor from `feedState` in its closure, so
	// two calls in the same tick both sent the SAME cursor and fetched the
	// same page twice. That is why only one page could ever be in flight, and
	// why the buffer could never be filled ahead of the reader. These are
	// written the moment a response lands, so pages can be chained.
	const cursorRef = useRef<string | null>(null);
	const hasMoreRef = useRef(true);
	const postCountRef = useRef(0);
	const [isFetchingMore, setIsFetchingMore] = useState(false);
	/**
	 * Keep a deep runway of posts loaded ahead of the reader.
	 *
	 * One page (10 posts) per trigger meant the buffer was only ever about a
	 * screen deep, so a fast scroll caught up with the request and the reader
	 * watched skeletons. This fills to BUFFER_TARGET instead, chaining pages
	 * until the runway is deep enough or the feed runs out.
	 *
	 * `visible` is false for the background top-up: no spinner, because the
	 * reader did not ask for anything and is nowhere near the end.
	 */
	const fillBuffer = async (visible: boolean) => {
		if (fetchingMoreRef.current) return;
		fetchingMoreRef.current = true;
		if (visible) setIsFetchingMore(true);
		try {
			let pages = 0;
			while (
				hasMoreRef.current &&
				postCountRef.current < wsBufferTarget &&
				pages < (wsLight ? 1 : MAX_CHAINED_PAGES)
			) {
				await fetchFeed();
				pages++;
			}
			// Reached the sentinel with the runway already full: still owe them
			// one more page, or scrolling would simply stop.
			if (visible && pages === 0 && hasMoreRef.current) {
				await fetchFeed();
			}
		} finally {
			fetchingMoreRef.current = false;
			if (visible) setIsFetchingMore(false);
		}
	};
	const loadMore = () => fillBuffer(true);

	useEffect(() => {
		const node = loadMoreRef.current;
		// Owner setting: endless scroll can be turned off, and then the
		// Show more button below is the only way on.
		if (!node || !wsPrefs.content.autoLoadMore) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0].isIntersecting) loadMore();
			},
			// Start loading roughly THREE screens before the end, not one.
			// 600px was about a screen, which on a fast scroll means the
			// reader arrives at the bottom at the same moment the request
			// does — they see the spinner every time. Fetching this far ahead
			// costs one extra page of posts and hides the seam completely.
			// Three screens out on a tall phone. Paired with BUFFER_TARGET the
			// request is normally already answered by the time this fires.
			// How far ahead we fetch is the data setting: Fewer pulls one
			// screen ahead instead of three.
			{ rootMargin: wsLight ? "1200px 0px" : "3600px 0px" },
		);
		observer.observe(node);
		return () => observer.disconnect();
	});

	// Translate in the background whenever posts are present and untranslated
	// — a fresh page, a restored timeline, or the reader turning the
	// preference on mid-scroll. Keyed on posts rather than on the fetch, so a
	// feed rehydrated from feedAtom (no network call) still gets translated.
	// Not awaited: the feed paints immediately and each result lands in the
	// atom as it arrives. prefetchTranslations dedupes against what's already
	// known and what's already in flight.
	useEffect(() => {
		if (!autoTranslate || feedState.posts.length === 0) return;
		// Results batch into one write per frame, not one per post.
		let pending: Record<string, TranslationEntry> = {};
		let raf = 0;
		const flush = () => {
			raf = 0;
			const batch = pending;
			pending = {};
			setTranslations((prev) => {
				let next: Record<string, TranslationEntry> | null = null;
				for (const id in batch) {
					if (prev[id]) continue;
					next ??= { ...prev };
					next[id] = batch[id];
				}
				return next ?? prev;
			});
		};
		void prefetchTranslations(
			feedState.posts,
			(id) => Boolean(store.get(translationsAtom)[id] || pending[id]),
			(id, entry) => {
				pending[id] = entry;
				if (!raf) raf = requestAnimationFrame(flush);
			},
		);
	}, [autoTranslate, feedState.posts, setTranslations, store]);

	// Persist the top of the For-You timeline as the next session's first
	// paint — but OFF the interaction path. localStorage.setItem is
	// synchronous main-thread I/O, and this used to run on every posts
	// change: each pagination, each prepend, each silent revalidate — the
	// runway prefetch fired it several times in the first seconds, exactly
	// when the phone is busiest. Now: skipped when the top of the timeline
	// has not actually changed, debounced, and written in idle time. One
	// flush on pagehide catches whatever the debounce was still holding.
	const snapshotSigRef = useRef("");
	const snapshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(() => {
		if (!me?._id || feedState.mode !== "foryou" || feedState.posts.length === 0)
			return;
		const sig = feedState.posts
			.slice(0, 15)
			.map((p) => p.id)
			.join(",");
		if (sig === snapshotSigRef.current) return;
		if (snapshotTimerRef.current) clearTimeout(snapshotTimerRef.current);
		const posts = feedState.posts;
		const uid = String(me._id);
		snapshotTimerRef.current = setTimeout(() => {
			const write = () => {
				snapshotSigRef.current = sig;
				saveFeedSnapshot(uid, posts);
			};
			if ("requestIdleCallback" in window) {
				(window as any).requestIdleCallback(write, { timeout: 2000 });
			} else {
				write();
			}
		}, 3000);
		return () => {
			if (snapshotTimerRef.current) clearTimeout(snapshotTimerRef.current);
		};
	}, [feedState.posts, feedState.mode, me?._id]);

	// The debounce must not eat the final state of a closing tab.
	useEffect(() => {
		const flush = () => {
			if (me?._id && feedState.mode === "foryou" && feedState.posts.length > 0) {
				saveFeedSnapshot(String(me._id), feedState.posts);
			}
		};
		window.addEventListener("pagehide", flush);
		return () => window.removeEventListener("pagehide", flush);
	}, [feedState.posts, feedState.mode, me?._id]);

	// Both tabs are now server queries, so what came back IS what to show —
	// minus anything with no body at all, which would paint a card of chrome
	// around nothing. This used to filter the For-You page by
	// `followingIdsAtom`, which only fills as you press Follow in the current
	// session, so Following was empty after every reload however many people
	// you followed.
	// Until the mount effect moves the seed into the atom (and on the server,
	// where effects never run), render straight from it — this line is what
	// puts real posts in the streamed HTML.
	// The atom is still the source of truth; the refs mirror it.
	cursorRef.current = feedState.cursor;
	hasMoreRef.current = feedState.hasMore;
	postCountRef.current = feedState.posts.length;

	const basePosts =
		feedState.posts.length === 0 && initialRef.current && tab === "foryou"
			? initialRef.current.posts
			: feedState.posts;
	// Owner setting: hide plain reshares but keep quotes, which carry the
	// resharer's own words (a plain repost is repostOf with empty content).
	const visiblePosts = basePosts.filter(
		(p) =>
			hasRenderableBody(p) &&
			(wsPrefs.content.showReposts ||
				!(p.repostOf && !p.content?.trim())),
	);

	useEffect(() => {
		// Disable browser's automatic scroll restoration to handle it manually
		if (typeof window !== "undefined") {
			window.history.scrollRestoration = "manual";
		}

		// Record the position AS the reader scrolls, not at unmount: in App
		// Router transitions the cleanup can run after the scroller has
		// already been swapped or reset, so the unmount read said 0 and the
		// feed "forgot where you were" on every open-a-post-and-return
		// (owner report 2026-09-01). A passive listener into a ref costs
		// nothing per frame; unmount just persists the last honest value.
		const scroller = mainScroller();
		const onScroll = () => {
			// Only trust a reading taken while home is the URL. Now that the
			// scroller PERSISTS across the (main) group, the navigation's own
			// scroll-to-top fires one last event on this same listener — with
			// the URL already flipped to the destination — and used to clobber
			// the saved position with 0 right before unmount.
			if (window.location.pathname !== "/") return;
			lastScrollRef.current = mainScrollTop();
		};
		scroller.addEventListener?.("scroll", onScroll, { passive: true });

		// Cached posts only stand in for a fetch if they are THIS tab's posts.
		if (feedState.posts.length > 0 && feedState.mode === tab) {
			setLoading(false);
			// Restore once the DOM has real height — a single early attempt
			// landed short while images were still reserving space.
			if (feedState.scrollPosition > 0) {
				const target = feedState.scrollPosition;
				setTimeout(() => mainScroller().scrollTo(0, target), 10);
				setTimeout(() => {
					if (Math.abs(mainScrollTop() - target) > 40) {
						mainScroller().scrollTo(0, target);
					}
				}, 150);
			}
		} else if (initialRef.current && tab === "foryou") {
			// The server already fetched page one and it rendered in the
			// streamed HTML. Move it into the atom so pagination, the pill and
			// tab switches build on it — and ask the network for nothing.
			const seed = initialRef.current;
			setFeedState((prev) => ({
				...prev,
				posts: seed.posts,
				cursor: seed.cursor,
				hasMore: seed.hasMore,
				mode: "foryou",
			}));
			setLoading(false);
		} else {
			// Fresh page load (the atom is memory-only): paint the last-known
			// snapshot immediately and revalidate silently underneath, instead
			// of holding the reader on a skeleton for the whole round trip.
			// This is what makes a refresh mid-background-load feel instant —
			// whatever we last had is on screen before the network is asked
			// for anything.
			//
			// For-You only, deliberately: that timeline is ranked, so a
			// slightly stale version is still a reasonable answer. Following
			// and Newest are chronological, where showing yesterday's order
			// under a heading that promises recency is a lie, not a cache.
			const snapshot =
				tab === "foryou" && me?._id
					? loadFeedSnapshot(String(me._id))
					: null;
			if (snapshot) {
				setFeedState((prev) => ({
					...prev,
					posts: snapshot,
					cursor: null,
					hasMore: true,
					mode: tab,
				}));
				setLoading(false);
				void fetchFeed(true, { silent: true });
			} else {
				fetchFeed();
			}
		}

		// Save scroll position on unmount — from the ref the listener kept
		// honest, never from a live read of a possibly-reset scroller.
		return () => {
			scroller.removeEventListener?.("scroll", onScroll);
			if (typeof window !== "undefined") {
				window.history.scrollRestoration = "auto";
				setFeedState((prev) => ({
					...prev,
					scrollPosition: lastScrollRef.current,
				}));
			}
		};
	}, []);

	// Switching tab switches the QUERY, so it has to refetch. Skipped on the
	// first run — the mount effect above already decided whether to fetch.
	const loadedTabRef = useRef(tab);
	useEffect(() => {
		if (loadedTabRef.current === tab) return;
		loadedTabRef.current = tab;
		// The seed was For-You page one; under any other tab it is a lie.
		initialRef.current = null;
		toppedUpForRef.current = null;
		// Posts pinned by the pill belong to the tab they were fetched for —
		// and so does anything still waiting in the batching window.
		prependedRef.current = [];
		bufferRef.current = [];
		setPending([]);
		setFeedState((prev) => ({ ...prev, posts: [], cursor: null, mode: tab }));
		void fetchFeed(true);
	}, [tab]);

	useFeedEvents((event, data) => {
		if (event !== "post") return;
		// Your own post already appears optimistically.
		if (data.author && me?._id && String(data.author) === String(me._id))
			return;
		// A community post belongs to its community page — the gateway's home
		// feed query filters `community: null`, so counting one here would
		// promise a post the timeline is never allowed to show.
		if (data.community) return;

		const postId = data.postId ? String(data.postId) : "";
		const username = data.username ? String(data.username) : "";
		// Warm the shared handle cache now, so the face is resolved by the time
		// the pill paints. A burst of posts costs one batched request.
		if (username) requestHandle(username);

		if (!postId) return;

		// Buffer it. Nothing is announced on arrival any more — the window
		// below decides when, and the reader is not interrupted before then.
		if (!bufferRef.current.some((p) => p.postId === postId)) {
			bufferRef.current.push({
				postId,
				author: String(data.author ?? ""),
				username,
			});
		}

		// Preload during the window, capped. Uncapped, a busy two minutes is
		// one request per post arriving platform-wide — the exact load this
		// window exists to avoid. The pill only ever claims MAX_PENDING_FETCH
		// posts, so fetching past that buys nothing.
		if (
			!preloadedRef.current.has(postId) &&
			!inFlightRef.current.has(postId) &&
			inFlightRef.current.size + preloadedRef.current.size < MAX_PENDING_FETCH
		) {
			inFlightRef.current.add(postId);
			void read(`/api/posts/${postId}`)
				.then((result) => {
					if (!result.success || !result.data) return;
					preloadedRef.current.set(postId, mapApiPost(result.data));
					while (preloadedRef.current.size > MAX_PRELOADED) {
						const oldest = preloadedRef.current.keys().next().value;
						if (oldest === undefined) break;
						preloadedRef.current.delete(oldest);
					}
				})
				.catch(() => {})
				.finally(() => inFlightRef.current.delete(postId));
		}

		// One window timer for the whole burst, opened by the first post and
		// not restarted by the rest — so a steady stream of posts still
		// surfaces every PILL_DELAY_MS rather than never (a debounce that
		// resets on each arrival would starve on a busy platform).
		if (windowTimerRef.current) return;
		const timer = setTimeout(() => {
			announceTimersRef.current.delete(timer);
			windowTimerRef.current = null;
			// Announce only what is actually in hand. The pill promises a post
			// that opens instantly, and one still in flight cannot keep that
			// promise — it stays buffered and goes out with the next window,
			// which the next arrival opens. Anything neither loaded nor still
			// loading is dropped on purpose: a preload that failed usually
			// means deleted, or an author who has since blocked you, and the
			// post arrives through normal pagination if it does still exist.
			const buffered = bufferRef.current;
			const ready = buffered.filter((p) => preloadedRef.current.has(p.postId));
			bufferRef.current = buffered.filter(
				(p) => !preloadedRef.current.has(p.postId) && inFlightRef.current.has(p.postId),
			);
			if (ready.length === 0) return;
			setPending((prev) => {
				const seen = new Set(prev.map((p) => p.postId));
				const fresh = ready.filter((p) => !seen.has(p.postId));
				return fresh.length === 0 ? prev : [...prev, ...fresh];
			});
		}, PILL_DELAY_MS);
		windowTimerRef.current = timer;
		announceTimersRef.current.add(timer);
	});

	// A timer that fires after unmount would set state on a dead component.
	useEffect(() => {
		const timers = announceTimersRef.current;
		const buffer = bufferRef;
		const openWindow = windowTimerRef;
		return () => {
			for (const timer of timers) clearTimeout(timer);
			timers.clear();
			openWindow.current = null;
			buffer.current = [];
		};
	}, []);

	// The shared handle cache resolves asynchronously (one batched request for a
	// burst of posts), so the pill has to re-render when an answer lands. The
	// snapshot is a newline-joined string — a value React can compare, unlike a
	// fresh array — which is why a resolution elsewhere on the page costs a
	// string compare and no render here. Same pattern as `Mention`.
	const pendingAvatars = useSyncExternalStore(
		subscribeMentions,
		() =>
			pending
				.map((p) => (p.username ? (peekHandle(p.username)?.avatar ?? "") : ""))
				.join("\n"),
		() => "",
	);

	// One face per person, in the order they posted — five posts from one
	// account is one avatar, not five. Unresolved handles carry an empty src and
	// fall through to SafeAvatar's DEFAULT_AVATAR rather than holding the pill
	// back until the lookup returns.
	const resolved = pendingAvatars.split("\n");
	const faces: { key: string; avatar: string }[] = [];
	const seenAuthors = new Set<string>();
	for (let i = 0; i < pending.length; i++) {
		const key =
			pending[i].username || pending[i].author || pending[i].postId;
		if (!key || seenAuthors.has(key)) continue;
		seenAuthors.add(key);
		faces.push({ key, avatar: resolved[i] ?? "" });
	}

	/*
	 * The "N new posts" note rides the Pulse (owner 2026-12-03, prototype
	 * port): the one pill at the top of the column, shared with every toast
	 * and the notification island, so a receipt and this note morph into
	 * each other instead of stacking. Same contents as the old sticky pill
	 * (who posted, the count rolling, the spinner while it loads), same tap.
	 * It is a "state": it stays while posts wait and steps aside for a
	 * one-off receipt, then comes back.
	 */
	const { show: showPulse, clear: clearPulse } = usePulse();
	const pendingCount = pending.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: faces derive from pendingAvatars + pending
	useEffect(() => {
		if (pendingCount === 0) {
			clearPulse(NEW_POSTS_PULSE);
			return;
		}
		const label = `${pendingCount} ${
			pendingCount === 1 ? t("feed.newPosts.one") : t("feed.newPosts")
		}`;
		showPulse(
			{
				key: NEW_POSTS_PULSE,
				text: refreshing ? t("feed.newPosts.loading") : label,
				onPress: () => showNewPostsRef.current(),
				busy: refreshing,
				// Prototype `pulseNewPosts` (owner 2026-12-03, Round 2): the
				// faces stacked first, the bold count, the up arrow last.
				lead:
					refreshing || faces.length > 0 ? (
						<span className="flex items-center pl-1">
							{refreshing ? (
								<span
									aria-hidden
									className="ml-2 h-[14px] w-[14px] rounded-pill border-2 border-hairline border-t-gold animate-spin"
								/>
							) : (
								<>
									{faces.slice(0, MAX_FACES).map((face) => (
										<span
											key={face.key}
											className="relative -ml-2 h-7 w-7 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-surface first:ml-0"
										>
											<SafeAvatar src={face.avatar} />
										</span>
									))}
									{/* min-w, not a fixed w, so "+12" cannot spill out of
									    its circle. */}
									{faces.length > MAX_FACES && (
										<span className="relative -ml-2 flex h-7 min-w-7 shrink-0 items-center justify-center rounded-pill bg-raised px-1.5 text-[calc(11px*var(--ws-fs))] font-semibold tabular-nums text-primary ring-2 ring-surface">
											+{faces.length - MAX_FACES}
										</span>
									)}
								</>
							)}
						</span>
					) : undefined,
				// Other people posting rolls the number; nothing pops.
				content: refreshing ? (
					t("feed.newPosts.loading")
				) : (
					<span className="flex items-center gap-2">
						<span className="font-semibold tabular-nums">
							<span className="relative inline-flex">
								<AnimatePresence mode="popLayout" initial={false}>
									<motion.span key={pendingCount} {...swap} className="inline-block">
										{pendingCount}
									</motion.span>
								</AnimatePresence>
							</span>{" "}
							{pendingCount === 1 ? t("feed.newPosts.one") : t("feed.newPosts")}
						</span>
						<ArrowUp className="h-[15px] w-[15px] shrink-0 text-primary" />
					</span>
				),
			},
			"state",
		);
	}, [pendingCount, pendingAvatars, refreshing, t, showPulse, clearPulse]);
	useEffect(() => () => clearPulse(NEW_POSTS_PULSE), [clearPulse]);

	const fetchFeed = async (
		reset = false,
		opts?: { silent?: boolean; retried?: boolean },
	) => {
		// A silent reset revalidates behind an already-painted snapshot —
		// flipping to the skeleton would throw away exactly what the snapshot
		// bought.
		if (reset && !opts?.silent) {
			setLoading(true);
		}

		try {
			const currentCursor = reset ? null : cursorRef.current;
			// The tab IS the query. Passing it was the missing half of the
			// Following tab: the gateway has a chronological following page
			// built on the server's own follow list, and this client never
			// asked for it — it filtered the ranked For-You page client-side
			// instead, against an atom that only fills as you click Follow and
			// is empty after every reload.
			// Direct browser → gateway. This used to be a server action, which
			// meant browser → Next → gateway → Atlas, AND Next runs a client's
			// actions one at a time — so every pagination queued behind
			// whatever else the page was doing. This is the single change the
			// fetch audit called for on the hottest path; the SSR seed still
			// fetches server-side, where the extra hop does not exist.
			const token = await getToken();
			const locale = localeParam();
			const result = await axios
				.get(`${API_URL}/api/feed`, {
					params: {
						limit: FEED_PAGE_SIZE,
						mode: tab,
						...(currentCursor ? { cursor: currentCursor } : {}),
						...(locale ? { locale } : {}),
					},
					headers: { Authorization: `Bearer ${token}` },
				})
				.then((r) => ({
					success: true as const,
					data: r.data,
					message: undefined as string | undefined,
				}))
				.catch((err) => ({
					success: false as const,
					data: undefined as any,
					message:
						err?.response?.data?.message ??
						(err?.response?.status === 429
							? "Too many requests — give it a moment"
							: undefined),
				}));

			if (result.success && result.data) {
				const apiPosts = result.data.posts;
				// Written before setState so a chained call sees them now
				// rather than one render later.
				const nextCursor = result.data.nextCursor ?? null;
				const more = Boolean(result.data.hasMore);
				cursorRef.current = nextCursor;
				hasMoreRef.current = more;
				postCountRef.current += apiPosts.length;
				const mappedPosts: PostProps[] = apiPosts.map(mapApiPost);

				setFeedState((prev) => ({
					...prev,
					posts: mergeById(
						reset
							? // Re-pin what the pill delivered. The ranked page will not
								// contain a post published seconds ago, so a bare reset
								// would drop it straight back out of the timeline.
								[...prependedRef.current, ...mappedPosts]
							: [...prev.posts, ...mappedPosts],
					),
					cursor: nextCursor,
					hasMore: more,
					mode: tab,
				}));
			} else if (!opts?.silent) {
				// One quiet retry before saying anything. The gateway sleeps
				// when idle and takes tens of seconds to wake, so the first
				// request after a quiet spell fails routinely — and telling
				// someone the feed is broken when it is merely waking up is
				// both wrong and the thing they see most often. Only the
				// foreground path retries; a background refresh already has a
				// timeline on screen and can wait for the next one.
				if (!opts?.retried) {
					await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
					return fetchFeed(reset, { ...opts, retried: true });
				}
				if (result.message) toast(result.message, { type: "error" });
			}
		} catch (error) {
			console.error("Failed to fetch feed:", error);
			// A background refresh that fails must stay silent: the reader
			// already has a usable timeline on screen, and a toast about a
			// request they never asked for reads as the app breaking. The
			// foreground path still reports, because there it IS the answer.
			if (!opts?.silent && !opts?.retried) {
				await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
				return fetchFeed(reset, { ...opts, retried: true });
			}
			if (!opts?.silent) toast("Failed to load feed", { type: "error" });
		} finally {
			setLoading(false);
		}
	};

	/**
	 * Actually load what the pill advertised.
	 *
	 * A plain `fetchFeed(true)` is not enough, and that is why this used to read
	 * as "it just scrolls back up": `GET /api/feed` page 1 is the *ranked* feed,
	 * and the ranker scores a post as
	 * `(0.1 + ln(1 + likes + 2·replies + 3·reposts)) × exp(−ageHours/24) × …`.
	 * A seconds-old post has no engagement, so it sits at the 0.1 floor while
	 * anything from the last day with a couple of likes scores an order of
	 * magnitude higher — the announced post is at the *bottom* of the ranking,
	 * never in the top ten the refresh returns. The reader got the same ten
	 * posts back, and the only visible effect was the scroll.
	 *
	 * So the announced posts are fetched by id and prepended, which is
	 * independent of ranking, while the page refresh runs alongside to bring the
	 * rest of the timeline (and its counts) up to date.
	 */
	/** Put posts on top, and remember them so a reset cannot drop them. */
	const prependPosts = (fresh: PostProps[]) => {
		if (fresh.length === 0) return;
		// Only what is new to the list grows in; a post already on screen
		// stays where it is.
		const onScreen = new Set(feedState.posts.map((p) => p.id));
		markFresh(fresh.filter((p) => !onScreen.has(p.id)).map((p) => p.id));
		prependedRef.current = mergeById([
			...fresh,
			...prependedRef.current,
		]).slice(0, MAX_PENDING_FETCH);
		setFeedState((prev) => ({
			...prev,
			posts: mergeById([...fresh, ...prev.posts]),
		}));
	};

	const showNewPosts = () => {
		if (refreshingRef.current) return;
		haptic(8);

		// Snapshot: anything that arrives while this runs stays pending, so the
		// pill re-appears for it.
		const claimed = pending.slice(-MAX_PENDING_FETCH);
		const ready = claimed.filter((p) => preloadedRef.current.has(p.postId));
		const missing = claimed.filter((p) => !preloadedRef.current.has(p.postId));

		// ── Synchronous: everything the preload already has goes in NOW ──
		// No await before this point, so the posts are on screen in the same
		// frame as the click rather than after a round trip.
		prependPosts(
			ready
				.map((p) => preloadedRef.current.get(p.postId))
				.filter((post): post is PostProps => Boolean(post))
				.reverse(),
		);
		// The pill clears NOW, all of it. Keeping the un-preloaded ones up with
		// a spinner was honest but felt broken: you tap "5 new posts" and the
		// thing you tapped is still sitting there loading. Whatever the
		// preload missed lands underneath a moment later instead.
		setPending([]);
		mainScroller().scrollTo({ top: 0, behavior: "smooth" });

		// ── Background: whatever the preload missed, plus a reconcile ──
		void (async () => {
			refreshingRef.current = true;
			setRefreshing(true);
			try {
				// Silent: the posts the reader asked for are already on screen.
				// A non-silent reset here flipped the whole timeline back to
				// skeletons for the length of a round trip — blanking the very
				// thing the tap just delivered.
				const [, announced] = await Promise.all([
					fetchFeed(true, { silent: true }),
					Promise.all(missing.map((p) => read(`/api/posts/${p.postId}`))),
				]);

				const late: PostProps[] = [];
				for (const result of announced) {
					// A 404 here is legitimate — deleted, or from someone who has
					// blocked you since. Skipping it is the point of asking.
					if (result.success && result.data) late.push(mapApiPost(result.data));
				}
				prependPosts(late.reverse());
			} finally {
				refreshingRef.current = false;
				setRefreshing(false);
			}
		})();
	};

	const handlePostStart = () => {
		setIsPosting(true);
	};

	const handlePostSuccess = async (newPost: any) => {
		if (newPost) {
			const mappedPost: PostProps = {
				id: newPost._id,
				author: {
					id: newPost.author._id,
					name:
						newPost.author.firstName && newPost.author.lastName
							? `${newPost.author.firstName} ${newPost.author.lastName}`
							: newPost.author.username,
					username: newPost.author.username,
					avatar: newPost.author.avatar || DEFAULT_AVATAR,
					isVerified: newPost.author.isVerified,
					verification: newPost.author.verification,
				},
				content: newPost.content,
				timestamp: "Just now",
				// Real instant, so your own post ages like everyone else's instead
				// of reading "Just now" for as long as the tab stays open.
				createdAt: new Date().toISOString(),
				images: newPost.images,
				videos: newPost.videos,
				stats: newPost.stats || { replies: 0, reposts: 0, likes: 0, views: 0 },
				isLiked: false,
				isBookmarked: false,
			};

			setFeedState((prev) => ({
				...prev,
				posts: [
					mappedPost,
					...prev.posts.filter((p) => p.id !== mappedPost.id),
				],
			}));
			markFresh([mappedPost.id]);

			// The feed prepends the new post, but the profile keeps its own
			// cached tab lists. Without this, posting and then opening your
			// profile showed a list that did not include what you just wrote.
			if (newPost.author?.userId) {
				invalidatePrefix(cacheKeys.userPostsAll(newPost.author.userId));
			}
			if (newPost.author?.username) {
				invalidate(cacheKeys.profile(newPost.author.username));
			}

			setIsPosting(false);
		} else {
			// Keep isPosting true while fetching. Silent: the composer's own
			// spinner already says work is happening, so the timeline should
			// stay readable rather than collapse into skeletons behind it.
			await fetchFeed(true, { silent: true });
			setIsPosting(false);
		}
	};

	// "Posted · Undo" (owner 2026-12-03, prototype port): the composer
	// deletes the post through the same delete action as the post menu;
	// the timeline just lets go of the row it prepended.
	const handlePostUndone = (id: string) => {
		setFeedState((prev) => ({
			...prev,
			posts: prev.posts.filter((p) => p.id !== id),
		}));
	};

	fetchFeedRef.current = fetchFeed as never;
	showNewPostsRef.current = showNewPosts;

	return (
		<div
			className="w-full min-w-0 pb-nav md:pb-20"
			onTouchStart={(e) => {
				pullApi.handlers.onTouchStart(e);
				swipeApi.handlers.onTouchStart(e);
			}}
			onTouchMove={(e) => {
				pullApi.handlers.onTouchMove(e);
				swipeApi.handlers.onTouchMove(e);
			}}
			onTouchEnd={() => {
				pullApi.handlers.onTouchEnd();
				swipeApi.handlers.onTouchEnd();
			}}
		>
			{/* The owned pull-to-refresh: a spacer that grows with the finger,
			    a ring that turns toward the trigger and spins while the
			    refresh runs. Height-only, so the feed slides down under it. */}
			<div
				aria-hidden={pullApi.pull === 0}
				className="flex items-end justify-center overflow-hidden"
				style={{
					height: pullApi.pull,
					transition:
						pullApi.pull === 0 || pullApi.refreshing
							? "height 200ms var(--ws-ease)"
							: "none",
				}}
			>
				<span
					// animate-spin, not an inline ws-spin: spinners are exempt
					// from reduced motion (the spin is the information), and an
					// inline animation cannot be exempted from the flatten.
					className={`mb-2.5 inline-block h-6 w-6 rounded-pill border-2 border-hairline border-t-gold${pullApi.refreshing ? " animate-spin" : ""}`}
					style={{
						transform: `rotate(${pullApi.pull * 2.6}deg)`,
						opacity: Math.min(1, pullApi.pull / 40),
					}}
					role={pullApi.refreshing ? "status" : undefined}
					aria-label={pullApi.refreshing ? "Refreshing" : undefined}
				/>
			</div>
			{/* New posts announce themselves; the reader decides when to jump.
			    The note is drawn by the Pulse now (see the effect beside
			    `faces`), not a sticky pill under the tabs. */}

			{/* No live strip above the composer any more (owner 2026-12-03,
			    prototype port, Round 2): a live room announces itself as a
			    Pulse pop-up instead (`LivePulse`, root layout), which taps
			    open into a card with Join. SpaceLiveBar.tsx is kept. */}

			{/* A normal feed row, not a card (owner ruling 2026-08-26): the
			    card-depth gradient + inset margins made the composer the
			    loudest thing on the page. Same page ground and hairline rhythm
			    as the posts below it. */}
			<div
				className="animate-rise"
				style={{ animationDelay: "60ms" }}
			>
				<PostComposer
					onPostStart={handlePostStart}
					onPostSuccess={handlePostSuccess}
					onPostUndone={handlePostUndone}
				/>
			</div>

			{/* Keyed by tab so switching timelines replays the rise (no stagger).
			    The swipe hint translates this container, so the drag moves the
			    timeline itself, not the composer above it. */}
			<div key={tab} ref={swipeApi.bindContentRef} className={`pt-1 ${slideClass}`}>
				{isPosting && <PostSkeleton />}
				{visiblePosts.map((post, index) => (
					<ImpressionSensor
						key={post.id}
						meta={{
							post: post.id,
							author: post.author.id,
							surface: tab === "following" ? "feed_following" : "feed_foryou",
							position: index,
							mediaType: post.live
								? "live"
								: post.videos?.length
									? "video"
									: post.images?.length
										? "image"
										: "text",
							cursorDepth: Math.floor(index / 10),
							promoted: post.promoted,
						}}
						// Cards now (WorldStreet DS redesign, 2026-12-02): each
						// post is its own rounded block and PostCard pads the
						// 8px between them, so no rule under each row.
						// A post that arrived this session grows in instead of
						// rising, and never picks the rise up later (adding the
						// class after the wash would replay it).
						className={
							freshPosts.has(post.id) || grownRef.current.has(post.id)
								? undefined
								: "animate-rise"
						}
						style={{
							animationDelay: introPlayedRef.current
								? "0ms"
								: `${Math.min(160 + index * 60, 520)}ms`,
						}}
					>
						<FreshGrow
							order={
								freshPosts.has(post.id) && !grownRef.current.has(post.id)
									? freshPosts.get(post.id)
									: undefined
							}
							onGrown={() => grownRef.current.add(post.id)}
						>
							<PostCard post={post} fresh={freshPosts.has(post.id)} />
						</FreshGrow>
					</ImpressionSensor>
				))}

				{loading && (
					<div className="flex flex-col">
						{[...Array(5)].map((_, i) => (
							<PostSkeleton key={i} hasMedia={i % 2 !== 0} />
						))}
					</div>
				)}

				{!loading &&
					visiblePosts.length === 0 &&
					(tab === "following" ? (
						<EmptyState
							icon={UserPlus}
							title={t("feed.following.empty.title")}
							caption={t("feed.following.empty.caption")}
						/>
					) : (
						<EmptyState
							icon={Plus}
							title={t("feed.empty.title")}
							caption={t("feed.empty.caption")}
							action={{
								label: t("feed.empty.action"),
								onClick: () =>
									document
										.querySelector<HTMLTextAreaElement>("#post-composer-input")
										?.focus(),
							}}
						/>
					))}

				{feedState.hasMore && !loading && tab === "foryou" && feedState.posts.length > 0 && (
					<div ref={loadMoreRef} className="flex justify-center py-8">
						{isFetchingMore ? (
							<span className="h-10 flex items-center gap-2 font-sans text-[calc(14px*var(--ws-fs))] text-muted">
								<span className="w-4 h-4 rounded-full border-2 border-raised border-t-brand animate-spin" />
								{t("feed.loading")}
							</span>
						) : (
							<motion.button
								{...press}
								type="button"
								onClick={loadMore}
								className="h-10 px-5 rounded-pill border border-hairline bg-primary/5 hover:bg-primary/10 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors cursor-pointer"
							>
								{t("feed.loadmore")}
							</motion.button>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
