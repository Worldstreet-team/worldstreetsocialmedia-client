"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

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
 *   floating tab bar and everything stacked on it (`[data-ws-dock]`: the
 *   +, the minimised voice room, the live dock), so a menu never opens
 *   under them. A tucked bar sits off screen and costs nothing.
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

export type DropSpan = { left: number; right: number };

const OBSTACLES = "[data-ws-dock],[data-ws-float]";

/** The room between the floating bars, in viewport coordinates, with no
 *  edge margin. `span` limits the bars to those the panel would cross. */
function openRoom(span?: DropSpan) {
	const vh = window.innerHeight;
	let top = 0;
	let bottom = vh;
	for (const el of Array.from(document.querySelectorAll<HTMLElement>(OBSTACLES))) {
		const r = el.getBoundingClientRect();
		// Only while it is on screen and has a box (hidden from md up, or
		// tucked away by a scroll).
		if (r.height <= 0 || r.width <= 0 || r.bottom <= 0 || r.top >= vh) continue;
		if (span && (r.right <= span.left || r.left >= span.right)) continue;
		const cs = getComputedStyle(el);
		if (cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
		if ((r.top + r.bottom) / 2 > vh / 2) bottom = Math.min(bottom, r.top);
		else top = Math.max(top, r.bottom);
	}
	return { top, bottom };
}

/** The usable box for a dropdown, in viewport coordinates. */
export function dropBounds(span?: DropSpan) {
	const vw = document.documentElement.clientWidth || window.innerWidth;
	const room = openRoom(span);
	return {
		top: room.top + DROP_EDGE,
		bottom: room.bottom - DROP_EDGE,
		left: DROP_EDGE,
		right: vw - DROP_EDGE,
	};
}

/**
 * Below or above `r`, for a panel `h` tall, `gap` away from the trigger.
 * With `current` (the side it is showing now) the side is sticky: kept
 * while the panel fits there, swapped only when it no longer does and the
 * other side fits or has more room. Without it, a fresh pick.
 */
export function pickSide(
	r: DOMRect,
	h: number,
	gap = 6,
	prefer: DropSide = "below",
	{ current, span }: { current?: DropSide | null; span?: DropSpan } = {},
): DropSide {
	const b = dropBounds(span);
	const below = b.bottom - r.bottom - gap;
	const above = r.top - gap - b.top;
	if (current) {
		const here = current === "below" ? below : above;
		const there = current === "below" ? above : below;
		if (here >= h) return current;
		const other: DropSide = current === "below" ? "above" : "below";
		return there >= h || there > here ? other : current;
	}
	if (prefer === "above") return above >= h || above >= below ? "above" : "below";
	return below >= h || below >= above ? "below" : "above";
}

/**
 * True when the trigger has left the visible room: scrolled under a
 * floating bar or off the screen, or out of one of its scrolling
 * ancestors. The menu should close then (owner 2026-12-05).
 */
export function triggerGone(el: Element | null | undefined): boolean {
	if (!el || !el.isConnected) return true;
	const r = el.getBoundingClientRect();
	if (r.width === 0 && r.height === 0) return true;
	const room = openRoom({ left: r.left, right: r.right });
	if (r.bottom <= room.top || r.top >= room.bottom) return true;
	for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
		const cs = getComputedStyle(p);
		if (!/(auto|scroll|hidden|clip)/.test(cs.overflowY)) continue;
		const pr = p.getBoundingClientRect();
		if (pr.height === 0) continue;
		if (r.bottom <= pr.top || r.top >= pr.bottom) return true;
	}
	return false;
}

/**
 * Keeps an open dropdown on its trigger while anything scrolls. One
 * capture-phase listener on the window hears every scroll container (a
 * scroll event does not bubble, but it does pass the window on capture);
 * work is batched to one animation frame. Scrolls inside the panel itself
 * (its own long list) are ignored. Each frame: the trigger gone, `onGone`
 * (close the menu); otherwise `onMove` (re-measure and re-pick the side).
 * Resizes re-measure too. Pass stable-ish callbacks; the latest is used.
 */
export function useDropFollow(
	open: boolean,
	{
		trigger,
		panel,
		onMove,
		onGone,
	}: {
		/** The element the dropdown hangs off. */
		trigger: () => Element | null | undefined;
		panel?: RefObject<HTMLElement | null>;
		onMove?: () => void;
		onGone?: () => void;
	},
) {
	const cb = useRef({ trigger, panel, onMove, onGone });
	cb.current = { trigger, panel, onMove, onGone };
	useEffect(() => {
		if (!open) return;
		let raf = 0;
		const frame = () => {
			raf = 0;
			const c = cb.current;
			const el = c.trigger();
			// Not mounted yet (a panel between renders): nothing to follow.
			if (!el) return;
			if (c.onGone && triggerGone(el)) c.onGone();
			else c.onMove?.();
		};
		const onScroll = (e: Event) => {
			const t = e.target;
			const p = cb.current.panel?.current;
			if (p && t instanceof Node && p.contains(t)) return;
			if (!raf) raf = requestAnimationFrame(frame);
		};
		const onResize = () => {
			if (!raf) raf = requestAnimationFrame(frame);
		};
		window.addEventListener("scroll", onScroll, { capture: true, passive: true });
		window.addEventListener("resize", onResize);
		return () => {
			if (raf) cancelAnimationFrame(raf);
			window.removeEventListener("scroll", onScroll, { capture: true });
			window.removeEventListener("resize", onResize);
		};
	}, [open]);
}

