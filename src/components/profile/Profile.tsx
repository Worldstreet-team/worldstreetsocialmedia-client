"use client";

import { MobileHeader } from "@/components/layout/MobileHeader";
import { useBackWithFallback } from "@/lib/nav";
import { formatCompact } from "@/lib/utils";
import { useGatewayRead } from "@/hooks/useGateway";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { collapse, reveal } from "@/lib/motion-presets";
import { useRouter } from "next/navigation";
import { useAtom, useAtomValue } from "jotai";
import { Grid3x3, Heart, MessageCircle, Plus, Video } from "@/components/ui/icons";
import { StateArt, type StateScene } from "@/components/ui/state-art/StateArt";

import {
	hasRenderableBody,
	PostCard,
	type PostProps,
} from "@/components/feed/PostCard";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { ProfileSkeleton } from "@/components/skeletons/ProfileSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { useToast } from "@/components/ui/Toast/ToastContext";
import EditProfileModal from "@/components/profile/EditProfileModal";
import FollowsModal from "@/components/profile/FollowsModal";
import {
	ProfileHeader,
	type ProfileHeaderProps,
} from "@/components/profile/ProfileHeader";
import { ShareProfileSheet } from "@/components/profile/ShareProfileSheet";
import { ProfileAbout, type CommunityChip } from "@/components/profile/ProfileAbout";
import { ProfileTabs, type ProfileTab } from "@/components/profile/ProfileTabs";
import { ProfileGrid } from "@/components/profile/ProfileGrid";
import ReportSheet from "@/components/safety/ReportSheet";

import {
	blockUserAction,
	unblockUserAction,
} from "@/lib/user.actions";
import { muteUserAction, unmuteUserAction } from "@/lib/mute.actions";
import { useFeedEvents } from "@/hooks/useUserEvents";
import { StoryViewer, type RailEntry } from "@/components/feed/StoryViewer";
import { startConversationAction } from "@/lib/conversation.actions";
import { useLiveNow } from "@/hooks/useLiveNow";
import { mapApiPost as mapPost } from "@/lib/post-mapper";
import { useT } from "@/i18n/client";
import { userAtom } from "@/store/user.atom";
import { getMyFollowState } from "@/lib/engagementStore";
import {
	cacheKeys,
	fetchCached,
	invalidate,
	invalidatePrefix,
	isFresh,
	readCache,
	writeCache,
} from "@/lib/cache";
import { useCachedResource } from "@/hooks/useCachedResource";

/** Which endpoint backs each tab. Street and Media share one media fetch. */
/**
 * A profile is mostly identity — name, bio, avatar, counts — which does not
 * move minute to minute, so five minutes of "don't ask again" is invisible to
 * the reader. Anything that DOES move (following, block, edit) invalidates the
 * key directly, so this is the ceiling on staleness, not the latency of a change.
 */
const PROFILE_TTL = 5 * 60_000;
/** Posts move faster than identity, so a shorter ceiling. */
const POSTS_TTL = 60_000;

/** Patch block state into the cached copy without forcing a re-request. */
function setBlockedInCache(handle: string | undefined, blocked: boolean) {
	if (!handle) return;
	const key = cacheKeys.profile(handle);
	const cached = readCache<any>(key);
	if (cached) writeCache(key, { ...cached.data, isBlockedByYou: blocked });
}

const FETCH_FOR: Record<ProfileTab, "posts" | "replies" | "media" | "likes"> = {
	posts: "posts",
	replies: "replies",
	street: "media",
	media: "media",
	likes: "likes",
};

/**
 * Whether the signed-in user follows this profile.
 *
 * The gateway answers this directly now. It used to be derived client-side by
 * scanning the profile's `followers` array, which meant every profile response
 * had to carry every follower id — the same payload that was also leaking the
 * person's email. The array branch stays for your own profile, which still
 * returns the full document.
 */
function readIsFollowing(profile: any, currentUser: any): boolean {
	// What YOU did this session beats whatever the cached copy claims —
	// the 5-minute profile cache re-seeded the stale boolean on every
	// remount, which is how Align "always came back to its original state".
	const mine = getMyFollowState(String(profile?._id ?? ""));
	if (typeof mine === "boolean") return mine;
	if (typeof profile?.isFollowing === "boolean") return profile.isFollowing;
	if (currentUser && Array.isArray(profile?.followers)) {
		return profile.followers.includes(currentUser._id);
	}
	return false;
}

