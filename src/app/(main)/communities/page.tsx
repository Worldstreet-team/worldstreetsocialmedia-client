"use client";

import { HeaderIconButton, MobileHeader } from "@/components/layout/MobileHeader";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Compass as CompassIcon, House, MagnifyingGlass, Plus } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useAtom, useSetAtom } from "jotai";
import { Compass, UsersRound } from "@/components/ui/icons";

import { PostCard, type PostProps } from "@/components/feed/PostCard";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast/ToastContext";
import CreateCommunitySheet from "@/components/community/CreateCommunitySheet";
import {
	MyCommunitiesRail,
	type RailCommunity,
} from "@/components/community/MyCommunitiesRail";
import {
	DiscoverRow,
	type DiscoverCommunity,
} from "@/components/community/DiscoverRow";
import {
	createCommunityAction,
	getCommunitiesAction,
	getCommunityHomeAction,
	toggleCommunityAction,
} from "@/lib/community.actions";
import { resolveCategoryLabel } from "@/lib/categories";
import { press, swap } from "@/lib/motion-presets";
import { sendFormDirect } from "@/lib/upload-direct";
import { mapApiPost as mapPost } from "@/lib/post-mapper";
import {
	communityDirAtom,
	communityDirFetchedAtAtom,
	communityDirLoadedAtom,
	communityHomeAtom,
	communityHomeFetchedAtAtom,
} from "@/store/communities.atom";
import { useT } from "@/i18n/client";

type Tab = "home" | "explore";

/** One easing for the lists breathing when a refresh lands. */
const LIST_TRANSITION = { duration: 0.26, ease: [0.2, 0, 0, 1] as const };

/**
 * Communities.
 *
 * Home is a feed, not a list: the communities you belong to as art tiles, then
 * one timeline aggregating everything posted across all of them, each post
 * stamped with where it came from. Explore is the directory.
 *
 * The old page was only ever the directory, which is why joining led nowhere.
 */
