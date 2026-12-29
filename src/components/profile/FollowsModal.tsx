"use client";

import { useGatewayRead } from "@/hooks/useGateway";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { press, swap } from "@/lib/motion-presets";
import { Tabs } from "@/components/ui/Tabs";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { useT } from "@/i18n/client";
import { Skeleton } from "@/components/ui/Skeleton";
import Link from "next/link";
import { useAtomValue } from "jotai";
import { userAtom } from "@/store/user.atom";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import clsx from "clsx";
import { effectiveFollowing } from "@/lib/engagementStore";
import { useFollowVersion } from "@/hooks/useFollowState";
import { UserX } from "@/components/ui/icons";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { UserBadges } from "@/components/ui/UserBadges";
import { SafeAvatar } from "@/components/ui/SafeAvatar";

interface FollowsModalProps {
	isOpen: boolean;
	onClose: () => void;
	userId: string;
	initialTab: "followers" | "following";
	/** Shown as badges on the tabs — the modal is opened to learn "how many",
	 *  and the caller already knows, so it should not have to be counted. */
	followersCount?: number;
	followingCount?: number;
}

interface UserItem {
	_id: string;
	userId: string;
	username: string;
	firstName: string;
	lastName: string;
	avatar: string;
	bio: string;
	isVerified: boolean;
	isFollowing: boolean; // Computed from backend
}

/**
 * The per-row follow pill. Its hover label lives in state: the old version
 * wrote into the button's textContent, which edits a node React owns and
 * desynchronises on the next render (ProfileHeader's comment names the same
 * bug). The label rolls on the follow state only; the hover preview cuts.
 */
function FollowPill({
	following,
	onToggle,
}: {
	following: boolean;
	onToggle: () => void;
}) {
	const t = useT();
	const [hovering, setHovering] = useState(false);
	return (
		<motion.button
			{...press}
			type="button"
			onClick={(e) => {
				e.stopPropagation();
				onToggle();
			}}
			onMouseEnter={() => setHovering(true)}
			onMouseLeave={() => setHovering(false)}
			onFocus={() => setHovering(true)}
			onBlur={() => setHovering(false)}
			className={clsx(
				"h-9 shrink-0 cursor-pointer rounded-pill px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-colors min-w-[96px] active:translate-y-px",
				following
					? "bg-primary/5 text-primary ring-1 ring-inset ring-hairline hover:bg-danger/10 hover:text-danger hover:ring-danger/30"
					: "bg-primary text-page hover:bg-primary/85",
			)}
		>
			<span className="relative inline-flex justify-center">
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={following ? "following" : "follow"}
						{...swap}
						className="inline-block"
					>
						{following
							? hovering
								? t("profile.unfollow")
								: t("profile.followingState")
							: t("profile.follow")}
					</motion.span>
				</AnimatePresence>
			</span>
		</motion.button>
	);
}