export default function Profile({ username }: { username?: string }) {
	const read = useGatewayRead();
	const router = useRouter();
	const goBack = useBackWithFallback();
	const t = useT();
	const { toast } = useToast();
	const currentUser = useAtomValue(userAtom);
	const { entries: liveEntries } = useLiveNow();

	const handle = username || currentUser?.username || null;
	// A warm cached profile paints on the FIRST render — the old flow
	// copied it in through an effect, so paint #1 was always a skeleton
	// over data already in memory (audit 2026-09-01).
	const seedProfile = handle
		? readCache<any>(cacheKeys.profile(handle))?.data
		: undefined;
	const [profileUser, setProfileUser] = useState<any>(seedProfile ?? null);

	const [loadingProfile, setLoadingProfile] = useState(!seedProfile);
	const [notFound, setNotFound] = useState(false);
	// Try again from the couldn't-load state: the state view stays up (its
	// art morphs to the magnifier) instead of dropping to the skeleton.
	const [retrying, setRetrying] = useState(false);

	const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
	const [isFollowsModalOpen, setIsFollowsModalOpen] = useState(false);
	const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
	const [isShareOpen, setIsShareOpen] = useState(false);
	const [isReportOpen, setIsReportOpen] = useState(false);
	const [followsInitialTab, setFollowsInitialTab] = useState<
		"followers" | "following"
	>("followers");

	// Media is the landing tab (owner ruling 2026-09-03) — the tab row leads
	// with it too (ProfileTabs KEYS).
	const [activeTab, setActiveTab] = useState<ProfileTab>("media");
	const [feedPosts, setFeedPosts] = useState<PostProps[]>([]);
	const [loadingFeed, setLoadingFeed] = useState(false);
	const [communities, setCommunities] = useState<CommunityChip[]>([]);
	// The ring on the avatar, and what it opens. Fetched per profile rather
	// than read off the rail: the rail only carries people you follow.
	const [storyEntry, setStoryEntry] = useState<RailEntry | null>(null);
	const [storyOpen, setStoryOpen] = useState(false);

	const [isFollowing, setIsFollowing] = useState(false);
	const [followersCount, setFollowersCount] = useState(0);
	const [followLoading, setFollowLoading] = useState(false);

	const isMe =
		!username ||
		Boolean(currentUser && profileUser && currentUser.userId === profileUser.userId);

	// Keep our own profile in sync with the atom, so an edit lands immediately.
	useEffect(() => {
		if (isMe && currentUser) {
			setProfileUser((prev: any) => ({ ...prev, ...currentUser }));
		}
	}, [currentUser, isMe]);

	// /profile with no username used to read the hydrated atom and stop
	// there, so your own profile rendered without counts, interests or
	// block state. Resolve the handle, then read like any other profile.


	// Cached read: a profile visited in the last few minutes renders from
	// memory with no request at all, and a stale one renders immediately while
	// it revalidates. Mutations below invalidate the key rather than each
	// surface refetching on its own schedule.
	const {
		data: cachedProfile,
		loading: profileFetching,
		error: profileError,
		refresh: refreshProfile,
	} = useCachedResource(
		handle ? cacheKeys.profile(handle) : null,
		async () => {
			const result = await read(
				`/api/users/${encodeURIComponent(handle as string)}`,
			);
			if (!result.success)
				throw Object.assign(new Error(result.message || "not found"), {
					status: result.status,
				});
			return result.data;
		},
		{ ttl: PROFILE_TTL },
	);

	useEffect(() => {
		if (!cachedProfile) return;
		setProfileUser(cachedProfile);
		setFollowersCount(cachedProfile.followersCount || 0);
		setIsFollowing(readIsFollowing(cachedProfile, currentUser));
	}, [cachedProfile, currentUser]);

	useEffect(() => {
		setLoadingProfile(Boolean(handle) && profileFetching);
	}, [handle, profileFetching]);

	// Only the gateway saying 404 means the account does not exist. Any other
	// failure (the gateway down, the network gone) used to land here too, so
	// your OWN profile said "This account doesn't exist" whenever the gateway
	// was unreachable (owner 2026-10-15). A failed revalidation of a profile
	// we already have is neither.
	const profileStatus = (profileError as { status?: number } | null)?.status;
	const loadFailed = Boolean(profileError) && !cachedProfile && profileStatus !== 404;
	useEffect(() => {
		if (profileError && !cachedProfile && profileStatus === 404) setNotFound(true);
	}, [profileError, cachedProfile, profileStatus]);

	// Communities are only shown on your own profile: the gateway's list
	// carries the viewer's membership, not the profile owner's.
	useEffect(() => {
		if (!isMe) {
			setCommunities([]);
			return;
		}
		let cancelled = false;
		void read("/api/communities").then((res) => {
			if (cancelled || !res.success) return;
			setCommunities(
				(res.data?.communities ?? [])
					.filter((c: any) => c.joined)
					.map((c: any) => ({
						id: String(c.id),
						name: c.name,
						slug: c.slug,
						avatar: c.avatar || undefined,
					})),
			);
		});
		return () => {
			cancelled = true;
		};
	}, [isMe]);

	useEffect(() => {
		const handle = profileUser?.username;
		if (!handle) return;
		let cancelled = false;
		void read(`/api/stories/user/${encodeURIComponent(handle)}`).then(
			(res) => {
				if (!cancelled)
					setStoryEntry(res.success ? (res.data?.entry ?? null) : null);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [profileUser?.username]);

	useEffect(() => {
		if (!profileUser?.userId) return;

		const kind = FETCH_FOR[activeTab];
		const key = cacheKeys.userPosts(profileUser.userId, kind);
		const cached = readCache<PostProps[]>(key);

		// Show whatever we have straight away — switching tabs back and forth
		// used to be free only because the old cache never expired at all.
		if (cached) setFeedPosts(cached.data);
		if (isFresh(cached, POSTS_TTL)) {
			setLoadingFeed(false);
			return;
		}

		let cancelled = false;
		setLoadingFeed(!cached);
		void fetchCached<PostProps[]>(
			key,
			async () => {
				const suffix =
					kind === "replies"
						? "/replies"
						: kind === "media"
							? "/media"
							: kind === "likes"
								? "/likes"
								: "";
				const result = await read(
					`/api/posts/user/${profileUser.userId}${suffix}?page=1&limit=10`,
				);
				if (!(result.success && Array.isArray(result.data))) return [];
				return result.data.map(mapPost);
			},
			POSTS_TTL,
		)
			.then((posts) => {
				if (cancelled) return;
				setFeedPosts(posts);
				setLoadingFeed(false);
			})
			.catch(() => {
				if (cancelled) return;
				if (!cached) setFeedPosts([]);
				setLoadingFeed(false);
			});
		return () => {
			cancelled = true;
		};
	}, [profileUser?.userId, activeTab]);

	// The profile page subscribed to nothing, so a new post by this person —
	// including your own, seconds after publishing it — only showed up after a
	// reload. Engagement counts are already live here because every card reads
	// the shared store; this closes the last gap, the arrival of the post
	// itself, off the same single feed subscription.
	useFeedEvents((event, data) => {
		const ownerProfileId = profileUser?._id;
		if (event !== "post" && event !== "reply") return;
		if (!ownerProfileId) return;
		if (!data.author || String(data.author) !== String(ownerProfileId)) return;
		// A community post belongs to its community page, same rule the home
		// timeline follows — the profile query filters it out too.
		if (event === "post" && data.community) return;

		// Every cached tab for this person is stale now, not just the visible
		// one, so switching tabs does not resurrect the old list.
		if (profileUser.userId) {
			invalidatePrefix(cacheKeys.userPostsAll(profileUser.userId));
		}

		const postId = data.postId ? String(data.postId) : "";
		// Each event feeds exactly one tab. Media and Street are deliberately
		// left to the invalidation above: their list is fetched with kind
		// "media", so prepending a text post would put it under a tab the
		// server would never have returned it for.
		const tabForEvent = event === "post" ? "posts" : "replies";
		if (!postId || activeTab !== tabForEvent) return;

		void read(`/api/posts/${postId}`)
			.then((result: any) => {
				if (!(result?.success && result.data)) return;
				const mapped = mapPost(result.data);
				setFeedPosts((prev) =>
					prev.some((post) => post.id === mapped.id)
						? prev
						: [mapped, ...prev],
				);
			})
			.catch(() => {
				// Silent: the invalidation above means the next mount is correct.
			});
	});

	// Street narrows the media fetch to video posts; the media tab (labelled
	// "Posts" since 2026-09-07) shows ALL visual work, videos included —
	// excluding them made video posts invisible on the landing tab.
	const visiblePosts = useMemo(() => {
		// Drop bodyless rows first, so the empty state below counts what will
		// actually render — otherwise a tab holding nothing but blank posts
		// says "no posts yet" underneath a stack of empty cards.
		const real = feedPosts.filter(hasRenderableBody);
		if (activeTab === "street") return real.filter((p) => p.videos?.length);
		return real;
	}, [feedPosts, activeTab]);

	const handleFollowToggle = useCallback(async () => {
		if (!profileUser || !currentUser || followLoading) return;

		const wasFollowing = isFollowing;
		const previousCount = followersCount;
		setIsFollowing(!wasFollowing);
		setFollowersCount((n) => (wasFollowing ? n - 1 : n + 1));
		setFollowLoading(true);

		const res = wasFollowing
			? await unfollowUserDirect(profileUser._id)
			: await followUserDirect(profileUser._id);

		if (!res.success) {
			setIsFollowing(wasFollowing);
			setFollowersCount(previousCount);
			toast(t("rail.followFailed"), { type: "error" });
		} else {
			// Write the new truth into the cache rather than dropping the key:
			// the optimistic UI already shows it, so an invalidate here would
			// make the counts flicker back on the next read.
			const handleKey = profileUser.username;
			if (handleKey) {
				const key = cacheKeys.profile(handleKey);
				const cached = readCache<any>(key);
				if (cached) {
					writeCache(key, {
						...cached.data,
						isFollowing: !wasFollowing,
						followersCount: wasFollowing
							? previousCount - 1
							: previousCount + 1,
						followers: wasFollowing
							? cached.data.followers?.filter(
									(id: string) => id !== currentUser._id,
								)
							: [...(cached.data.followers || []), currentUser._id],
					});
				}
			}
			// Our own following count moved too, and that lives on our profile.
			if (currentUser.username) {
				invalidate(cacheKeys.profile(currentUser.username));
			}
		}
		setFollowLoading(false);
	}, [
		profileUser,
		currentUser,
		followLoading,
		isFollowing,
		followersCount,
		toast,
		t,
	]);

	/**
	 * Block without leaving the page. The report sheet offers "also block" on
	 * its confirmation step, and `handleBlock`'s redirect would rip the sheet
	 * away before the user saw it land.
	 */
	const blockInPlace = useCallback(async () => {
		if (!profileUser?._id) return;
		const res = await blockUserAction(profileUser._id);
		if (!res.success) {
			toast(res.message ?? "Could not block", { type: "error" });
			return;
		}
		toast(t("safety.blocked.toast"));
		setProfileUser((prev: any) => ({ ...prev, isBlockedByYou: true }));
		setBlockedInCache(profileUser.username, true);
	}, [profileUser?._id, profileUser?.username, toast, t]);

	// `_id`, not `userId` — the gateway resolves both now, but the follow
	// handler two functions up already passes `_id` and these should agree.
	const handleBlock = useCallback(async () => {
		if (!profileUser?._id) return;
		const res = await blockUserAction(profileUser._id);
		if (res.success) {
			toast(t("safety.blocked.toast"));
			router.push("/");
		} else {
			toast(res.message ?? "Could not block", { type: "error" });
		}
	}, [profileUser?._id, router, toast, t]);

	/** Mute stays on the page: unlike a block, nothing about the profile
	 *  changes for you, only your feed and your notifications. */
	const handleMuteToggle = useCallback(
		async (mute: boolean) => {
			if (!profileUser?._id) return;
			const res = mute
				? await muteUserAction(profileUser._id)
				: await unmuteUserAction(profileUser._id);
			if (!res.success) {
				toast(res.message ?? (mute ? "Could not mute" : "Could not unmute"), {
					type: "error",
				});
				return;
			}
			toast(
				mute
					? `Muted @${profileUser.username}. Their posts won't show in your feed.`
					: `Unmuted @${profileUser.username}`,
			);
			setProfileUser((prev: any) => ({ ...prev, isMutedByYou: mute }));
		},
		[profileUser?._id, profileUser?.username, toast],
	);

	const handleUnblock = useCallback(async () => {
		if (!profileUser?._id) return;
		const res = await unblockUserAction(profileUser._id);
		if (!res.success) {
			toast(res.message ?? "Could not unblock", { type: "error" });
			return;
		}
		toast(t("safety.unblocked.toast"));
		setProfileUser((prev: any) => ({ ...prev, isBlockedByYou: false }));
		setBlockedInCache(profileUser.username, false);
		// Blocking hid their posts; unblocking has to let them back in.
		invalidatePrefix(cacheKeys.userPostsAll(profileUser.userId));
	}, [profileUser?._id, profileUser?.username, profileUser?.userId, toast, t]);

	const handleMessage = useCallback(async () => {
		if (!profileUser?.userId) return;
		const res: any = await startConversationAction(profileUser.userId);
		const id = res?._id || res?.data?._id;
		if (id) router.push(`/messages/${id}`);
		else
			toast(res?.error ?? "Could not open the conversation", {
				type: "error",
			});
	}, [profileUser?.userId, router, toast]);

	// The phone bar is X's sub-page bar from the first frame: ← (never your
	// avatar, never Home's helmet) while the profile loads or fails.
	if (loadingProfile && !profileUser && !retrying)
		return (
			<>
				<MobileHeader back="/" />
				<ProfileSkeleton />
			</>
		);

	// One state view for "not there" and "couldn't reach it", with ONE art
	// that stays mounted: Try again morphs the cloud into the magnifier, and
	// the answer morphs it on (back to the cloud, or the person for a 404).
	const stateScene: StateScene | null = retrying
		? "search"
		: notFound
			? "missing"
			: loadFailed
				? "offline"
				: null;
	if (stateScene) {
		const missing = stateScene === "missing";
		return (
			// The prototype's .empty type (round 3): 17.5px 700 over 15px muted,
			// md and up; phones keep the Figma (mobile first, owner 2026-12-04).
			<div className="flex min-h-[60dvh] animate-pop flex-col items-center justify-center gap-3 px-6 py-8 text-center md:gap-1 md:py-14">
				<MobileHeader back="/" />
				<StateArt scene={stateScene} className="mb-1 size-28 md:mb-2.5" />
				<h2 aria-live="polite" className="font-display text-[calc(17px*var(--ws-fs))] font-bold text-primary md:font-sans md:text-[calc(17.5px*var(--ws-fs))]">
					{retrying
						? "Looking again"
						: missing
							? "This account doesn't exist"
							: "Couldn't load this profile"}
				</h2>
				<p className="max-w-[36ch] font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted md:leading-[1.45]">
					{missing
						? `@${username} isn't on WorldSpace.`
						: "Check your connection and try again."}
				</p>
				<button
					type="button"
					disabled={retrying}
					onClick={
						missing
							? () => router.back()
							: async () => {
									setRetrying(true);
									await refreshProfile();
									setRetrying(false);
								}
					}
					className="mt-2 h-11 cursor-pointer rounded-pill bg-brand px-6 md:mt-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta active:translate-y-px disabled:cursor-default disabled:opacity-60"
				>
					{missing ? t("common.back") : "Try again"}
				</button>
			</div>
		);
	}

	if (!profileUser) return null;

	const fullName =
		profileUser.firstName && profileUser.lastName
			? `${profileUser.firstName} ${profileUser.lastName}`
			: profileUser.username;

	const isLive = liveEntries.some((e) => e.username === profileUser.username);
	// The gateway sends this as a boolean now. The array fallback covers the
	// owner's own payload, which still carries the full document.
	const followsYou =
		!isMe &&
		(typeof profileUser.followsYou === "boolean"
			? profileUser.followsYou
			: Boolean(currentUser && profileUser.following?.includes(currentUser._id)));

	// Messaging and calling are mutual: the gateway rejects a thread between
	// people who do not follow each other, so the icon that would open one
	// does not appear either. Showing a button that always errors is worse
	// than showing nothing.
	// The button SHOWS for everyone (except blocked, handled in the header):
	// hiding it entirely read as "there's no place to chat" — and with the
	// premium both-ways rule the client cannot even know who may talk to
	// whom. The gateway is the gate; a refusal comes back as a clear toast.
	const canMessage = !isMe;

	const emptyIcon =
		activeTab === "likes"
			? Heart
			: activeTab === "media"
				? Grid3x3
				: activeTab === "street"
					? Video
					: activeTab === "replies"
						? MessageCircle
						: Plus;

	const emptyCaptionKey =
		activeTab === "likes"
			? isMe
				? "profile.empty.likesSelf"
				: "profile.empty.likesOther"
			: activeTab === "media"
				? "profile.empty.media"
				: activeTab === "street"
					? isMe
						? "profile.empty.streetSelf"
						: "profile.empty.streetOther"
					: activeTab === "replies"
						? "profile.empty.replies"
						: isMe
							? "profile.empty.postsSelf"
							: "profile.empty.postsOther";

	const headerProps: ProfileHeaderProps = {
		fullName,
		username: profileUser.username,
		isVerified: profileUser.isVerified,
		badges: profileUser.badges,
		postsCount: profileUser.postsCount || 0,
		banner: profileUser.banner,
		avatar: profileUser.avatar,
		isLive,
		storyState: storyEntry
			? storyEntry.hasUnseen
				? "unseen"
				: "seen"
			: "none",
		onAvatarClick: storyEntry ? () => setStoryOpen(true) : undefined,
		isMe,
		isFollowing,
		followLoading,
		blockedByYou: profileUser.isBlockedByYou,
		blockedByThem: profileUser.isBlockedByThem,
		mutedByYou: Boolean(profileUser.isMutedByYou),
		onBack: () => goBack("/"),
		onEdit: () => setIsEditProfileOpen(true),
		onFollowToggle: handleFollowToggle,
		onMessage: handleMessage,
		canMessage,
		onBlock: () => setIsBlockModalOpen(true),
		onUnblock: handleUnblock,
		onMute: () => void handleMuteToggle(true),
		onUnmute: () => void handleMuteToggle(false),
		onReport: () => setIsReportOpen(true),
		onShare: () => setIsShareOpen(true),
	};

	return (
		<div className="flex min-h-dvh flex-col pb-nav md:pb-20">
			{storyOpen && storyEntry && (
				<StoryViewer
					entry={storyEntry}
					onClose={() => {
						setStoryOpen(false);
						// Re-read so the ring settles to "seen" without a reload.
						if (profileUser?.username) {
							void read(
								`/api/stories/user/${encodeURIComponent(profileUser.username)}`,
							).then((res) =>
								setStoryEntry(
									res.success ? (res.data?.entry ?? null) : null,
								),
							);
						}
					}}
				/>
			)}

			{isEditProfileOpen && currentUser && (
				<EditProfileModal
					user={currentUser}
					onClose={() => setIsEditProfileOpen(false)}
				/>
			)}

			{/* Phones (owner 2026-12-06, X's profile exactly): ONE bar, the
			    global one. ← (not your avatar), the name over "N posts",
			    left-aligned beside the arrow. ProfileHeader's own bar is md
			    and up, so there is no second row under this one. */}
			<MobileHeader
				back="/"
				title={fullName}
				subtitle={`${formatCompact(profileUser.postsCount || 0)} ${t("profile.posts")}`}
				titleAlign="start"
			/>

			{/* The actions ride the avatar's band (prototype port, owner
			    2026-12-03), so ProfileAbout's `actions` slot is left empty. */}
			<ProfileHeader {...headerProps} />

			<ShareProfileSheet
				open={isShareOpen}
				onClose={() => setIsShareOpen(false)}
				profileId={profileUser._id}
				username={profileUser.username}
				fullName={fullName}
				avatar={profileUser.avatar}
			/>

			{isReportOpen && (
				<ReportSheet
					targetType="user"
					targetId={profileUser._id}
					subject={`@${profileUser.username}`}
					canBlock={!profileUser.isBlockedByYou}
					alreadyBlocked={Boolean(profileUser.isBlockedByYou)}
					onBlock={blockInPlace}
					onClose={() => setIsReportOpen(false)}
				/>
			)}

			{/* Opens and closes with height, so blocking in place does not
			    shove the whole profile down a row in one frame. */}
			<AnimatePresence initial={false}>
				{profileUser.isBlockedByYou && (
					<motion.div key="blocked-banner" {...collapse} className="overflow-hidden">
						<div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-2xl bg-danger/10 px-4 py-3 ring-1 ring-inset ring-danger/20">
							<span className="font-sans text-[calc(14px*var(--ws-fs))] font-medium text-danger">
								You blocked this user.
							</span>
							<button
								type="button"
								onClick={handleUnblock}
								className="h-9 shrink-0 cursor-pointer rounded-pill bg-danger px-4 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-white transition-opacity hover:opacity-90"
							>
								Unblock
							</button>
						</div>
					</motion.div>
				)}
			</AnimatePresence>

			{profileUser.isBlockedByThem && (
				// Phones keep the ws-card (mobile first, owner 2026-12-04); md
				// and up the quiet card.
				<>
				<div className="ws-card mx-4 mt-3 px-4 py-3 md:hidden">
					<span className="font-sans text-sm font-semibold text-muted">
						You have been blocked by this user.
					</span>
				</div>
				<div className="mx-4 mt-3 hidden rounded-[20px] border border-hairline bg-sunken px-4 py-3 md:block">
					<span className="font-sans text-sm font-semibold text-muted">
						You have been blocked by this user.
					</span>
				</div>
				</>
			)}

			<ProfileAbout
				fullName={fullName}
				username={profileUser.username}
				isVerified={profileUser.isVerified}
				verification={profileUser.verification}
				badges={profileUser.badges}
				bio={profileUser.bio}
				location={profileUser.location}
				website={profileUser.website}
				createdAt={profileUser.createdAt}
				interests={profileUser.interests}
				communities={communities}
				followsYou={followsYou}
				followingCount={profileUser.followingCount || 0}
				followersCount={followersCount}
				onOpenFollows={(tab) => {
					setFollowsInitialTab(tab);
					setIsFollowsModalOpen(true);
				}}
				onEditTopics={() => setIsEditProfileOpen(true)}
				isMe={isMe}
				profileId={profileUser._id ? String(profileUser._id) : undefined}
			/>

			<FollowsModal
				isOpen={isFollowsModalOpen}
				onClose={() => setIsFollowsModalOpen(false)}
				userId={profileUser.userId || profileUser._id}
				initialTab={followsInitialTab}
				followersCount={followersCount}
				followingCount={profileUser.followingCount ?? 0}
			/>

			<ConfirmModal
				isOpen={isBlockModalOpen}
				onClose={() => setIsBlockModalOpen(false)}
				onConfirm={handleBlock}
				title={`Block @${profileUser.username}?`}
				message="They will not be able to message you or see your posts. This action cannot be easily undone."
				confirmText="Block"
				isDestructive
			/>

			<ProfileTabs active={activeTab} onChange={setActiveTab} />

			<div className="flex min-h-[300px] flex-col">
				{loadingFeed ? (
					[0, 1, 2].map((i) => <PostSkeleton key={i} />)
				) : (
					// Keyed by tab: the content rises once when a tab lands, as
					// the home feed does, and never again for a page appended
					// under the same tab.
					<motion.div
						key={activeTab}
						{...reveal()}
						className="flex flex-1 flex-col"
					>
						{visiblePosts.length === 0 ? (
							<EmptyState
								icon={emptyIcon}
								title={t(`profile.emptyTitle.${activeTab}`)}
								caption={t(emptyCaptionKey)}
							/>
						) : activeTab === "media" || activeTab === "street" ? (
							<ProfileGrid posts={visiblePosts} kind={activeTab} />
						) : (
							visiblePosts.map((post, i) => (
								<ImpressionSensor key={post.id} meta={{ post: post.id, author: post.author?.id ?? "", surface: "profile", position: i }}>
									<PostCard post={post} />
								</ImpressionSensor>
							))
						)}
					</motion.div>
				)}
			</div>
		</div>
	);
}