export default function CommunitiesPage() {
	const t = useT();
	const router = useRouter();
	const { toast } = useToast();

	// ?tab=explore lands on discovery (the feed bar's + links here).
	const params = useSearchParams();
	const [tab, setTab] = useState<Tab>(params.get("tab") === "explore" ? "explore" : "home");
	const [creating, setCreating] = useState(false);
	const [busy, setBusy] = useState(false);
	const [query, setQuery] = useState("");
	const [cat, setCat] = useState<string | null>(null);

	// Both halves are cached app-wide (stale-while-revalidate): a revisit
	// paints the last result immediately and refreshes quietly underneath.
	// Skeletons only on the genuinely first visit of a session.
	const reduced = useReducedMotionConfig();
	const [home, setHome] = useAtom(communityHomeAtom);
	const setHomeFetchedAt = useSetAtom(communityHomeFetchedAtAtom);
	const [rows, setRows] = useAtom(communityDirAtom);
	const [dirLoaded, setDirLoaded] = useAtom(communityDirLoadedAtom);
	const setDirFetchedAt = useSetAtom(communityDirFetchedAtAtom);

	const mine: RailCommunity[] = home?.mine ?? [];
	const posts: PostProps[] = home?.posts ?? [];
	const cursor = home?.cursor ?? null;
	const hasMore = home?.hasMore ?? false;

	const [homeLoading, setHomeLoading] = useState(home === null);
	const [loadingMore, setLoadingMore] = useState(false);
	const [dirLoading, setDirLoading] = useState(!dirLoaded);

	const loadHome = useCallback(async () => {
		const res = await getCommunityHomeAction(null);
		if (res.success) {
			setHome({
				mine: res.communities,
				posts: res.posts.map(mapPost),
				cursor: res.nextCursor ?? null,
				hasMore: Boolean(res.hasMore),
				popular: res.popular,
			});
			setHomeFetchedAt(Date.now());
		}
		setHomeLoading(false);
	}, [setHome, setHomeFetchedAt]);

	const loadDirectory = useCallback(async () => {
		const res = await getCommunitiesAction();
		if (res.success) {
			setRows(res.communities);
			setDirLoaded(true);
			setDirFetchedAt(Date.now());
		}
		setDirLoading(false);
	}, [setRows, setDirLoaded, setDirFetchedAt]);

	// Always revalidate on mount — quietly when the cache is warm; the
	// loading flags above decide whether a skeleton fronts the fetch.
	useEffect(() => {
		void loadHome();
		void loadDirectory();
	}, [loadHome, loadDirectory]);

	const loadMore = useCallback(async () => {
		if (loadingMore || !hasMore || !cursor) return;
		setLoadingMore(true);
		const res = await getCommunityHomeAction(cursor);
		if (res.success) {
			setHome((prev) =>
				prev
					? {
							...prev,
							posts: [...prev.posts, ...res.posts.map(mapPost)],
							cursor: res.nextCursor ?? null,
							hasMore: Boolean(res.hasMore),
						}
					: prev,
			);
		}
		setLoadingMore(false);
	}, [loadingMore, hasMore, cursor, setHome]);

	const sentinel = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = sentinel.current;
		if (!node || !hasMore || tab !== "home") return;
		const io = new IntersectionObserver(
			(entries) => entries[0]?.isIntersecting && void loadMore(),
			{ rootMargin: "600px" },
		);
		io.observe(node);
		return () => io.disconnect();
	}, [hasMore, loadMore, tab]);

	const toggle = useCallback(
		async (row: DiscoverCommunity) => {
			const was = row.joined;
			setRows((prev) =>
				prev.map((r) =>
					r.id === row.id
						? { ...r, joined: !was, membersCount: r.membersCount + (was ? -1 : 1) }
						: r,
				),
			);
			const res = await toggleCommunityAction(row.id, !was);
			if (!res.success) {
				setRows((prev) =>
					prev.map((r) =>
						r.id === row.id
							? { ...r, joined: was, membersCount: row.membersCount }
							: r,
					),
				);
				if (res.message) toast(res.message, { type: "error" });
				return;
			}
			// Membership changed, so Home's rail and timeline are both stale.
			void loadHome();
		},
		[toast, loadHome],
	);

	const create = useCallback(
		async (payload: {
			name: string;
			description: string;
			category: string;
			avatar: File | null;
		}) => {
			if (busy) return;
			setBusy(true);
			try {
				const form = new FormData();
				form.append("name", payload.name);
				form.append("description", payload.description);
				form.append("category", payload.category);
				if (payload.avatar) form.append("avatar", payload.avatar);

				let res: Awaited<ReturnType<typeof createCommunityAction>>;
				if (payload.avatar) {
					const r = await sendFormDirect("/api/communities", form);
					res = r.success
						? {
								success: true,
								slug: (r.data as any)?.slug,
								communityId: (r.data as any)?.communityId,
							}
						: ({ success: false, message: r.message } as any);
				} else {
					res = await createCommunityAction(form);
				}
				if (res.success && res.slug) {
					setCreating(false);
					toast(t("community.created"), { type: "success" });
					// Land in the thing you just made, not back on a grid.
					router.push(`/communities/${res.slug}`);
				} else if (res.message) {
					toast(res.message, { type: "error" });
				}
			} finally {
				setBusy(false);
			}
		},
		[busy, router, toast, t],
	);

	const q = query.trim().toLowerCase();
	const inCat = cat ? rows.filter((r) => r.category === cat) : rows;
	const filtered = q
		? inCat.filter(
				(r) =>
					r.name.toLowerCase().includes(q) ||
					r.description?.toLowerCase().includes(q) ||
					r.category?.toLowerCase().includes(q),
			)
		: inCat;
	// Explore's chips: the categories that actually have communities.
	const cats = Array.from(new Set(rows.map((r) => r.category).filter(Boolean)));
	// New here: the three biggest they haven't joined lead Home.
	const top = rows
		.filter((r) => !r.joined)
		.sort((a, b) => b.membersCount - a.membersCount)
		.slice(0, 3);
	// The prototype's `.sec` (owner 2026-12-03, round 3): 12px bold muted,
	// 10px 16px 6px around it. Sentence case, no tracking. md and up; phones
	// keep the Figma 20px display titles (mobile first, owner 2026-12-04).
	const label =
		"font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary md:text-[calc(12px*var(--ws-fs))] md:font-bold md:text-muted";
	const unjoined = filtered.filter((r) => !r.joined);

	const TABS = [
		{ key: "home" as const, label: t("community.tab.home"), Icon: House },
		{ key: "explore" as const, label: t("community.tab.explore"), Icon: CompassIcon },
	];

	return (
		<div className="flex min-h-dvh flex-col pb-nav md:pb-10">
			{/* Inside AnimatePresence so the sheet's own exit gets to play;
			    mounted bare it snapped shut. */}
			<AnimatePresence>
				{creating && (
					<CreateCommunitySheet
						key="create"
						busy={busy}
						onClose={() => setCreating(false)}
						onCreate={create}
					/>
				)}
			</AnimatePresence>

			{/* Home's bar, exactly (owner 2026-10-16: "the home explore tab on
			    communities should be like the home for the for you and
			    following ... same clean style"): the tab row IS the header, a
			    small + at the end. */}
			{/* Phones (owner 2026-12-05, X's header): "Communities" in the
			    global bar with create as its right action; the tab row
			    below keeps the page's sections. */}
			<MobileHeader
				title={t("nav.communities")}
				right={
					<HeaderIconButton onClick={() => setCreating(true)} label={t("community.create")}>
						<Plus size={20} />
					</HeaderIconButton>
				}
			/>
			<header className="sticky top-0 z-sticky h-12 md:h-[50px] border-b border-hairline bg-page">
				<h1 className="sr-only">{t("nav.communities")}</h1>
				<div className="flex h-full items-stretch">
					<Tabs
						items={TABS}
						value={tab}
						onChange={setTab}
						ariaLabel={t("nav.communities")}
						variant="line"
						rootClassName="h-full min-w-0 flex-1"
						className="h-full"
					/>
					<div className="hidden shrink-0 items-center px-3 md:flex">
						<motion.button
							type="button"
							{...press}
							onClick={() => setCreating(true)}
							aria-label={t("community.create")}
							className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
						>
							<Plus size={20} />
						</motion.button>
					</div>
				</div>
			</header>

			{/* The new tab body rises in; the old one is cut. No exit on
			    purpose: a tab switch, often from the keyboard, never waits for
			    the old body to leave. */}
			{tab === "home" ? (
				<motion.div key="home" initial={swap.initial} animate={swap.animate}>
					{/* Communities v2: in some, they lead as tiles; in none, the
					    top three for you lead with one way to see them all. */}
					{mine.length > 0 ? (
						<section className="animate-rise px-4 pb-1 pt-5 md:px-0 md:pb-2 md:pt-4" style={{ animationDelay: "60ms" }}>
							<h2 className={clsx(label, "mb-3 md:mx-4 md:mb-1.5 md:mt-2.5")}>{t("community.yours")}</h2>
							<MyCommunitiesRail communities={mine} onCreate={() => setCreating(true)} />
						</section>
					) : (
						top.length > 0 && (
							<section className="animate-rise pt-5 md:pt-[18px]" style={{ animationDelay: "60ms" }}>
								<div className="flex items-center justify-between gap-3 px-4 pb-2 md:pb-0.5">
									<h2 className={label}>{t("community.topForYou")}</h2>
									<motion.button
										type="button"
										{...press}
										onClick={() => setTab("explore")}
										className="flex h-10 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium md:h-[34px] md:px-[13px] md:text-[calc(13.5px*var(--ws-fs))] text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
									>
										{t("community.exploreAll")}
										<ArrowRight size={14} />
									</motion.button>
								</div>
								{top.map((row) => (
									<DiscoverRow key={row.id} row={row} onToggle={toggle} />
								))}
							</section>
						)
					)}

					{posts.length > 0 && (
						<h2 className={clsx(label, "px-4 pb-2 pt-6 md:mx-4 md:mb-1.5 md:mt-[18px] md:px-0 md:pb-0 md:pt-0")}>
							{home?.popular ? t("community.popular") : t("community.fromYours")}
						</h2>
					)}

					{homeLoading ? (
						[0, 1, 2].map((i) => <PostSkeleton key={i} />)
					) : posts.length > 0 ? (
						<>
							{posts.map((post, i) => (
								<ImpressionSensor key={post.id} meta={{ post: post.id, author: post.author?.id ?? "", surface: "community", position: i }}>
									<PostCard post={post} />
								</ImpressionSensor>
							))}
							<div ref={sentinel} className="h-px" />
							{loadingMore && <PostSkeleton />}
						</>
					) : mine.length > 0 ? (
						<EmptyState
							icon={Compass}
							title={t("community.emptyTitle")}
							caption={t("community.emptyCaptionMember")}
						/>
					) : (
						top.length === 0 && (
							<EmptyState
								icon={UsersRound}
								title={t("community.homeEmptyTitle")}
								caption={t("community.homeEmptyCaption")}
								action={{
									label: t("community.browse"),
									onClick: () => setTab("explore"),
								}}
							/>
						)
					)}
				</motion.div>
			) : (
				<motion.div
					key="explore"
					initial={swap.initial}
					animate={swap.animate}
				>
					{/* Categories as solid chips; only ones that have communities. */}
					{cats.length > 1 && (
						<div className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 md:pb-3.5 md:pt-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
							{[null, ...cats].map((c) => (
								<motion.button
									key={c ?? "all"}
									type="button"
									{...press}
									onClick={() => setCat(c)}
									aria-pressed={cat === c}
									className={clsx(
										// The prototype's `.chip`: 36px, 15px in, 14px 500.
										// md and up; phones keep the Figma 40px chip.
										"h-10 shrink-0 cursor-pointer rounded-pill px-4 font-sans text-[calc(14px*var(--ws-fs))] transition-colors md:h-9 md:px-[15px]",
										cat === c
											? "bg-primary font-semibold text-page md:font-medium md:ring-1 md:ring-inset md:ring-primary"
											: "bg-primary/5 font-medium text-muted ring-1 ring-inset ring-hairline hover:bg-primary/10 hover:text-primary md:bg-surface md:text-primary/80",
									)}
								>
									{c ? resolveCategoryLabel(c) || c : t("community.all")}
								</motion.button>
							))}
						</div>
					)}

					<div className="px-4 pb-1 pt-3 md:pt-1">
						<div className="group relative">
							<MagnifyingGlass
								size={19}
								className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted transition-colors group-focus-within:text-primary md:left-4 md:size-[19px]"
							/>
							<input
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder={t("community.search")}
								// Phones (owner 2026-12-05): the compact 40px field,
								// still 16px so iOS Safari never zooms on focus.
								className="h-10 w-full rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-10 pr-3.5 font-sans text-base text-primary outline-none transition-[border-color,box-shadow] placeholder:text-muted md:h-11 md:pl-12 md:pr-4 md:placeholder:text-muted focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)] md:text-[calc(15px*var(--ws-fs))]"
							/>
						</div>
					</div>

					<h2 className={clsx(label, "px-4 pb-2 pt-6 md:mx-4 md:mb-1.5 md:mt-4 md:px-0 md:pb-0 md:pt-0")}>{t("community.discover")}</h2>

					{dirLoading ? (
						<div className="flex flex-col gap-2 p-4 md:gap-5 md:py-2.5">
							{[0, 1, 2, 3].map((i) => (
								<div key={i} className="skeleton h-[92px] rounded-2xl md:h-[228px] md:rounded-[22px]" />
							))}
						</div>
					) : filtered.length === 0 ? (
						<EmptyState
							icon={Compass}
							title={t("community.emptyDirTitle")}
							caption={t("community.empty")}
							action={{
								label: t("community.create"),
								onClick: () => setCreating(true),
							}}
						/>
					) : (
						<div className="flex flex-col">
							<AnimatePresence initial={false}>
								{(unjoined.length > 0 ? unjoined : filtered).map((row) => (
									<motion.div
										key={row.id}
										layout={!reduced}
										initial={reduced ? false : { opacity: 0, y: 8 }}
										animate={{ opacity: 1, y: 0 }}
										exit={reduced ? undefined : { opacity: 0 }}
										transition={LIST_TRANSITION}
									>
										<DiscoverRow row={row} onToggle={toggle} />
									</motion.div>
								))}
							</AnimatePresence>
						</div>
					)}
				</motion.div>
			)}
		</div>
	);
}
