"use client";

import { formatCompact } from "@/lib/utils";
import { useBackWithFallback } from "@/lib/nav";
import type { ProfileBadge } from "@/components/ui/UserBadges";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, ShareNetwork, UsersThree } from "@phosphor-icons/react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { MessageSquarePlus, Search } from "@/components/ui/icons";

import { PostCard, type PostProps } from "@/components/feed/PostCard";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { PostComposer } from "@/components/feed/PostComposer";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { useToast } from "@/components/ui/Toast/ToastContext";
import {
	type CommunityMemberRow,
	getCommunityAction,
	getCommunityMembersAction,
	getCommunityPostsAction,
	toggleCommunityAction,
} from "@/lib/community.actions";
import { ManageCommunity } from "@/components/community/ManageCommunity";
import { resolveCategoryLabel } from "@/lib/categories";
import { mapApiPost as mapPost } from "@/lib/post-mapper";
import { useT } from "@/i18n/client";
import {
	press,
	reveal,
	staggerParent,
	staggerPop,
	swap,
} from "@/lib/motion-presets";

interface CommunityDetail {
	id: string;
	name: string;
	slug: string;
	description?: string;
	category: string;
	avatar?: string;
	owner?: {
		userId: string;
		username: string;
		avatar?: string;
		firstName?: string;
		lastName?: string;
		isVerified?: boolean;
		badges?: ProfileBadge[];
	};
	membersCount: number;
	createdAt?: string;
	joined: boolean;
	isOwner: boolean;
	memberPreview?: {
		userId: string;
		username: string;
		avatar?: string;
	}[];
}

/**
 * A community as a place: header, membership, and its own timeline.
 *
 * Before this, joining wrote to a graph nothing read. The composer here is
 * locked to this community, so membership finally leads somewhere.
 */
