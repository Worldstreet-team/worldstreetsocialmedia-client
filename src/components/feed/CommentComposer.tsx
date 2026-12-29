"use client";

import { mainScrollEl } from "@/lib/utils";
import { useCallback, useState, useRef, useEffect } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
	Image as PhImage,
	PaperPlaneRight as PhPaperPlaneRight,
	Smiley as PhSmiley,
	X as PhX,
} from "@phosphor-icons/react";
import { useUser } from "@clerk/nextjs";
import { useAtomValue } from "jotai";
import { userAtom } from "@/store/user.atom";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { sendFormDirect } from "@/lib/upload-direct";
import { useToast } from "@/components/ui/Toast/ToastContext";
import type { EmojiClickData, Theme } from "emoji-picker-react";
import dynamic from "next/dynamic";
// The picker is ~300KB and renders only after someone opens it, so the
// chunk waits for that first render. `Theme` is a runtime enum that would
// pull the whole library back in; it is imported as a type and the values
// it holds ("light" / "dark") are written out at the call site.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
	ssr: false,
});
import { useTheme } from "next-themes";
import clsx from "clsx";
import { collapse, press, staggerItem } from "@/lib/motion-presets";

interface CommentComposerProps {
	postId: string;
	/** Who this box answers — named above the input so it feels like a reply. */
	replyingTo?: string;
	/** A reply in the thread this box answers instead of the post (owner
	 *  pick A + C, 2026-09-28: tapping Reply on a reply aims the pinned box
	 *  at it). Cleared by the chip's close or after it posts. */
	target?: ReplyTarget | null;
	onClearTarget?: () => void;
	/** Both receive the id the reply went to: the post, or the target. */
	onCommentSuccess?: (repliedTo: string) => void;
	onCommentStart?: (repliedTo: string) => void;
	/**
	 * Phones only: sit inline where the thread puts it, then dock to the
	 * bottom of the screen once the reader scrolls past it (owner
	 * 2026-09-09). Desktop keeps the inline box — there is no bottom bar
	 * to dock to and the column never runs out of room.
	 */
	dockOnScroll?: boolean;
	/** Pinned to the bottom of the thread's scroller on every screen size
	 *  (owner 2026-09-28: "let the post your reply be fixed at the bottom").
	 *  Sticky, not fixed, so it stays inside the feed column on a desktop. */
	pinned?: boolean;
}

export interface ReplyTarget {
	id: string;
	name: string;
	username: string;
}

interface MediaItem {
	url: string;
	file: File;
	type: "image" | "video";
}

