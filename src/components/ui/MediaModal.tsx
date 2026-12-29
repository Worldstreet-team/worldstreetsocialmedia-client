"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { useImageZoom } from "@/hooks/useImageZoom";
import { OverlayHeader, useOverlayDismiss } from "@/components/ui/Overlay";
import { press, swap } from "@/lib/motion-presets";

export interface MediaItem {
	url: string;
	type: "image" | "video";
}

interface MediaModalProps {
	isOpen: boolean;
	onClose: () => void;
	media: MediaItem[];
	initialIndex?: number;
}

/**
 * The DM lightbox — images and video, full-bleed.
 *
 * Deliberately NOT an `OverlayPanel`: full-bleed media is not a plate, and it
 * needs an opaque ground rather than the grammar's 50% wash. It does take the
 * grammar's close chip (`OverlayHeader`) and `useOverlayDismiss` for Escape
 * and the scroll lock; the arrow keys stay local.
 */
export default function MediaModal({
	isOpen,
	onClose,
	media,
	initialIndex = 0,
}: MediaModalProps) {
	const [currentIndex, setCurrentIndex] = useState(initialIndex);
	const zoomApi = useImageZoom();

	// Screen-class surface: Android back and iOS swipe-back close it.
	useOverlayDismiss(isOpen, onClose, { backSentinel: true });

	/** Drag-to-dismiss for images (video keeps its native controls: a drag
	 *  there would fight the seek bar). Same mechanics as ImageModal. */
	const [pullY, setPullY] = useState(0);
	const [dragging, setDragging] = useState(false);
	const gestureRef = useRef<{
		x: number;
		y: number;
		intent: "none" | "v" | "off";
	} | null>(null);
	const lastMoveRef = useRef<{ y: number; t: number }>({ y: 0, t: 0 });
	const velocityRef = useRef(0);

	const onImgTouchStart = (e: React.TouchEvent) => {
		zoomApi.handlers.onTouchStart(e);
		if (e.touches.length !== 1 || zoomApi.zoomed) {
			gestureRef.current = { x: 0, y: 0, intent: "off" };
			return;
		}
		const t = e.touches[0];
		gestureRef.current = { x: t.clientX, y: t.clientY, intent: "none" };
		lastMoveRef.current = { y: t.clientY, t: Date.now() };
		velocityRef.current = 0;
	};
	const onImgTouchMove = (e: React.TouchEvent) => {
		zoomApi.handlers.onTouchMove(e);
		const g = gestureRef.current;
		if (!g || g.intent === "off" || zoomApi.zoomed || e.touches.length !== 1)
			return;
		const t = e.touches[0];
		const dx = t.clientX - g.x;
		const dy = t.clientY - g.y;
		if (g.intent === "none") {
			if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
			g.intent = Math.abs(dy) >= Math.abs(dx) ? "v" : "off";
			if (g.intent === "v") setDragging(true);
			else return;
		}
		const now = Date.now();
		const last = lastMoveRef.current;
		if (now > last.t)
			velocityRef.current = (t.clientY - last.y) / (now - last.t);
		lastMoveRef.current = { y: t.clientY, t: now };
		setPullY(dy >= 0 ? dy : dy * 0.25);
	};
	const onImgTouchEnd = (e: React.TouchEvent) => {
		zoomApi.handlers.onTouchEnd(e);
		const g = gestureRef.current;
		if (!g || e.touches.length > 0) return;
		gestureRef.current = null;
		if (g.intent === "v") {
			setDragging(false);
			if (pullY > 130 || (pullY > 40 && velocityRef.current > 0.6)) onClose();
			else setPullY(0);
		}
	};

	useEffect(() => {
		if (isOpen) setCurrentIndex(initialIndex);
	}, [isOpen, initialIndex]);

	const handleNext = useCallback(
		(e?: React.MouseEvent) => {
			e?.stopPropagation();
			setCurrentIndex((prev) => (prev + 1) % media.length);
		},
		[media.length],
	);

	const handlePrev = useCallback(
		(e?: React.MouseEvent) => {
			e?.stopPropagation();
			setCurrentIndex((prev) => (prev - 1 + media.length) % media.length);
		},
		[media.length],
	);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (!isOpen) return;
			if (e.key === "ArrowRight") handleNext();
			if (e.key === "ArrowLeft") handlePrev();
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [isOpen, handleNext, handlePrev]);

	if (!isOpen) return null;

	const currentItem = media[currentIndex];

	return (
		<AnimatePresence>
			{isOpen && (
				<motion.div
					key="media-modal"
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
					className="fixed inset-0 h-[100dvh] z-modal flex items-center justify-center"
					onClick={(e) => {
						e.stopPropagation();
						onClose();
					}}
				>
					{/* Navigation Arrows */}
					{/* The wrapper holds the position and the button takes the
					    press: framer owns the button's inline transform, and the
					    centring translate must not share an element with it. */}
					{media.length > 1 && (
						<>
							<div className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-10">
								<motion.button
									type="button"
									onClick={handlePrev}
									aria-label="Previous item"
									{...press}
									className="w-12 h-12 flex items-center justify-center text-primary bg-surface/70 hover:bg-raised/90 ring-1 ring-inset ring-hairline backdrop-blur-md rounded-pill transition-colors cursor-pointer"
								>
									<ChevronLeft className="w-6 h-6" />
								</motion.button>
							</div>
							<div className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10">
								<motion.button
									type="button"
									onClick={handleNext}
									aria-label="Next item"
									{...press}
									className="w-12 h-12 flex items-center justify-center text-primary bg-surface/70 hover:bg-raised/90 ring-1 ring-inset ring-hairline backdrop-blur-md rounded-pill transition-colors cursor-pointer"
								>
									<ChevronRight className="w-6 h-6" />
								</motion.button>
							</div>
						</>
					)}

					<div
						aria-hidden
						className="absolute inset-0 -z-10 bg-page"
						style={{ opacity: Math.max(0.3, 1 - pullY / 480) }}
					/>
					{/* Media Container */}
					<div
						className="relative w-full h-full flex items-center justify-center px-16 py-16 sm:p-4 md:p-10"
						onClick={(e) => e.stopPropagation()} // Prevent closing when clicking on media area
					>
						{currentItem.type === "image" ? (
							<motion.img
								key={`image-${currentIndex}`}
								src={currentItem.url}
								alt={`Media ${currentIndex + 1}`}
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
								onTouchStart={onImgTouchStart}
								onTouchMove={onImgTouchMove}
								onTouchEnd={onImgTouchEnd}
								style={{
									transform: `translateY(${pullY}px) translate(${zoomApi.zoom.x}px, ${zoomApi.zoom.y}px) scale(${zoomApi.zoom.scale})`,
									transition:
										zoomApi.zoomed || dragging
											? "none"
											: "transform 180ms var(--ws-ease)",
									touchAction: "none",
								}}
								className="max-h-full max-w-full object-contain rounded-lg select-none"
								draggable={false}
							/>
						) : (
							<motion.video
								key={`video-${currentIndex}`}
								src={currentItem.url}
								controls
								/* The policy VideoPlayer has always had: the browser's own
								   menu offers "Save video as" and routes around us. */
								controlsList="nodownload"
								autoPlay
								// A clip runs until it is closed (owner 2026-09-11): one
								// that stops on its last frame reads as broken, the same
								// ruling the feed player already follows.
								loop
								/* iOS refuses autoplay outright without `muted`, and
								   yanks any playing video into the native fullscreen
								   player without `playsInline` — this element had
								   neither, so every DM video was dead on iPhone
								   (iOS audit 2026-09-01). */
								muted
								playsInline
								ref={(el) => {
									// The muted ATTRIBUTE, which React omits and
									// iOS's autoplay gate requires.
									if (el) {
										el.defaultMuted = true;
										el.setAttribute("muted", "");
									}
								}}
								initial={{ opacity: 0, scale: 0.98 }}
								animate={{ opacity: 1, scale: 1 }}
								exit={{ opacity: 0, scale: 0.98 }}
								transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
								className="max-h-full max-w-full object-contain rounded-lg"
							/>
						)}

						{/* Counter */}
						{media.length > 1 && (
							<div className="absolute bottom-6 left-1/2 -translate-x-1/2 overflow-hidden bg-raised/90 text-primary ring-1 ring-inset ring-hairline px-3 py-1 rounded-pill text-[calc(13px*var(--ws-fs))] font-medium font-sans tabular-nums">
								{/* Only the index rolls; the total stands still. */}
								<span className="relative inline-flex">
									<AnimatePresence mode="popLayout" initial={false}>
										<motion.span
											key={currentIndex}
											{...swap}
											className="inline-block"
										>
											{currentIndex + 1}
										</motion.span>
									</AnimatePresence>
								</span>{" "}
								/ {media.length}
							</div>
						)}
					</div>
				</motion.div>
			)}
			{isOpen && (
				/* The grammar's close chip, on its own click-through layer: the
				   strip beside it still dismisses like the rest of the ground,
				   and the chip's own click never doubles back into it. */
				<div
					key="media-modal-chrome"
					className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top,0px)] z-modal [&_button]:pointer-events-auto"
				>
					<OverlayHeader onClose={onClose} closeLabel="Close media viewer">
						<span className="flex-1" aria-hidden />
					</OverlayHeader>
				</div>
			)}
		</AnimatePresence>
	);
}
