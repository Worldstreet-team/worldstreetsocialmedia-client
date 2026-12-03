"use client";

import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PulsePill } from "./Toast";
import type { PulseEntry } from "./ToastContext";

interface ToastContainerProps {
	/** What the Pulse says right now, or nothing. */
	current: PulseEntry | null;
	/** Another message is queued behind this one. */
	waiting: boolean;
	onDismiss: (key: string) => void;
}

/**
 * The Pulse's dock (owner 2026-12-03, prototype port, PROTOTYPE-NOTES 3.13).
 *
 * Toasts used to pin to whichever screen corner each call asked for and
 * stack there; the notification island hung off the bell; the feed's
 * "N new posts" stuck under the tabs. Now there is ONE pill, at the top
 * centre of the main column: centred over the feed column on a desktop
 * (never the viewport, which is off-centre with the rails), under the
 * header on a phone. A new message morphs the same pill rather than
 * stacking a second one.
 *
 * Desktop: 16px below the top of the viewport (the top bar is gone,
 * Round 2), still centred over the column. Phone: under the mobile header.
 *
 * Placed by measuring `#main-content` (MainShell), the visible copy of it,
 * whenever the pill shows or the window resizes. A route without that
 * column (Messages, Explore) gets the top centre of the screen.
 */

/** A queued message never cuts the one showing short of this. */
const MIN_SHOW_MS = 1600;
const GAP = 12;
const GUTTER = 16;
/** Desktop: the pill floats this far below the top of the viewport. The
 *  64px top bar is gone (owner 2026-12-03, prototype port, Round 2), so it
 *  no longer sits under a header; the prototype's dock is 16px down. */
const DESKTOP_TOP = 16;
/** Mirrors `PHONE_QUERY`'s width half: under md the column runs under the
 *  mobile header and the pill sits beneath it. */
const DESKTOP_QUERY = "(min-width: 768px)";

type Place = { top: number; left: number; width: number };

function measure(): Place | null {
	const main = Array.from(
		document.querySelectorAll<HTMLElement>("#main-content"),
	).find((el) => el.getClientRects().length > 0);
	if (!main) return null;
	const r = main.getBoundingClientRect();
	if (r.width < 240) return null;
	if (window.matchMedia(DESKTOP_QUERY).matches) {
		return {
			top: Math.max(0, r.top) + DESKTOP_TOP,
			left: r.left + GUTTER,
			width: r.width - GUTTER * 2,
		};
	}
	// On a phone the column runs under the fixed header and pads itself
	// clear of it; the padding is where the header ends.
	const pad = Number.parseFloat(getComputedStyle(main).paddingTop) || 0;
	return {
		top: Math.max(0, r.top) + pad + GAP,
		left: r.left + GUTTER,
		width: r.width - GUTTER * 2,
	};
}

function dialogOpen() {
	return Boolean(
		document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]'),
	);
}

export const ToastContainer = ({ current, waiting, onDismiss }: ToastContainerProps) => {
	const [place, setPlace] = useState<Place | null>(null);
	const [held, setHeld] = useState(false);
	const pillRef = useRef<HTMLDivElement | null>(null);

	// ── placement ──
	const showing = current !== null;
	const key = current?.key;
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure for every new message (the route may have changed under it)
	useLayoutEffect(() => {
		if (!showing) return;
		const update = () => setPlace(measure());
		update();
		window.addEventListener("resize", update);
		return () => window.removeEventListener("resize", update);
	}, [showing, key]);

	// ── time: shown-time only; hover or focus holds it ──
	const accrued = useRef(0);
	const startedAt = useRef(0);
	// Every new or updated entry starts its own clock: a fresh notification
	// joining the island holds it, like the island always did.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the entry's identity is the trigger
	useEffect(() => {
		accrued.current = 0;
		startedAt.current = performance.now();
	}, [current]);

	useEffect(() => {
		if (!current?.duration || current.card || held) return;
		startedAt.current = performance.now();
		let left = current.duration - accrued.current;
		if (waiting) {
			// Queue, never stack: the next message waits until this one has
			// been readable for a moment, then takes the pill.
			left = Math.min(left, Math.max(0, MIN_SHOW_MS - accrued.current));
		}
		const k = current.key;
		const id = window.setTimeout(() => onDismiss(k), Math.max(0, left));
		return () => {
			window.clearTimeout(id);
			// Bank the time it was shown, so a hover or a re-run resumes the
			// countdown instead of restarting it.
			accrued.current += performance.now() - startedAt.current;
		};
	}, [current, held, waiting, onDismiss]);

	// A pill that leaves while hovered must not leave the next one frozen.
	useEffect(() => {
		if (!showing) setHeld(false);
	}, [showing]);

	// ── Escape dismisses (or folds the card); outside click folds the card ──
	const dismissCurrent = useCallback(() => {
		if (!current) return false;
		if (current.card && current.onCollapse) {
			current.onCollapse();
			return true;
		}
		if (current.dismissible) {
			onDismiss(current.key);
			return true;
		}
		return false;
	}, [current, onDismiss]);

	useEffect(() => {
		if (!current) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			const inside = pillRef.current?.contains(document.activeElement) ?? false;
			// Escape belongs to an open dialog first; the Pulse only takes it
			// when focus is on the pill or nothing else is listening.
			if (!inside && dialogOpen()) return;
			if (dismissCurrent() && inside) e.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [current, dismissCurrent]);

	const hasCard = Boolean(current?.card);
	const collapse = current?.onCollapse;
	useEffect(() => {
		if (!hasCard || !collapse) return;
		const onDown = (e: PointerEvent) => {
			if (pillRef.current?.contains(e.target as Node)) return;
			collapse();
		};
		document.addEventListener("pointerdown", onDown);
		return () => document.removeEventListener("pointerdown", onDown);
	}, [hasCard, collapse]);

	return (
		<>
			{/* Live regions are always mounted, or the first message is never
			    read. Plain text, so actions are not read out as part of it. */}
			<output className="sr-only" aria-live="polite" aria-atomic="true">
				{current && !current.urgent ? current.text : ""}
			</output>
			<div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
				{current?.urgent ? current.text : ""}
			</div>
			<div
				className="pointer-events-none fixed z-toast flex justify-center"
				style={
					place
						? { top: place.top, left: place.left, width: place.width }
						: {
								top: "calc(env(safe-area-inset-top, 0px) + 12px)",
								left: GUTTER,
								right: GUTTER,
							}
				}
			>
				<AnimatePresence>
					{current && (
						// One key for every message: the pill stays mounted and
						// morphs between them. It only enters from nothing and
						// leaves to nothing.
						<PulsePill
							key="pulse"
							pillRef={pillRef}
							entry={current}
							onDismiss={onDismiss}
							onHold={setHeld}
						/>
					)}
				</AnimatePresence>
			</div>
		</>
	);
};