export const CommentComposer = ({
	replyingTo,
	postId,
	onCommentSuccess,
	onCommentStart,
	dockOnScroll = false,
	pinned = false,
	target = null,
	onClearTarget,
}: CommentComposerProps) => {
	const { user } = useUser();
	// The APP profile's picture, same shared atom as everywhere — Clerk's
	// image only as pre-hydration fallback. Same enforcement as the post
	// composer; this one was still reading Clerk directly.
	const profileUser = useAtomValue(userAtom);
	const [content, setContent] = useState("");
	const [isPosting, setIsPosting] = useState(false);
	const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
	const [showEmojiPicker, setShowEmojiPicker] = useState(false);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const { toast } = useToast();
	// Picker follows the app theme instead of hardcoding dark.
	const { resolvedTheme } = useTheme();

	// The overlay scrim is the click-catcher now; Esc and the scroll lock
	// come from the shared dismiss hook.
	const closeEmoji = useCallback(() => setShowEmojiPicker(false), []);
	useOverlayDismiss(showEmojiPicker, closeEmoji);

	// Aimed at a reply: the keyboard comes up on that answer.
	useEffect(() => {
		if (target) textareaRef.current?.focus();
	}, [target]);

	// Auto-resize textarea
	useEffect(() => {
		if (textareaRef.current) {
			textareaRef.current.style.height = "auto";
			textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
		}
	}, [content]);

	/* ---- Dock to the bottom once it scrolls past (phones only) ---- */
	const hostRef = useRef<HTMLDivElement>(null);
	const barRef = useRef<HTMLDivElement>(null);
	const [docked, setDocked] = useState(false);
	// The bar's natural height, held by the host while the bar is fixed, so
	// the thread does not jump by ~90px at the moment it docks.
	const [hostH, setHostH] = useState<number | undefined>(undefined);
	// How much of the screen the on-screen keyboard is covering. A fixed
	// element sits UNDER the iOS keyboard otherwise, which would hide the
	// box the moment it is tapped.
	const [keyboard, setKeyboard] = useState(0);

	useEffect(() => {
		if (!dockOnScroll) return;
		const host = hostRef.current;
		if (!host) return;

		const phone = window.matchMedia("(max-width: 767px)");
		// The (main) column scrolls inside itself, so the window is NOT the
		// scroller — observing against the viewport root would never fire.
		const root = mainScrollEl();

		let observer: IntersectionObserver | null = null;
		const start = () => {
			observer?.disconnect();
			if (!phone.matches) {
				setDocked(false);
				return;
			}
			observer = new IntersectionObserver(
				([entry]) => {
					// Only dock when it has left through the TOP. Off the
					// bottom means the reader has not reached it yet, and a
					// bar that arrives before its own place in the thread
					// would just be a second composer.
					const top = entry.rootBounds?.top ?? 0;
					const past =
						!entry.isIntersecting &&
						entry.boundingClientRect.bottom <= top;
					if (!past) {
						const h = barRef.current?.offsetHeight;
						if (h) setHostH(h);
					}
					setDocked(past);
				},
				{ root, threshold: 0 },
			);
			observer.observe(host);
		};

		start();
		phone.addEventListener("change", start);
		return () => {
			observer?.disconnect();
			phone.removeEventListener("change", start);
		};
	}, [dockOnScroll]);

	// Ride above the keyboard while docked.
	useEffect(() => {
		if (!docked) return;
		const vv = window.visualViewport;
		if (!vv) return;
		const sync = () => {
			setKeyboard(
				Math.max(0, window.innerHeight - vv.height - vv.offsetTop),
			);
		};
		sync();
		vv.addEventListener("resize", sync);
		vv.addEventListener("scroll", sync);
		return () => {
			vv.removeEventListener("resize", sync);
			vv.removeEventListener("scroll", sync);
			setKeyboard(0);
		};
	}, [docked]);

	const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		if (e.target.files) {
			const files = Array.from(e.target.files);
			// A reply carries up to four images or one video (the gateway's
			// rule): a video replaces whatever was picked, images fill the
			// remaining slots and never join a video.
			const video = files.find((f) => f.type.startsWith("video/"));
			if (video) {
				for (const m of mediaItems) URL.revokeObjectURL(m.url);
				setMediaItems([
					{ url: URL.createObjectURL(video), file: video, type: "video" },
				]);
				if (fileInputRef.current) fileInputRef.current.value = "";
				return;
			}
			const base = mediaItems.filter((m) => m.type === "image");
			const filesToProcess = files
				.filter((f) => f.type.startsWith("image/"))
				.slice(0, 4 - base.length);

			const newItems: MediaItem[] = filesToProcess.map((file) => ({
				url: URL.createObjectURL(file),
				file: file,
				type: "image",
			}));

			setMediaItems([...base, ...newItems]);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	const removeMedia = (index: number) => {
		setMediaItems((prev) => {
			const newItems = [...prev];
			URL.revokeObjectURL(newItems[index].url);
			newItems.splice(index, 1);
			return newItems;
		});
	};

	const onEmojiClick = (emojiData: EmojiClickData) => {
		setContent((prev) => prev + emojiData.emoji);
	};

	const handleSubmit = async () => {
		if ((!content.trim() && mediaItems.length === 0) || isPosting) return;

		const repliedTo = target?.id ?? postId;
		onCommentStart?.(repliedTo);
		setIsPosting(true);
		try {
			// Straight to the gateway (media never rides a server action):
			// text, up to four images or one video, multipart (owner
			// 2026-09-28: "why is it only text people can send in replies").
			const fd = new FormData();
			fd.append("content", content);
			for (const m of mediaItems) {
				fd.append(m.type === "video" ? "video" : "images", m.file);
			}
			const result = await sendFormDirect(`/api/posts/${repliedTo}/reply`, fd);

			if (result.success) {
				setContent("");
				setMediaItems([]);
				setShowEmojiPicker(false);
				toast("Reply posted!", { type: "success" });
				onClearTarget?.();
				onCommentSuccess?.(repliedTo);
			} else {
				toast(result.message || "Failed to post reply", { type: "error" });
			}
		} catch (error) {
			toast("Something went wrong", { type: "error" });
		} finally {
			setIsPosting(false);
		}
	};

	return (
		// The host holds the bar's place in the thread while it is docked.
		<div
			ref={hostRef}
			style={docked ? { height: hostH } : undefined}
			className={clsx(
				pinned &&
					// Above the phone tab bar; flush to the column's foot on a
					// desktop. A solid bar with one rule on top, never a blur.
					"sticky z-sticky bottom-[calc(var(--ws-mobile-nav-h)+var(--ws-safe-bottom)+var(--ws-nav-float))] bg-page md:bottom-0",
			)}
		>
		<div
			ref={barRef}
			className={clsx(
				"relative px-3 py-2 sm:px-4",
				docked &&
					// The bar stacks on top of the tab bar, or on the keyboard
					// when one is open. Solid page ink + a hairline, never a
					// blur: the tab bar underneath is the one sanctioned glass
					// down here, and two blurred panes would stack.
					"fixed inset-x-0 z-sticky bg-page animate-dock md:static",
			)}
			style={
				docked
					? {
							bottom:
								keyboard > 0
									? keyboard
									: "calc(var(--ws-mobile-nav-h) + var(--ws-safe-bottom) + var(--ws-nav-float))",
						}
					: undefined
			}
		>
			{/* The reply card (Figma 03, reply composer): one rounded surface
			    with a hairline edge, the field over its toolbar. Solid, never
			    a blur: the tab bar under it is the one glass down here. */}
			<div className="rounded-3xl bg-surface px-3 pb-2 pt-3 ring-1 ring-inset ring-hairline">
			<AnimatePresence initial={false}>
				{target && (
					<motion.div key={target.id} {...collapse} className="overflow-hidden">
						<div className="mb-1 flex items-center gap-1 pl-[48px] font-sans text-[calc(13px*var(--ws-fs))] text-muted">
							<span className="min-w-0 truncate">
								Replying to{" "}
								<span className="font-medium text-primary">{target.name}</span>
							</span>
							<button
								type="button"
								onClick={onClearTarget}
								aria-label="Reply to the post instead"
								className="-my-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
							>
								<PhX size={14} />
							</button>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
			{replyingTo && !target && (
				<p className="mb-2 pl-[48px] font-sans text-[calc(13px*var(--ws-fs))] text-muted">
					Replying to <span className="font-medium text-primary">@{replyingTo}</span>
				</p>
			)}
			<div className="flex gap-3">
				<div className="shrink-0">
					<div className="relative h-9 w-9 overflow-hidden rounded-pill bg-raised">
						<SafeAvatar
							src={(profileUser as any)?.avatar || user?.imageUrl}
							eager
						/>
					</div>
				</div>
				<div className="flex-1 w-full min-w-0">
					<textarea
						ref={textareaRef}
						value={content}
						onChange={(e) => setContent(e.target.value)}
						placeholder={target ? `Reply to ${target.name}` : "Post your reply"}
						className="w-full resize-none overflow-hidden bg-transparent pt-1.5 font-sans text-[length:max(16px,calc(16px*var(--ws-fs)))] leading-relaxed md:text-[calc(15px*var(--ws-fs))] text-primary caret-[var(--ws-brand-primary)] outline-none placeholder:text-muted"
						rows={1}
					/>

					{/* Media Preview Grid. The region opens instead of snapping the
					    composer taller; the first tile rides that, later ones rise. */}
					<AnimatePresence initial={false}>
						{mediaItems.length > 0 && (
							<motion.div
								key="media-preview"
								{...collapse}
								className="overflow-hidden"
							>
								<div
									className={clsx(
										"grid gap-1.5 mt-3 mb-2 relative",
										mediaItems.length === 1 ? "grid-cols-1" : "grid-cols-2",
									)}
								>
									{/* popLayout: a leaving tile steps out of the grid, so
									    the 2-to-1 column change cannot stack it full width. */}
									<AnimatePresence initial={false} mode="popLayout">
										{mediaItems.map((item, index) => (
											<motion.div
												key={item.url}
												variants={staggerItem}
												initial="hidden"
												animate="show"
												exit="exit"
												className={clsx(
													"relative overflow-hidden rounded-xl bg-raised ring-1 ring-inset ring-hairline",
													mediaItems.length > 1
														? "aspect-square"
														: "aspect-video",
												)}
											>
												{item.type === "video" ? (
													<video
														src={item.url}
														muted
														playsInline
														preload="metadata"
														className="absolute inset-0 h-full w-full object-cover"
													/>
												) : (
													<Image
														src={item.url}
														alt="Preview"
														fill
														className="object-cover"
													/>
												)}
												<button
													type="button"
													onClick={() => removeMedia(index)}
													aria-label="Remove attachment"
													className="absolute top-1.5 right-1.5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill bg-page/60 text-primary backdrop-blur-md transition-colors hover:bg-page/80"
												>
													<PhX size={24} className="w-4 h-4" />
												</button>
											</motion.div>
										))}
									</AnimatePresence>
								</div>
							</motion.div>
						)}
					</AnimatePresence>

					<div className="relative mt-1 flex items-center justify-between">
						<div className="relative -ml-2 flex gap-0.5">
							<motion.button
								{...press}
								type="button"
								onClick={() => fileInputRef.current?.click()}
								aria-label="Attach media"
								className="group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
							>
								<PhImage size={24} className="h-[18px] w-[18px]" />
								<span className="hidden sm:block absolute -bottom-8 left-1/2 -translate-x-1/2 text-[calc(11px*var(--ws-fs))] bg-raised text-primary px-2 py-1 rounded-md shadow-pop opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap font-sans">
									Media
								</span>
							</motion.button>
							<input
								type="file"
								ref={fileInputRef}
								className="hidden"
								accept="image/*,video/*"
								multiple
								onChange={handleImageSelect}
								disabled={isPosting || mediaItems.length >= 4}
							/>

							<motion.button
								{...press}
								type="button"
								onClick={() => setShowEmojiPicker(!showEmojiPicker)}
								aria-label="Insert emoji"
								className={clsx(
									"group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill transition-colors",
									showEmojiPicker
										? "bg-primary/10 text-primary"
										: "text-muted hover:bg-primary/5 hover:text-primary",
								)}
							>
								<PhSmiley size={24} className="h-[18px] w-[18px]" />
								<span className="hidden sm:block absolute -bottom-8 left-1/2 -translate-x-1/2 text-[calc(11px*var(--ws-fs))] bg-raised text-primary px-2 py-1 rounded-md shadow-pop opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap font-sans">
									Emoji
								</span>
							</motion.button>

							{/* A picker, not a modal: bottom sheet on a phone,
							    floating card on desktop, and the page behind
							    stays undimmed there. */}
							<ConfirmModalPortal>
								<AnimatePresence>
									{showEmojiPicker && (
										<>
											<OverlayScrim
												key="emoji-scrim"
												onClose={closeEmoji}
												dim={false}
												label="Close"
											/>
											<OverlayPanel
												key="emoji-panel"
												dragClose={closeEmoji} variant="anchored"
												label="Emoji"
											>
												<OverlayHeader
													title="Emoji"
													onClose={closeEmoji}
												/>
												<div className="ws-emoji-picker min-h-0 flex-1 overflow-hidden px-2 pb-[calc(8px+var(--ws-safe-bottom))]">
													<EmojiPicker
														onEmojiClick={onEmojiClick}
														theme={
															resolvedTheme === "light"
																? ("light" as Theme)
																: ("dark" as Theme)
														}
														width="100%"
														height={360}
														lazyLoadEmojis={true}
													/>
												</div>
											</OverlayPanel>
										</>
									)}
								</AnimatePresence>
							</ConfirmModalPortal>
						</div>

						<motion.button
							{...press}
							type="button"
							onClick={handleSubmit}
							disabled={
								(!content.trim() && mediaItems.length === 0) || isPosting
							}
							className={clsx(
								"flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-pill px-[18px] font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-[background-color,box-shadow,color]",
								isPosting
									? "bg-brand text-brand-on cursor-wait"
									: !content.trim() && mediaItems.length === 0
										? "bg-primary/5 text-subtle ring-1 ring-inset ring-hairline cursor-not-allowed"
										: "bg-brand text-brand-on hover:glow-cta",
							)}
						>
							{isPosting ? (
								<div className="w-4 h-4 border-2 border-brand-on/30 border-t-brand-on rounded-full animate-spin" />
							) : (
								<>
									<span>Reply</span>
									<PhPaperPlaneRight size={24} weight="fill" className="w-3 h-3" />
								</>
							)}
						</motion.button>
					</div>
				</div>
			</div>
			</div>
		</div>
		</div>
	);
};