/**
 * The sticky side for a panel placed in render: returns a picker that
 * remembers the side it last returned until `open` goes false, so a
 * re-render from a scroll keeps the side while it fits.
 */
export function useStickySide(open: boolean) {
	const last = useRef<DropSide | null>(null);
	if (!open) last.current = null;
	return (r: DOMRect, h: number, gap = 6, prefer: DropSide = "below", span?: DropSpan) => {
		const side = pickSide(r, h, gap, prefer, { current: last.current, span });
		last.current = side;
		return side;
	};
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
		current,
	}: {
		gap?: number;
		align?: "start" | "end" | "auto";
		prefer?: DropSide;
		minHeight?: number;
		/** The side it shows now, for a sticky re-place on scroll. */
		current?: DropSide | null;
	} = {},
): FixedPlacement {
	const vw = document.documentElement.clientWidth || window.innerWidth;
	const vh = window.innerHeight;
	const alignRight =
		align === "end" ? true : align === "start" ? false : (r.left + r.right) / 2 > vw / 2;
	const raw = alignRight ? r.right - w : r.left;
	const left = Math.max(DROP_EDGE, Math.min(raw, vw - DROP_EDGE - w));
	const span = { left, right: left + w };
	const b = dropBounds(span);
	const side = pickSide(r, h, gap, prefer, { current, span });
	const room = side === "below" ? b.bottom - r.bottom - gap : r.top - gap - b.top;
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
 * when it opens, again when the window or the panel resizes, and on every
 * scroll while open (owner 2026-12-05: the post menu used to ride the page
 * down over the tab bar, the room bar and the +). An in-flow menu already
 * travels with its trigger, so a scroll only ever FLIPS it, and only when
 * the side it is on stops fitting (sticky, so it never flickers under a
 * moving finger). `onGone`: the trigger scrolled out of view, close it.
 */
export function useInFlowSide(
	open: boolean,
	panelRef: RefObject<HTMLElement | null>,
	{
		gap = 6,
		prefer = "below",
		onGone,
	}: { gap?: number; prefer?: DropSide; onGone?: () => void } = {},
) {
	const [side, setSide] = useState<DropSide>(prefer);
	const [shift, setShift] = useState(0);
	const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
	const current = useRef<DropSide | null>(null);
	const measure = useRef<() => void>(() => {});
	measure.current = () => {
		const el = panelRef.current;
		const parent = el?.offsetParent as HTMLElement | null;
		if (!el || !parent) return;
		const pr = parent.getBoundingClientRect();
		const w = el.offsetWidth;
		const left = pr.left + el.offsetLeft;
		const span = { left, right: left + w };
		const h = naturalHeight(el, 240);
		const next = pickSide(pr, h, gap, prefer, { current: current.current, span });
		current.current = next;
		setSide(next);
		// When neither side has room for all of it, the panel scrolls inside
		// the room it has rather than running under a bar or off the top.
		const room = (() => {
			const bb = dropBounds(span);
			return next === "below" ? bb.bottom - pr.bottom - gap : pr.top - gap - bb.top;
		})();
		setMaxHeight(room >= h ? undefined : Math.round(Math.max(160, room)));
		const b = dropBounds();
		setShift(
			left < b.left ? Math.round(b.left - left) : left + w > b.right ? Math.round(b.right - (left + w)) : 0,
		);
	};
	useLayoutEffect(() => {
		if (!open) {
			current.current = null;
			return;
		}
		const run = () => measure.current();
		run();
		const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
		if (panelRef.current) ro?.observe(panelRef.current);
		return () => ro?.disconnect();
	}, [open, panelRef]);
	useDropFollow(open, {
		trigger: () => (panelRef.current?.offsetParent as HTMLElement | null) ?? null,
		panel: panelRef,
		onMove: () => measure.current(),
		onGone,
	});
	return { side, shift, maxHeight };
}

/** Tailwind classes for the in-flow side (the default 6px gap). */
export function inFlowSideClass(side: DropSide) {
	return side === "below" ? "top-full mt-1.5" : "bottom-full mb-1.5";
}
