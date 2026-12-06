"use client";

import { formatCompact } from "@/lib/utils";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { Download, Eye, Send, Trash2, Volume2, VolumeX, X } from "@/components/ui/icons";

import {
	deleteStoryAction,
	getStoryViewersAction,
	replyToStoryAction,
	viewStoryAction,
} from "@/lib/stories.actions";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { UserBadges } from "@/components/ui/UserBadges";
import { StoryPaywall } from "@/components/feed/StoryPaywall";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useAtomValue } from "jotai";
import { useT } from "@/i18n/client";
import { useOverlayDismiss } from "@/components/ui/Overlay";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
	EASE,
	EASE_GROW,
	EASE_IN,
	OPEN_FROM,
	cssEase,
	press,
	staggerItem,
	staggerParentFast,
	swap,
} from "@/lib/motion-presets";
import { motionReduced } from "@/lib/motion";
import { cancelAnimations, liveRect, originTransform } from "@/lib/origin";

/** Only the rows the viewers sheet can show at once cascade. */
const CASCADE_VIEWERS = 8;

export interface RailStory {
	id: string;
	media: { url: string; type: "image" | "video" };
	caption?: string;
	origin: "upload" | "live";
	streamRef?: string;
	createdAt: string;
	seen: boolean;
	/** The uploader allowed downloads on this story. */
	allowSave?: boolean;
	/** Saves are free: the server already reports these as unlocked. */
	saveFree?: boolean;
	/** This viewer has already paid the unlock (or owns the story). */
	unlocked?: boolean;
}

export interface RailEntry {
	author: {
		_id: string;
		username: string;
		avatar?: string;
		firstName?: string;
		lastName?: string;
		isVerified?: boolean;
		verification?: { tier?: "bronze" | "silver" | "gold" } | null;
		badges?: import("@/components/ui/UserBadges").ProfileBadge[];
	};
	stories: RailStory[];
	hasUnseen: boolean;
	isLive: boolean;
	isSelf: boolean;
}

const STORY_MS = 5_000;

/**
 * Full-screen story playback for one author. Left third = previous, the rest
 * = next; the progress segments up top mirror position. Each story is marked
 * viewed the moment it shows.
 *
 * Replies are DMs: the bar at the bottom sends into the normal conversation
 * with the author, carrying the story as a thumbnail. Auto-advance pauses
 * while the bar has focus, because nobody can type against a five-second
 * timer.
 */