export default function FollowsModal({
	isOpen,
	onClose,
	userId,
	initialTab,
	followersCount,
	followingCount,
}: FollowsModalProps) {
	useFollowVersion();
	const read = useGatewayRead();
	const [activeTab, setActiveTab] = useState(initialTab); // Simplified from web's useStateAndSync
	const [loading, setLoading] = useState(true);
	const [users, setUsers] = useState<UserItem[]>([]);
	const [query, setQuery] = useState("");
	const [hasMore, setHasMore] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);

	/**
	 * A page at a time — 50 — because @worldstreet's allies list is every
	 * account on the platform. Search is SERVER-side for the same reason:
	 * filtering the loaded page would make anyone past the first 50
	 * unfindable, and the point of the search box is that you can find
	 * anyone in the list.
	 */
	const PAGE = 50;
	const shown = users;
	const currentUser = useAtomValue(userAtom);
	const t = useT();

	// Esc + the body scroll lock come from the overlay grammar now.
	useOverlayDismiss(isOpen, onClose);

	useEffect(() => {
		if (isOpen) {
			setActiveTab(initialTab); // Sync on open
			setQuery("");
		}
	}, [isOpen, initialTab]);

	const path = activeTab === "followers" ? "followers" : "following";

	useEffect(() => {
		if (!isOpen) return;
		let cancelled = false;
		// Debounced: a search box that fires per keystroke against a 3k list
		// is a request storm.
		const timer = setTimeout(
			async () => {
				setLoading(true);
				const res = await read(
					`/api/users/${userId}/${path}?limit=${PAGE}&skip=0${
						query.trim()
							? `&q=${encodeURIComponent(query.trim())}`
							: ""
					}`,
					(b) => b,
				);
				if (cancelled) return;
				if (res.success) {
					setUsers((res.data as any)?.data ?? []);
					setHasMore(Boolean((res.data as any)?.hasMore));
				}
				setLoading(false);
			},
			query.trim() ? 300 : 0,
		);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [isOpen, path, userId, query, read]);

	const loadMore = async () => {
		if (loadingMore) return;
		setLoadingMore(true);
		const res = await read(
			`/api/users/${userId}/${path}?limit=${PAGE}&skip=${users.length}${
				query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ""
			}`,
			(b) => b,
		);
		if (res.success) {
			const page = (res.data as any)?.data ?? [];
			setUsers((prev) => [...prev, ...page]);
			setHasMore(Boolean((res.data as any)?.hasMore));
		}
		setLoadingMore(false);
	};

	const handleFollowToggle = async (targetUser: UserItem) => {
		// Decide from the EFFECTIVE state (session override included), not
		// the payload — a stale payload here meant tapping "Aligned" sent a
		// second follow instead of an unfollow.
		const isNowFollowing = !effectiveFollowing(
			targetUser._id,
			targetUser.isFollowing,
		);
		setUsers((prev) =>
			prev.map((u) =>
				u._id === targetUser._id ? { ...u, isFollowing: isNowFollowing } : u,
			),
		);

		try {
			if (isNowFollowing) {
				await followUserDirect(targetUser._id);
			} else {
				await unfollowUserDirect(targetUser._id);
			}
		} catch (error) {
			console.error("Failed to toggle follow", error);
			// Revert
			setUsers((prev) =>
				prev.map((u) =>
					u._id === targetUser._id ? { ...u, isFollowing: !isNowFollowing } : u,
				),
			);
		}
	};

	return (
		<ConfirmModalPortal>
			<AnimatePresence>
				{isOpen && (
					<>
						<OverlayScrim onClose={onClose} label={t("common.close")} />
						<OverlayPanel
							variant="center"
							label={t(
								activeTab === "followers"
									? "profile.followers"
									: "profile.following",
							)}
						>
							{/* THE Tabs component — pill chips, the app's one tab grammar.
							    This was a hand-rolled underline pair, which is exactly
							    the second tab language that control exists to prevent.
							    The counts ride along as badges: "how many" is the
							    question this modal is opened to answer, and it used to
							    make you count rows to find out. The tabs ARE the
							    header row, so the close chip sits beside them. */}
							<OverlayHeader onClose={onClose} closeLabel={t("common.close")}>
								<Tabs
									// Allies first, then Aligned to — the order the
									// profile lists them in. The old array said this in
									// a comment while shipping the opposite; owner
									// review caught the wrong arrangement.
									items={[
										{
											key: "followers" as const,
											label: t("profile.followers"),
											badge: followersCount,
											badgeMax: Number.MAX_SAFE_INTEGER,
										},
										{
											key: "following" as const,
											label: t("profile.alignedTo"),
											badge: followingCount,
											badgeMax: Number.MAX_SAFE_INTEGER,
										},
									]}
									value={activeTab}
									onChange={setActiveTab}
									ariaLabel={t("profile.followers")}
									className="min-w-0 flex-1"
								/>
							</OverlayHeader>

							<div className="relative shrink-0 px-4 pb-3">
								<MagnifyingGlass
									aria-hidden
									size={16}
									className="pointer-events-none absolute left-[30px] top-[12px] text-muted md:left-8 md:top-[16px]"
								/>
								<input
									value={query}
									onChange={(e) => setQuery(e.target.value)}
									placeholder={t("search.placeholder.people")}
									aria-label={t("search.placeholder.people")}
									className="h-10 w-full rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-10 pr-4 font-sans text-[16px] md:h-12 md:pl-11 md:text-[calc(15px*var(--ws-fs))] text-primary outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)]"
								/>
							</div>

							{/* List Content */}
							{/* min-h capped against the viewport: a hard 300px floor
							    plus header overflowed short phones in landscape. */}
							<div className="overflow-y-auto overscroll-contain p-0 flex-1 min-h-[min(300px,40dvh)]">
								{loading ? (
									<div className="flex flex-col">
										{[...Array(5)].map((_, i) => (
											<div
												key={i}
												className="flex items-center gap-3 px-4 py-3"
											>
												<Skeleton className="w-12 h-12 rounded-pill" />
												<div className="flex flex-col gap-1 flex-1">
													<Skeleton className="h-4 w-32" />
													<Skeleton className="h-3 w-20" />
												</div>
												<Skeleton className="h-9 w-24 rounded-pill" />
											</div>
										))}
									</div>
								) : shown.length > 0 ? (
									<div className="flex flex-col py-1">
										{shown.map((user) => (
											<div
												key={user._id}
												className="mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-primary/5 transition-colors cursor-pointer"
												onClick={() => {
													onClose();
												}}
											>
												<Link
													href={`/profile/${user.username}`}
													className="relative h-12 w-12 shrink-0 overflow-hidden rounded-pill bg-raised"
												>
													<SafeAvatar eager src={user.avatar} />
												</Link>
												<div className="flex flex-col flex-1 min-w-0">
													<Link
														href={`/profile/${user.username}`}
														className="font-semibold text-[calc(15px*var(--ws-fs))] md:text-[calc(16px*var(--ws-fs))] truncate flex items-center gap-1 hover:underline font-sans text-primary"
													>
														{user.firstName} {user.lastName}
														<UserBadges
											isVerified={user.isVerified}
											verification={(user as any).verification}
											badges={(user as any).badges}
											size={16}
										/>
													</Link>
													<Link
														href={`/profile/${user.username}`}
														className="text-muted text-[calc(14px*var(--ws-fs))] truncate font-sans"
													>
														@{user.username}
													</Link>
													{user.bio && (
														<p className="text-[calc(13px*var(--ws-fs))] text-muted truncate mt-0.5 font-sans">
															{user.bio}
														</p>
													)}
												</div>
												{currentUser?._id !== user._id && (
													<FollowPill
														following={effectiveFollowing(
															user._id,
															user.isFollowing,
														)}
														onToggle={() => handleFollowToggle(user)}
													/>
												)}
											</div>
										))}
										{hasMore && (
											<button
												type="button"
												onClick={loadMore}
												disabled={loadingMore}
												className="mx-auto my-3 flex h-10 cursor-pointer items-center rounded-pill bg-primary/5 px-5 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 disabled:opacity-60"
											>
												{loadingMore ? "Loading…" : "Show more"}
											</button>
										)}
									</div>
								) : (
									<div className="flex flex-col items-center justify-center gap-3 h-full p-8 text-center text-[calc(15px*var(--ws-fs))] text-muted font-sans">
										<span className="flex h-14 w-14 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline">
											<UserX className="w-6 h-6" />
										</span>
										{/* Real words, not the wire key — this printed
										    "No followers yet." in an app that says Allies. */}
										<p>
											{query.trim()
												? `Nobody here matches "${query.trim()}".`
												: activeTab === "followers"
													? "No Allies yet."
													: "Not aligned to anyone yet."}
										</p>
									</div>
								)}
							</div>
						</OverlayPanel>
					</>
				)}
			</AnimatePresence>
		</ConfirmModalPortal>
	);
}