export default function CommunityScreen({ slug }: { slug: string }) {
	const t = useT();
	const router = useRouter();
	const goBack = useBackWithFallback();
	const { toast } = useToast();

	const [community, setCommunity] = useState<CommunityDetail | null>(null);
	const [loading, setLoading] = useState(true);
	const [notFound, setNotFound] = useState(false);

	const [posts, setPosts] = useState<PostProps[]>([]);
	const [postsLoading, setPostsLoading] = useState(true);
	const [cursor, setCursor] = useState<string | null>(null);
	const [hasMore, setHasMore] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [joinBusy, setJoinBusy] = useState(false);

	// Bumped by ManageCommunity after an edit/removal so the header refetches.
	const [refetch, setRefetch] = useState(0);
	// Communities v2, inside: Posts and the people in it.
	const [tab, setTab] = useState<"posts" | "members">("posts");
	const [members, setMembers] = useState<CommunityMemberRow[] | null>(null);
	useEffect(() => {
		if (tab !== "members" || members) return;
		void getCommunityMembersAction(slug).then((r) => setMembers(r.members));
	}, [tab, members, slug]);

	const share = useCallback(async () => {
		const url = `${window.location.origin}/communities/${slug}`;
		if (navigator.share) {
			try {
				await navigator.share({ title: community?.name, url });
			} catch {
				/* dismissed */
			}
			return;
		}
		await navigator.clipboard.writeText(url);
		toast(t("community.linkCopied"), { type: "success" });
	}, [slug, community?.name, toast, t]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refetch is the signal; its value is unused.
	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		void getCommunityAction(slug).then((res) => {
			if (cancelled) return;
			if (res.success) setCommunity(res.community);
			else if (res.status === 404) setNotFound(true);
			setLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [slug, refetch]);

	// Normalized so the failure branch of the action, which carries no
	// pagination fields, can't widen these into optionals.
	const loadPosts = useCallback(
		async (next: string | null) => {
			const res = await getCommunityPostsAction(slug, next);
			if (!res.success) return null;
			return {
				posts: res.posts ?? [],
				nextCursor: res.nextCursor ?? null,
				hasMore: Boolean(res.hasMore),
			};
		},
		[slug],
	);

	useEffect(() => {
		let cancelled = false;
		setPostsLoading(true);
		void loadPosts(null).then((res) => {
			if (cancelled) return;
			if (res) {
				setPosts(res.posts.map(mapPost));
				setCursor(res.nextCursor);
				setHasMore(res.hasMore);
			}
			setPostsLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [loadPosts]);

	const loadMore = useCallback(async () => {
		if (loadingMore || !hasMore || !cursor) return;
		setLoadingMore(true);
		const res = await loadPosts(cursor);
		if (res) {
			setPosts((prev) => [...prev, ...res.posts.map(mapPost)]);
			setCursor(res.nextCursor);
			setHasMore(res.hasMore);
		}
		setLoadingMore(false);
	}, [loadingMore, hasMore, cursor, loadPosts]);

	// Auto-load the next page as the sentinel comes into view.
	const sentinel = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = sentinel.current;
		if (!node || !hasMore) return;
		const io = new IntersectionObserver(
			(entries) => entries[0]?.isIntersecting && void loadMore(),
			{ rootMargin: "600px" },
		);
		io.observe(node);
		return () => io.disconnect();
	}, [hasMore, loadMore]);

	const toggleJoin = useCallback(async () => {
		if (!community || joinBusy || community.isOwner) return;
		const was = community.joined;
		setJoinBusy(true);
		setCommunity((c) =>
			c
				? { ...c, joined: !was, membersCount: c.membersCount + (was ? -1 : 1) }
				: c,
		);
		const res = await toggleCommunityAction(community.id, !was);
		if (!res.success) {
			setCommunity((c) =>
				c ? { ...c, joined: was, membersCount: c.membersCount + (was ? 1 : -1) } : c,
			);
			if (res.message) toast(res.message, { type: "error" });
		}
		setJoinBusy(false);
	}, [community, joinBusy, toast]);

	const onPosted = useCallback(() => {
		setPostsLoading(true);
		void loadPosts(null).then((res) => {
			if (res) {
				setPosts(res.posts.map(mapPost));
				setCursor(res.nextCursor);
				setHasMore(res.hasMore);
			}
			setPostsLoading(false);
		});
	}, [loadPosts]);

	// The first page rises once, when the skeleton hands over. Pagination, a
	// refetch after posting and a header refresh all land without it.
	const postsIntro = useRef(true);
	useEffect(() => {
		if (!loading && !postsLoading) postsIntro.current = false;
	}, [loading, postsLoading]);

	if (notFound) {
		return (
			<div className="flex min-h-[60dvh] flex-col items-center justify-center">
				<MobileHeader back="/communities" />
				<EmptyState
					icon={Search}
					title={t("community.notFound")}
					caption={t("community.notFoundCaption")}
					action={{
						label: t("nav.communities"),
						onClick: () => router.push("/communities"),
					}}
				/>
			</div>
		);
	}

	const name = community?.name ?? slug.replace(/-/g, " ");
	// The owner's menu: a bare ⋯ on the bar's right, phone and desktop.
	const manage = community?.isOwner ? (
		<ManageCommunity
			community={{
				id: community.id,
				slug: community.slug,
				name: community.name,
				description: community.description,
				category: community.category,
				avatar: community.avatar,
			}}
			onChanged={() => setRefetch((n) => n + 1)}
		/>
	) : undefined;

	return (
		<div className="flex min-h-dvh flex-col pb-nav md:pb-20">
			{/* X's community bar (owner 2026-12-06, "copy X exactly"): ← |
			    the community's name centred | its actions as bare icons. A
			    phone shows it in the global bar (never Home's helmet, never a
			    second row); md and up it is PageHeader's 53px bar. */}
			<PageHeader
				title={name}
				phoneBack="/communities"
				phoneRight={manage}
				leading={
					<button
						type="button"
						aria-label={t("common.back")}
						onClick={() => goBack("/communities")}
						className="-ml-1.5 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/5 active:bg-primary/10"
					>
						<ArrowLeft size={20} weight="bold" />
					</button>
				}
				trailing={manage}
			/>

			{loading || !community ? (
				<div className="p-4">
					<div className="mx-auto mb-4 mt-6 size-[120px] skeleton rounded-3xl" />
					<div className="mx-auto mb-2 h-7 w-48 skeleton rounded-pill" />
					<div className="mx-auto mb-6 h-4 w-64 skeleton rounded-pill" />
					<PostSkeleton />
					<PostSkeleton />
				</div>
			) : (
				<>
					{/* Inside a community (Communities v2): the cover leads as
					    content, then what it is, who's in it, and one wide way
					    to join, with share beside it. */}
					{/* Figma 09 · Community home: the picture blurred into a
					    backdrop, the icon over it, then a centred identity. The
					    icon is a circle (owner 2026-12-04: every community
					    avatar round, like the feed tabs' faces). */}
					<section className="animate-rise relative flex flex-col items-center overflow-hidden px-4 pb-4 pt-8 text-center">
						{community.avatar && (
							<span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[260px] overflow-hidden">
								<span className="absolute inset-0 scale-125 opacity-60 blur-2xl">
									<SafeAvatar src={community.avatar} className="object-cover" sizes="200px" />
								</span>
								<span className="absolute inset-0 bg-gradient-to-b from-page/20 to-page" />
							</span>
						)}
						<div className="relative size-[120px] overflow-hidden rounded-pill bg-raised shadow-pop ring-1 ring-inset ring-hairline">
							{community.avatar ? (
								<SafeAvatar src={community.avatar} className="object-cover" sizes="120px" />
							) : (
								<span className="flex h-full w-full items-center justify-center font-display text-5xl font-semibold text-gold">
									{community.name.charAt(0).toUpperCase()}
								</span>
							)}
						</div>

						<span className="relative mt-5 flex h-8 items-center rounded-pill bg-primary/5 px-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary/85 ring-1 ring-inset ring-hairline">
							{resolveCategoryLabel(community.category) || community.category}
						</span>
						<h2 className="relative mt-3 max-w-full break-words font-display text-[calc(20px*var(--ws-fs))] font-bold leading-tight md:text-[calc(30px*var(--ws-fs))] md:font-semibold tracking-[-0.01em] text-primary">
							{community.name}
						</h2>
						{community.description && (
							<p className="relative mt-2 max-w-[52ch] break-words font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted md:text-[calc(16px*var(--ws-fs))]">
								{community.description}
							</p>
						)}

						<div className="relative mt-4 flex min-w-0 max-w-full items-center gap-2 rounded-pill bg-primary/5 py-1 pl-1 pr-4 ring-1 ring-inset ring-hairline">
							<motion.span className="flex shrink-0 items-center" variants={staggerParent} initial="hidden" animate="show">
								{(community.memberPreview ?? []).slice(0, 5).map((m, i) => (
									<motion.span
										key={m.userId}
										variants={staggerPop}
										// Three faces on a phone, five from md (mobile round
										// 2026-12-05): five overlapping faces plus the count
										// and the owner ran the pill to the edge at 375px.
										className={clsx(
											"relative -ml-2 h-7 w-7 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-page first:ml-0",
											i >= 3 && "hidden md:block",
										)}
										style={{ zIndex: 5 - i }}
									>
										<SafeAvatar src={m.avatar} />
									</motion.span>
								))}
							</motion.span>
							<span className="min-w-0 truncate font-sans text-[calc(14px*var(--ws-fs))] text-muted">
								<span className="relative inline-flex overflow-hidden align-bottom font-semibold tabular-nums text-primary">
									<AnimatePresence mode="popLayout" initial={false}>
										<motion.span key={community.membersCount} {...swap} className="inline-block">
											{formatCompact(community.membersCount)}
										</motion.span>
									</AnimatePresence>
								</span>{" "}
								{t("community.members")}
								{community.owner && (
									<>
										{" · "}
										<Link href={`/profile/${community.owner.username}`} className="hover:text-primary">
											@{community.owner.username}
										</Link>
									</>
								)}
							</span>
							{community.owner && (
								<UserBadges
									isVerified={community.owner.isVerified}
									verification={(community.owner as any).verification}
									badges={community.owner?.badges}
									size={11}
								/>
							)}
						</div>

						<div className="relative mt-5 flex w-full max-w-[460px] items-center gap-3">
							<motion.button
								type="button"
								onClick={toggleJoin}
								disabled={joinBusy || community.isOwner}
								{...press}
								className={clsx(
									"flex h-12 min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden rounded-pill font-sans text-[calc(15px*var(--ws-fs))] font-semibold transition-[background-color,box-shadow,color] active:translate-y-px",
									community.isOwner
										? "cursor-default bg-primary/5 text-muted ring-1 ring-inset ring-hairline"
										: community.joined
											? "cursor-pointer bg-primary/5 text-primary ring-1 ring-inset ring-hairline hover:bg-danger/10 hover:text-danger"
											: "cursor-pointer bg-brand text-brand-on hover:bg-brand-active hover:glow-cta",
								)}
							>
								<AnimatePresence mode="wait" initial={false}>
									<motion.span
										key={community.isOwner ? "owner" : community.joined ? "joined" : "join"}
										{...swap}
										className="flex items-center gap-2"
									>
										{community.joined && !community.isOwner && <Check size={15} weight="bold" />}
										{community.isOwner
											? t("community.owner")
											: community.joined
												? t("community.joined")
												: t("community.join")}
									</motion.span>
								</AnimatePresence>
							</motion.button>
							<motion.button
								type="button"
								onClick={() => void share()}
								aria-label={t("community.share")}
								{...press}
								className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
							>
								<ShareNetwork size={20} />
							</motion.button>
						</div>
					</section>

					<CommunityTabs
						items={[
							{ key: "posts" as const, label: t("community.posts") },
							{ key: "members" as const, label: t("community.membersTab") },
						]}
						value={tab}
						onChange={setTab}
						ariaLabel={community.name}
					/>

					{tab === "members" ? (
						<div className="flex flex-col py-1">
							{members === null
								? [0, 1, 2, 3].map((i) => (
										<div key={i} className="mx-2 flex items-center gap-3 px-2 py-2.5">
											<span className="skeleton h-12 w-12 rounded-pill" />
											<span className="skeleton h-3.5 w-40 rounded-[4px]" />
										</div>
									))
								: members.map((m) => (
										<Link
											key={m.id}
											href={`/profile/${m.username}`}
											className="mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-primary/5"
										>
											<span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-pill bg-raised">
												<SafeAvatar src={m.avatar} />
											</span>
											<span className="flex min-w-0 flex-1 flex-col">
												<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">
													{[m.firstName, m.lastName].filter(Boolean).join(" ") || m.username}
												</span>
												<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">@{m.username}</span>
											</span>
											{m.isOwner && (
												<span className="shrink-0 rounded-pill bg-brand/15 px-3 py-1 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-gold">
													{t("community.owner")}
												</span>
											)}
										</Link>
									))}
						</div>
					) : (
					<>

					{/* initial={false}: whatever is true on load is simply there. Only
					    a join made here brings the composer in. It rises, it does
					    not unfold: a clipping wrapper would cut off its popovers. */}
					<AnimatePresence mode="wait" initial={false}>
					{community.joined ? (
						<motion.div
							key="composer"
							{...reveal()}
						>
							<PostComposer
								community={{
									id: community.id,
									name: community.name,
									slug: community.slug,
									avatar: community.avatar,
								}}
								onPostSuccess={onPosted}
							/>
						</motion.div>
					) : (
						<motion.button
							key="join-to-post"
							type="button"
							onClick={toggleJoin}
							// No press scale: this is a full-width row, not a button
							// shaped thing, and a row that shrinks reads as a glitch.
							exit={swap.exit}
							className="mx-3 my-3 flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-primary/5 px-4 py-5 font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-muted ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary"
						>
							<UsersThree size={20} weight="duotone" className="text-gold" />
							{t("community.joinToPost")}
						</motion.button>
					)}
					</AnimatePresence>

					<div className="flex flex-col">
						{postsLoading ? (
							[0, 1, 2].map((i) => <PostSkeleton key={i} />)
						) : posts.length === 0 ? (
							<EmptyState
								icon={MessageSquarePlus}
								title={t("community.emptyTitle")}
								caption={
									community.joined
										? t("community.emptyCaptionMember")
										: t("community.emptyCaptionGuest")
								}
							/>
						) : (
							<>
								{posts.map((post, i) => (
									// `initial` is only read at mount, and the target never
									// changes, so a re-render mid-rise (the sentinel firing,
									// a join) cannot strand a card half faded.
									<motion.div
										key={post.id}
										initial={
											postsIntro.current && i < 6 ? reveal(i).initial : false
										}
										animate={reveal(Math.min(i, 5)).animate}
									>
										<ImpressionSensor meta={{ post: post.id, author: post.author?.id ?? "", surface: "community", position: i }}>
											<PostCard post={post} />
										</ImpressionSensor>
									</motion.div>
								))}
								<div ref={sentinel} className="h-px" />
								{loadingMore && <PostSkeleton />}
							</>
						)}
					</div>
					</>
					)}
				</>
			)}
		</div>
	);
}