export function StoryViewer({
	entry,
	onClose: closeNow,
	origin,
}: {
	entry: RailEntry;
	onClose: () => void;
	/**
	 * The ring this story was opened from (owner 2026-12-03, prototype port,
	 * PROTOTYPE-NOTES 3.15): the card grows out of it and shrinks back into
	 * it. Without one (or with the ring scrolled away) the card opens with
	 * the plain fade and closes by dropping 40px.
	 */
	origin?: Element | null;
}) {
	const t = useT();
	const backdropRef = useRef<HTMLDivElement | null>(null);
	const cardRef = useRef<HTMLDivElement | null>(null);
	const closingRef = useRef(false);

	// Grow out of the ring: the card is laid over the ring (scaled on both
	// axes, clipped to an ellipse that reads as the circle) and opens out to
	// its own box and corners.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the entrance plays once, from the ring tapped to open it.
	useLayoutEffect(() => {
		const card = cardRef.current;
		const from = liveRect(origin);
		if (!card || !from || motionReduced()) return;
		const to = card.getBoundingClientRect();
		const radius = getComputedStyle(card).borderTopLeftRadius || "0px";
		card.animate(
			[
				{
					transform: originTransform(from, to).transform,
					clipPath: "inset(0px round 50%)",
					opacity: 0.4,
				},
				{ transform: "none", clipPath: `inset(0px round ${radius})`, opacity: 1 },
			],
			{ duration: OPEN_FROM.storyOpen, easing: cssEase(EASE_GROW) },
		);
	}, []);

	// Every close goes back into the ring when it is still on screen, else
	// drops away; the viewer unmounts when that lands.
	const onClose = useCallback(() => {
		if (closingRef.current) return;
		closingRef.current = true;
		const card = cardRef.current;
		// The blurred backdrop fades on its own; fading the whole ground
		// would take the card down with it before it reaches the ring.
		const ground = backdropRef.current;
		if (!card || !ground) {
			closeNow();
			return;
		}
		cancelAnimations(card, ground);
		const reduced = motionReduced();
		const into = reduced ? null : liveRect(origin);
		const ms = reduced
			? OPEN_FROM.fade
			: into
				? OPEN_FROM.storyClose
				: OPEN_FROM.storyPlain;
		ground.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: ms,
			easing: cssEase(EASE),
			fill: "forwards",
		});
		let anim: Animation;
		if (into) {
			const from = card.getBoundingClientRect();
			const radius = getComputedStyle(card).borderTopLeftRadius || "0px";
			anim = card.animate(
				[
					{ transform: "none", clipPath: `inset(0px round ${radius})`, opacity: 1 },
					{ opacity: 1, offset: 0.6 },
					{
						transform: originTransform(into, from).transform,
						clipPath: "inset(0px round 50%)",
						opacity: 0,
					},
				],
				{ duration: ms, easing: cssEase(EASE), fill: "forwards" },
			);
		} else if (!reduced) {
			anim = card.animate(
				[
					{ transform: "none", opacity: 1 },
					{ transform: "translateY(40px) scale(0.92)", opacity: 0 },
				],
				{ duration: ms, easing: cssEase(EASE_IN), fill: "forwards" },
			);
		} else {
			anim = card.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: ms,
				fill: "forwards",
			});
		}
		const done = () => closeNow();
		anim.finished.then(done, done);
	}, [closeNow, origin]);
	const { toast } = useToast();
	// Screen-class surface: Android back / iOS swipe-back dismiss the viewer
	// instead of leaving the app (mounted only while open, so `true`).
	useOverlayDismiss(true, onClose, { backSentinel: true });
	const [index, setIndex] = useState(() =>
		Math.max(
			0,
			entry.stories.findIndex((s) => !s.seen),
		),
	);
	const story = entry.stories[index];
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	// Sound-first playback: voice stories are waveform videos, so a hard-muted
	// player would make them silent. Try unmuted (the viewer opens from a
	// click, which usually satisfies autoplay policy) and fall back to muted
	// with the toggle available.
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const [muted, setMuted] = useState(false);

	const [reply, setReply] = useState("");
	const [replyBusy, setReplyBusy] = useState(false);
	const [typing, setTyping] = useState(false);
	// Unlock state is per story id, so paying for one slide does not unlock
	// its neighbours.
	const [unlockedIds, setUnlockedIds] = useState<Set<string>>(
		() => new Set(entry.stories.filter((s) => s.unlocked).map((s) => s.id)),
	);
	/**
	 * Who watched this story. The gateway has served this since stories
	 * shipped and `getStoryViewersAction` existed — nothing ever called it, so
	 * the answer to "who saw my story" was unreachable from the UI.
	 * Owner-only: the endpoint 403s anyone who is not the author.
	 */
	const [viewers, setViewers] = useState<
		{
			id: string;
			username: string;
			avatar: string;
			isVerified: boolean;
			name: string;
		}[]
	>([]);
	const [viewsCount, setViewsCount] = useState(0);
	const [viewersOpen, setViewersOpen] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [viewersLoading, setViewersLoading] = useState(false);

	const [paywall, setPaywall] = useState<null | { fromScreenshot: boolean }>(
		null,
	);

	const frozen = typing || paywall !== null;

	const advance = useCallback(
		(dir: 1 | -1) => {
			setIndex((i) => {
				const next = i + dir;
				if (next < 0) return 0;
				if (next >= entry.stories.length) {
					onClose();
					return i;
				}
				return next;
			});
		},
		[entry.stories.length, onClose],
	);

	/**
	 * Delete this slide. The viewer has to react in place: if there are other
	 * slides we move to one, and only close when the last is gone — dropping
	 * the reader back to the feed after deleting one of five would lose their
	 * place for no reason.
	 */
	const removeStory = async () => {
		if (!story || deleting) return;
		setDeleting(true);
		const res = await deleteStoryAction(story.id);
		setDeleting(false);
		setConfirmDelete(false);
		if (!res.success) {
			toast(res.message ?? t("story.deleteFailed"), { type: "error" });
			return;
		}
		toast(t("story.deleted"), { type: "success" });
		entry.stories.splice(index, 1);
		if (entry.stories.length === 0) {
			onClose();
			return;
		}
		setIndex((i) => Math.min(i, entry.stories.length - 1));
	};

	// Your own story: load who has seen it. Per slide, because each one has
	// its own audience — the count on slide 3 is not the count on slide 1.
	useEffect(() => {
		if (!entry.isSelf || !story) return;
		let cancelled = false;
		setViewers([]);
		setViewsCount(0);
		setViewersLoading(true);
		void getStoryViewersAction(story.id).then((res) => {
			if (cancelled) return;
			setViewers(res.viewers);
			setViewsCount(res.viewsCount);
			setViewersLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [entry.isSelf, story?.id]);

	useEffect(() => {
		if (!story) return;
		void viewStoryAction(story.id);
		if (story.media.type === "image") {
			// The timer only runs while nothing needs the frame held still.
			if (!frozen) {
				timerRef.current = setTimeout(() => advance(1), STORY_MS);
			}
			return () => {
				if (timerRef.current) clearTimeout(timerRef.current);
			};
		}
		const video = videoRef.current;
		if (video) {
			if (frozen) {
				video.pause();
				return;
			}
			video.muted = muted;
			video.play().catch(() => {
				// Autoplay with sound was blocked — restart muted.
				video.muted = true;
				setMuted(true);
				video.play().catch(() => {});
			});
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: `muted` toggles on the element directly; re-running would restart playback.
	}, [story, advance, frozen]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				if (paywall) setPaywall(null);
				else onClose();
				return;
			}
			if (typing) return;
			if (e.key === "ArrowRight") advance(1);
			if (e.key === "ArrowLeft") advance(-1);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [advance, onClose, typing, paywall]);

	// Screenshot deterrence, honestly scoped: PrintScreen is detectable on
	// Windows and surfaces the paywall; macOS and phone screenshots never
	// reach the page, so the real protection is that saving goes through the
	// unlock. Right-click save and drag are blocked below for the same reason.
	useEffect(() => {
		const onKeyUp = (e: KeyboardEvent) => {
			if (e.key === "PrintScreen" && story && !unlockedIds.has(story.id)) {
				setPaywall({ fromScreenshot: true });
			}
		};
		window.addEventListener("keyup", onKeyUp);
		return () => window.removeEventListener("keyup", onKeyUp);
	}, [story, unlockedIds]);

	const sendReply = async () => {
		const text = reply.trim();
		if (!text || replyBusy || !story) return;
		setReplyBusy(true);
		const res = await replyToStoryAction(story.id, text);
		setReplyBusy(false);
		if (res.success) {
			setReply("");
			toast(t("story.replySent"), { type: "success" });
		} else {
			toast(res.message ?? t("story.replySent"), { type: "error" });
		}
	};

	const download = async (url: string) => {
		try {
			const blob = await fetch(url).then((r) => r.blob());
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = `worldstreet-story-${story?.id ?? "media"}`;
			a.click();
			URL.revokeObjectURL(a.href);
			toast(t("story.unlock.done"), { type: "success" });
		} catch {
			// Cross-origin without CORS: open in a tab as the fallback.
			window.open(url, "_blank", "noopener");
		}
	};

	if (!story) return null;
	const name =
		entry.author.firstName || entry.author.lastName
			? `${entry.author.firstName ?? ""} ${entry.author.lastName ?? ""}`.trim()
			: entry.author.username;
	const canSave = Boolean(story.allowSave) || entry.isSelf;
	const isUnlocked = entry.isSelf || unlockedIds.has(story.id);

	return (
		<AnimatePresence>
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				exit={{ opacity: 0 }}
				transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
				className="fixed inset-0 z-modal flex items-center justify-center overflow-hidden"
				onClick={onClose}
			>
				{/* The story itself, out of focus, as the ground. It is the
				    same asset the frame is already showing, so it costs one
				    extra paint and no extra fetch. Video falls back to a flat
				    field rather than decoding a second stream. */}
				<div ref={backdropRef} aria-hidden className="absolute inset-0">
					{story.media.type === "image" ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img
							src={story.media.url}
							alt=""
							className="h-full w-full scale-125 object-cover blur-2xl"
							draggable={false}
						/>
					) : null}
					{/* Flat veil, not a gradient — enough to hold white text on
					    any photo without the ground turning glossy. */}
					<div className="absolute inset-0 bg-[#0c0a09]/70" />
				</div>

				<div
					ref={cardRef}
					className="relative h-full w-full select-none overflow-hidden bg-black sm:h-[86vh] sm:w-[420px] sm:rounded-2xl"
					onClick={(e) => e.stopPropagation()}
					onContextMenu={(e) => e.preventDefault()}
				>
					{/* progress segments */}
					<div className="absolute top-0 inset-x-0 z-20 flex gap-1 p-2.5">
						{entry.stories.map((s, i) => (
							<div
								key={s.id}
								className="h-0.5 flex-1 overflow-hidden rounded-pill bg-white/30"
							>
								<div
									className="h-full bg-white"
									style={{
										width: i < index ? "100%" : i > index ? "0%" : undefined,
										animation:
											i === index && story.media.type === "image" && !frozen
												? `ws-story-fill ${STORY_MS}ms linear forwards`
												: undefined,
									}}
								/>
							</div>
						))}
					</div>

					{/* Header sits on a flat band: white-on-photo needs a floor,
					    and a band holds it without the top-light gradient the
					    old chrome used. */}
					<div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-[#0c0a09]/45" />

					{/* header */}
					<div className="absolute top-5 inset-x-0 z-20 flex items-center gap-2.5 px-3">
						<div className="relative w-8 h-8 rounded-pill overflow-hidden shrink-0 ring-1 ring-white/20">
							<SafeAvatar src={entry.author.avatar} className="object-cover" alt={entry.author.username} />
						</div>
						<span className="flex min-w-0 flex-col leading-tight">
							<span className="flex min-w-0 items-center gap-1">
								<span className="min-w-0 truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-white">
									{name}
								</span>
								<UserBadges
									isVerified={entry.author.isVerified}
									verification={entry.author.verification}
									badges={entry.author.badges as any}
									size={13}
								/>
							</span>
							<span className="font-sans text-[calc(12px*var(--ws-fs))] text-white/60">
								@{entry.author.username}
							</span>
						</span>
						<span className="ml-auto flex items-center">
							{story.media.type === "video" && (
								<button
									type="button"
									onClick={() => {
										const next = !muted;
										setMuted(next);
										if (videoRef.current) videoRef.current.muted = next;
									}}
									aria-label={muted ? "Unmute" : "Mute"}
									className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-white/80 transition-colors hover:bg-white/15 hover:text-white"
								>
									{/* The person's own toggle: the glyph rolls rather than blinks. */}
									<span className="relative inline-flex">
										<AnimatePresence mode="popLayout" initial={false}>
											<motion.span
												key={muted ? "muted" : "sound"}
												{...swap}
												className="inline-flex"
											>
												{muted ? (
													<VolumeX className="w-5 h-5" />
												) : (
													<Volume2 className="w-5 h-5" />
												)}
											</motion.span>
										</AnimatePresence>
									</span>
								</button>
							)}
							{canSave && (
								<button
									type="button"
									onClick={() =>
										isUnlocked
											? void download(story.media.url)
											: setPaywall({ fromScreenshot: false })
									}
									aria-label={t("story.download")}
									className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-white/80 transition-colors hover:bg-white/15 hover:text-white"
								>
									<Download className="w-5 h-5" />
								</button>
							)}
							<button
								type="button"
								onClick={onClose}
								aria-label="Close"
								className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-white/80 transition-colors hover:bg-white/15 hover:text-white"
							>
								<X className="w-5 h-5" />
							</button>
						</span>
					</div>

					{/* media */}
					{story.media.type === "video" ? (
						<video
							key={story.id}
							ref={videoRef}
							src={story.media.url}
							className="absolute inset-0 h-full w-full object-cover"
							autoPlay
							playsInline
							muted={muted}
							onEnded={() => advance(1)}
							onContextMenu={(e) => e.preventDefault()}
							controlsList="nodownload"
						/>
					) : (
						// eslint-disable-next-line @next/next/no-img-element
						<img
							key={story.id}
							src={story.media.url}
							alt={story.caption ?? ""}
							className="absolute inset-0 h-full w-full object-cover"
							draggable={false}
							onContextMenu={(e) => e.preventDefault()}
						/>
					)}

					{/* Attribution watermark: the POSTER's handle tiled over the
					    frame, so a screenshot that travels still credits whose
					    story it is. It shows the author, never the person
					    watching — tiling the viewer's own handle read as if you
					    were being tagged on someone else's story.
					    Fixed white, NOT `text-primary`: this chrome is dark in both
					    themes, so the theme-following token painted the mark in
					    near-black ink for anyone on light mode and it disappeared
					    entirely. It also has to survive a bright frame, hence the
					    shadow — a mark nobody can see credits nobody. */}
					{entry.author.username &&
						// Author's choice travels with the story; absent (old
						// stories) means enabled — what they were getting.
						(story as any).watermark?.enabled !== false && (
						<div
							aria-hidden
							className="pointer-events-none absolute inset-0 z-[15] overflow-hidden opacity-[0.17]"
							style={{ transform: "rotate(-24deg) scale(1.5)" }}
						>
							<div className="flex h-full flex-col justify-around">
								{[0, 1, 2, 3, 4, 5].map((row) => (
									<div
										key={row}
										className="flex gap-10 whitespace-nowrap font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-white"
										style={{
											marginLeft: row % 2 ? "-60px" : "0",
											textShadow: "0 1px 2px rgba(0,0,0,0.55)",
										}}
									>
										{[0, 1, 2, 3].map((col) => (
											<span key={col}>
												{(story as any).watermark?.text ||
													`@${entry.author.username}`}
											</span>
										))}
									</div>
								))}
							</div>
						</div>
					)}

					{story.caption && (
						<div className="absolute bottom-[74px] inset-x-0 z-20 px-4">
							<p className="text-center text-[calc(14px*var(--ws-fs))] text-white font-sans bg-black/55 rounded-xl px-3.5 py-2">
								{story.caption}
							</p>
						</div>
					)}

					{/* tap zones sit under the reply bar and header */}
					<button
						type="button"
						aria-label="Previous story"
						className="absolute inset-y-0 left-0 w-1/3 z-10 cursor-pointer"
						onClick={() => advance(-1)}
					/>
					<button
						type="button"
						aria-label="Next story"
						className="absolute inset-y-0 right-0 w-2/3 z-10 cursor-pointer"
						onClick={() => advance(1)}
					/>

					{/* Your own story gets the audience where the reply bar would be
					    — the bottom strip is otherwise dead space on your own
					    slides, and "who saw this" is the only thing you open your
					    own story to find out. */}
					{entry.isSelf && (
						<div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 bg-gradient-to-t from-black via-black/70 to-transparent px-3 pb-3 pt-6">
							<button
								type="button"
								onClick={() => viewsCount > 0 && setViewersOpen(true)}
								disabled={viewsCount === 0}
								className={clsx(
									"flex h-11 w-full items-center justify-center gap-2 rounded-pill font-sans text-[calc(14px*var(--ws-fs))] font-medium transition-colors",
									viewsCount > 0
										? "cursor-pointer bg-white/10 text-white ring-1 ring-inset ring-white/20 hover:bg-white/15"
										: "text-white/45",
								)}
							>
								<Eye className="h-[18px] w-[18px]" />
								{viewersLoading ? (
									<span className="text-white/60">{t("story.viewersLoading")}</span>
								) : (
									<>
										{/* tabular-nums: a count that changes as people watch. */}
										<span className="tabular-nums">{formatCompact(viewsCount)}</span>
										<span>
											{viewsCount === 1
												? t("story.viewer")
												: t("story.viewers")}
										</span>
									</>
								)}
							</button>
							{/* Destructive, so it is an icon with a confirm rather than a
							    second wide button competing with the count. */}
							<button
								type="button"
								onClick={() => setConfirmDelete(true)}
								disabled={deleting}
								aria-label={t("story.delete")}
								className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-white/10 text-white/75 ring-1 ring-inset ring-white/20 transition-colors hover:bg-white/15 hover:text-danger disabled:cursor-default"
							>
								{deleting ? (
									<span className="h-4 w-4 animate-spin rounded-pill border-2 border-current/30 border-t-current" />
								) : (
									<Trash2 className="h-[18px] w-[18px]" />
								)}
							</button>
						</div>
					)}

					<ConfirmModal
						isOpen={confirmDelete}
						onClose={() => setConfirmDelete(false)}
						onConfirm={() => void removeStory()}
						title={t("story.delete")}
						message={t("story.deleteConfirm")}
						confirmText={t("story.delete")}
						isDestructive
					/>

					{/* The list itself. A sheet rather than a route: you are mid-story
					    and must come back to it, which a navigation would break. */}
					<AnimatePresence>
						{viewersOpen && (
							<motion.div
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
								className="absolute inset-0 z-30 flex flex-col justify-end"
							>
								<button
									type="button"
									aria-label={t("fab.close")}
									onClick={() => setViewersOpen(false)}
									className="absolute inset-0 cursor-default bg-scrim"
								/>
								<motion.div
									initial={{ y: 24 }}
									animate={{ y: 0 }}
									exit={{ y: 24 }}
									transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
									className="glass-frost relative max-h-[62%] overflow-y-auto overscroll-contain rounded-t-2xl pb-3 backdrop-blur-2xl backdrop-saturate-150"
								>
									<div className="glass-frost sticky top-0 flex items-center gap-2 px-4 pb-2 pt-4">
										<Eye className="h-4 w-4 text-muted" />
										<span className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">
											<span className="tabular-nums">{formatCompact(viewsCount)}</span>{" "}
											{viewsCount === 1 ? t("story.viewer") : t("story.viewers")}
										</span>
									</div>
									{/* Opening the sheet lands the audience in a quick cascade. The
									    parent mounts with the sheet, so a re-render never replays it. */}
									<motion.div
										variants={staggerParentFast}
										initial="hidden"
										animate="show"
									>
									{viewers.map((v, i) => (
										<motion.a
											key={v.id}
											variants={i < CASCADE_VIEWERS ? staggerItem : undefined}
											href={`/profile/${v.username}`}
											className="mx-1.5 flex items-center gap-3 rounded-[10px] px-2.5 py-2.5 transition-colors hover:bg-primary/5"
										>
											<span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-pill bg-raised">
												<SafeAvatar src={v.avatar} />
											</span>
											<span className="min-w-0 flex-1">
												<span className="flex items-center gap-1">
													<span className="truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">
														{v.name || v.username}
													</span>
													<UserBadges
														isVerified={v.isVerified}
														verification={(v as any).verification}
														size={13}
													/>
												</span>
												<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
													@{v.username}
												</span>
											</span>
										</motion.a>
										))}
										</motion.div>
									{/* The count can exceed the list: viewers is a capped
									    populate, and an account deleted since watching leaves
									    a view with nobody to show. */}
									{viewers.length === 0 && (
										<p className="px-4 py-6 text-center font-sans text-[calc(13px*var(--ws-fs))] text-subtle">
											{t("story.viewersEmpty")}
										</p>
									)}
								</motion.div>
							</motion.div>
						)}
					</AnimatePresence>

					{/* reply bar: a DM in place. Not shown on your own stories. */}
					{!entry.isSelf && (
						<div className="absolute bottom-0 inset-x-0 z-20 flex items-center gap-2 bg-gradient-to-t from-black via-black/70 to-transparent px-3 pb-3 pt-6">
							<input
								value={reply}
								onChange={(e) => setReply(e.target.value)}
								onFocus={() => setTyping(true)}
								onBlur={() => setTyping(false)}
								onKeyDown={(e) => {
									if (e.key === "Enter") void sendReply();
									e.stopPropagation();
								}}
								placeholder={t("story.replyPlaceholder").replace("{name}", name)}
								className="h-11 min-w-0 flex-1 rounded-pill bg-transparent px-4 font-sans text-base text-[#fafaf9] caret-[var(--ws-brand-primary)] outline-none ring-1 ring-inset ring-[#fafaf9]/45 transition-[box-shadow,background-color] placeholder:text-[#fafaf9]/70 focus:bg-[#fafaf9]/[0.06] focus:ring-[#fafaf9] sm:text-[calc(15px*var(--ws-fs))]"
							/>
							<motion.button
								{...press}
								type="button"
								onClick={() => void sendReply()}
								disabled={!reply.trim() || replyBusy}
								aria-label={t("story.replySent")}
								className={
									reply.trim() && !replyBusy
										? "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-brand text-brand-on transition-[background-color,box-shadow] hover:glow-cta"
										: "flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-white/10 text-white/45"
								}
							>
								{replyBusy ? (
									<span className="h-4 w-4 animate-spin rounded-pill border-2 border-current/30 border-t-current" />
								) : (
									<Send className="h-[18px] w-[18px]" />
								)}
							</motion.button>
						</div>
					)}

					<AnimatePresence>
						{paywall && (
							<StoryPaywall
								storyId={story.id}
								fromScreenshot={paywall.fromScreenshot}
								onUnlocked={(url) => {
									setUnlockedIds((prev) => new Set(prev).add(story.id));
									setPaywall(null);
									void download(url);
								}}
								onClose={() => setPaywall(null)}
							/>
						)}
					</AnimatePresence>
				</div>
				<style>{`@keyframes ws-story-fill { from { width: 0% } to { width: 100% } }`}</style>
			</motion.div>
		</AnimatePresence>
	);
}
