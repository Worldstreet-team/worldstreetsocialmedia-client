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
 * "N new posts" stuck under the tabs. Now there is ONE pill at the top
 * centre, and a new message morphs the same pill rather than stacking a
 * second one.
 *
 * Owner 2026-12-04: "it should always be at the middle, at the top, no
 * matter the screen size or width". It used to be centred over the feed
 * column (off-centre on a desktop, where the rails are unequal); it is now
 * centred on the VIEWPORT at every width (left 50%, translate -50%).
 * Desktop: 16px below the top. Phone: under the mobile header, read from
 * the visible `#main-content`'s top padding (the column pads itself clear
 * of the fixed header), or under the safe area when there is no column.
 */

/**
 * How long the Pulse stays when nothing says otherwise (owner 2026-12-04:
 * "when the pill shows, a timer of 3-4 seconds counts down and the pill
 * goes out"). Every entry times out, errors and states included; hover or
 * focus inside the pill holds the count. Re-exported from ToastContext.
 */
export const PULSE_MS = 3500;
/** A queued message never cuts the one showing short of this. */
const MIN_SHOW_MS = 1600;
const GAP = 12;
/** Desktop: the pill floats this far below the top of the viewport. */
const DESKTOP_TOP = 16;
/** Mirrors `PHONE_QUERY`'s width half: under md the column runs under the
 *  mobile header and the pill sits beneath it. */
const DESKTOP_QUERY = "(min-width: 768px)";

/** Distance from the top of the viewport, or null for the safe-area
 *  fallback. Only the top is measured; the pill is always centred. */
function measureTop(): number | null {
	if (window.matchMedia(DESKTOP_QUERY).matches) return DESKTOP_TOP;
	const main = Array.from(
		document.querySelectorAll<HTMLElement>("#main-content"),
	).find((el) => el.getClientRects().length > 0);
	if (!main) return null;
	const r = main.getBoundingClientRect();
	const pad = Number.parseFloat(getComputedStyle(main).paddingTop) || 0;
	return Math.max(0, r.top) + pad + GAP;
}

function dialogOpen() {
	return Boolean(
		document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]'),
	);
}

export const ToastContainer = ({ current, waiting, onDismiss }: ToastContainerProps) => {
	const [top, setTop] = useState<number | null>(null);
	const [held, setHeld] = useState(false);
	const pillRef = useRef<HTMLDivElement | null>(null);

	// ── placement ──
	const showing = current !== null;
	const key = current?.key;
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure for every new message (the route may have changed under it)
	useLayoutEffect(() => {
		if (!showing) return;
		const update = () => setTop(measureTop());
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

	// Every pill times out (owner 2026-12-04: "the timer does the work"):
	// an entry without its own duration, errors and states included, leaves
	// after PULSE_MS of being shown. Only the open card (the person is
	// reading it) and a busy pill (a load in flight) wait.
	useEffect(() => {
		if (!current || current.card || current.busy || held) return;
		const duration = current.duration && current.duration > 0 ? current.duration : PULSE_MS;
		startedAt.current = performance.now();
		let left = duration - accrued.current;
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
		// Escape dismisses any pill now that there is no X to reach.
		onDismiss(current.key);
		return true;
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
				// Centred on the viewport at every width (owner 2026-12-04).
				className="pointer-events-none fixed left-1/2 z-toast flex w-[calc(100vw-32px)] -translate-x-1/2 justify-center sm:w-[520px] sm:max-w-[calc(100vw-32px)]"
				style={{
					top: top ?? "calc(env(safe-area-inset-top, 0px) + 12px)",
				}}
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
