"use client";

/**
 * Things open out of what you tapped and close back into it (owner
 * 2026-12-03, prototype port: PROTOTYPE-NOTES 3.2 post hero, 3.10 compose
 * pour, 3.15 story ring). The pieces every such surface needs, built once:
 *
 * - `recentOrigin()`: the control the person last pressed. One capture-phase
 *   listener on the document records the last pointerdown target (and the
 *   focused element on Enter / Space), so an opener never has to pass its
 *   own element through an atom. Old presses expire, so a surface opened by
 *   a keyboard shortcut or a timer falls back to its plain entrance.
 * - `liveRect()`: an element's rect, or null if it has left the DOM, has no
 *   box, or is off screen (a close never flies to somewhere you cannot see).
 * - `originTransform()` / `clipInset()`: the transform and clip that put a
 *   box exactly over another box, for WAAPI keyframes.
 *
 * Everything here feeds transform, opacity and clip-path only.
 */

type Press = { el: Element; at: number };
let last: Press | null = null;
let installed = false;

function install() {
	if (installed || typeof document === "undefined") return;
	installed = true;
	document.addEventListener(
		"pointerdown",
		(e) => {
			if (e.target instanceof Element) last = { el: e.target, at: performance.now() };
		},
		true,
	);
	document.addEventListener(
		"keydown",
		(e) => {
			if (e.key !== "Enter" && e.key !== " ") return;
			const a = document.activeElement;
			if (a && a !== document.body) last = { el: a, at: performance.now() };
		},
		true,
	);
}
install();

/** The control pressed in the last `maxAge` ms, walked up to the nearest
 *  `selector` (a button by default). Null if nothing recent matches. */
export function recentOrigin(
	selector = "button,a,[role=button]",
	maxAge = 1200,
): Element | null {
	install();
	if (!last || performance.now() - last.at > maxAge) return null;
	if (!last.el.isConnected) return null;
	return last.el.closest(selector);
}

/** The element's rect when it is in the DOM, has a box, and at least part
 *  of it is inside the viewport (and inside `within`, when given). */
export function liveRect(
	el: Element | null | undefined,
	within?: DOMRect,
): DOMRect | null {
	if (!el || !el.isConnected) return null;
	const r = el.getBoundingClientRect();
	if (r.width < 2 || r.height < 2) return null;
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return null;
	if (
		within &&
		(r.bottom <= within.top ||
			r.top >= within.bottom ||
			r.right <= within.left ||
			r.left >= within.right)
	)
		return null;
	return r;
}

/** Translate + scale that lays a box with rect `to` exactly over `from`,
 *  with transform-origin at its centre (the default). */
export function originTransform(from: DOMRect, to: DOMRect) {
	const sx = from.width / to.width;
	const sy = from.height / to.height;
	const dx = from.left + from.width / 2 - (to.left + to.width / 2);
	const dy = from.top + from.height / 2 - (to.top + to.height / 2);
	return {
		dx,
		dy,
		sx,
		sy,
		transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
	};
}

/** A clip-path that cuts the box `outer` down to the window `inner`
 *  (both in viewport coordinates), with rounded corners. */
export function clipInset(inner: DOMRect, outer: DOMRect, radius: number) {
	const top = Math.max(0, inner.top - outer.top);
	const left = Math.max(0, inner.left - outer.left);
	const right = Math.max(0, outer.right - inner.right);
	const bottom = Math.max(0, outer.bottom - inner.bottom);
	return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius}px)`;
}

/** Cancel every running animation on these elements (an open interrupted
 *  by a close must not finish on top of it). */
export function cancelAnimations(...els: (Element | null | undefined)[]) {
	for (const el of els) for (const a of el?.getAnimations?.() ?? []) a.cancel();
}
