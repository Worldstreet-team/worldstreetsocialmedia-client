"use client";

import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * Dropdowns open where there is room (owner 2026-12-05: "dropdowns need to
 * be dynamic based on the space left: if there's little space at the
 * bottom it should appear at the top, and vice versa").
 *
 * One rule for every menu, popover and select in the app:
 *
 * - Below the trigger when the panel's REAL height fits under it, or when
 *   there is at least as much room under it as over it; above otherwise.
 * - The room is the viewport minus a 12px edge and minus the phone's
 *   floating tab bar (`[data-ws-dock]`), so a menu never opens under the
 *   pill. A tucked bar sits off screen and costs nothing.
 * - Clamped horizontally inside the same 12px edge.
 *
 * Two shapes of caller:
 * - `placeFixed()` for a portalled `position: fixed` panel: returns the
 *   inline left / top / bottom / max-height and the corner it grows from.
 * - `useInFlowSide()` for an `absolute` menu inside its trigger's
 *   positioned wrapper: returns the side (the caller swaps `top-full` and
 *   `bottom-full`) and a horizontal nudge, applied through the standalone
 *   `translate` property so it composes with framer's `transform`.
 *
 * Phones that use bottom sheets keep the sheets; this is for panels that
 * hang off a trigger.
 */

export const DROP_EDGE = 12;

export type DropSide = "below" | "above";
export type DropOrigin = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** The usable box for a dropdown, in viewport coordinates. */
export function dropBounds() {
	const vw = document.documentElement.clientWidth || window.innerWidth;
	const vh = window.innerHeight;
	let bottom = vh;
	const dock = document.querySelector<HTMLElement>("[data-ws-dock]");
	if (dock) {
		const r = dock.getBoundingClientRect();
		// Only while it is on screen and has a box (hidden from md up).
		if (r.height > 0 && r.top < vh && r.top > vh / 2) bottom = r.top;
	}
	return {
		top: DROP_EDGE,
		bottom: bottom - DROP_EDGE,
		left: DROP_EDGE,
		right: vw - DROP_EDGE,
	};
}

/** Below or above `r`, for a panel `h` tall, `gap` away from the trigger. */
export function pickSide(r: DOMRect, h: number, gap = 6, prefer: DropSide = "below"): DropSide {
	const b = dropBounds();
	const below = b.bottom - r.bottom - gap;
	const above = r.top - gap - b.top;
	if (prefer === "above") return above >= h || above >= below ? "above" : "below";
	return below >= h || below >= above ? "below" : "above";
}

export type FixedPlacement = {
	side: DropSide;
	origin: DropOrigin;
	style: {
		left: number;
		top: number | "auto";
		bottom: number | "auto";
		maxHeight: number;
	};
};

/**
 * A fixed panel `w` x `h` hung off trigger rect `r`. `align` is the edge the
 * panel lines up with: `end` = right edges, `start` = left edges, `auto` =
 * the edge on the trigger's side of the screen.
 */
export function placeFixed(
	r: DOMRect,
	w: number,
	h: number,
	{
		gap = 6,
		align = "auto",
		prefer = "below",
		minHeight = 160,
	}: {
		gap?: number;
		align?: "start" | "end" | "auto";
		prefer?: DropSide;
		minHeight?: number;
	} = {},
): FixedPlacement {
	const b = dropBounds();
	const vh = window.innerHeight;
	const side = pickSide(r, h, gap, prefer);
	const room = side === "below" ? b.bottom - r.bottom - gap : r.top - gap - b.top;
	const alignRight =
		align === "end" ? true : align === "start" ? false : (r.left + r.right) / 2 > (b.left + b.right) / 2;
	const raw = alignRight ? r.right - w : r.left;
	const left = Math.max(b.left, Math.min(raw, b.right - w));
	return {
		side,
		origin: `${side === "below" ? "top" : "bottom"}-${alignRight ? "right" : "left"}`,
		style: {
			left: Math.round(left),
			top: side === "below" ? Math.round(r.bottom + gap) : "auto",
			bottom: side === "below" ? "auto" : Math.round(vh - r.top + gap),
			maxHeight: Math.round(Math.max(minHeight, room)),
		},
	};
}

/** The panel's natural height: its content, not a max-height-clamped box,
 *  and never the framer scale mid-entrance (offset/scroll sizes ignore
 *  transforms). */
export function naturalHeight(el: HTMLElement | null, fallback: number) {
	if (!el) return fallback;
	// A panel whose list scrolls INSIDE a child reports its clamped box as
	// its own scrollHeight, so the children's own content heights are
	// summed too (the column shape every overlay panel uses).
	let sum = 0;
	for (const c of Array.from(el.children)) {
		if (c instanceof HTMLElement) sum += Math.max(c.offsetHeight, c.scrollHeight);
	}
	const cs = getComputedStyle(el);
	sum += (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
	return Math.max(el.offsetHeight, el.scrollHeight, sum) || fallback;
}

/**
 * Side and horizontal nudge for an `absolute` menu inside its trigger's
 * positioned wrapper (the panel's `offsetParent`). Measured before paint
 * when it opens, and again when the window or the panel resizes. Not on
 * scroll: an in-flow menu travels with its trigger, and a side that swaps
 * under a moving finger reads as a glitch.
 */
export function useInFlowSide(
	open: boolean,
	panelRef: RefObject<HTMLElement | null>,
	{ gap = 6, prefer = "below" }: { gap?: number; prefer?: DropSide } = {},
) {
	const [side, setSide] = useState<DropSide>(prefer);
	const [shift, setShift] = useState(0);
	useLayoutEffect(() => {
		if (!open) return;
		const measure = () => {
			const el = panelRef.current;
			const parent = el?.offsetParent as HTMLElement | null;
			if (!el || !parent) return;
			const pr = parent.getBoundingClientRect();
			setSide(pickSide(pr, naturalHeight(el, 240), gap, prefer));
			const b = dropBounds();
			const left = pr.left + el.offsetLeft;
			const w = el.offsetWidth;
			setShift(
				left < b.left ? Math.round(b.left - left) : left + w > b.right ? Math.round(b.right - (left + w)) : 0,
			);
		};
		measure();
		const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
		if (panelRef.current) ro?.observe(panelRef.current);
		window.addEventListener("resize", measure);
		return () => {
			ro?.disconnect();
			window.removeEventListener("resize", measure);
		};
	}, [open, panelRef, gap, prefer]);
	return { side, shift };
}

/** Tailwind classes for the in-flow side (the default 6px gap). */
export function inFlowSideClass(side: DropSide) {
	return side === "below" ? "top-full mt-1.5" : "bottom-full mb-1.5";
}
