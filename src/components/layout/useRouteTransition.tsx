"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { sidebarList } from "@/data/sidebar";
import { useAppPathname } from "@/i18n/useAppPathname";
import { motionReduced } from "@/lib/motion";
import { PAGE_IN } from "@/lib/motion-presets";

/**
 * Page transitions with the shell held still (owner 2026-12-03, prototype
 * port, PROTOTYPE-NOTES 3.1).
 *
 * When the route changes, only the main column's content moves: a short
 * "in" (slide + blur fading to nothing, `PAGE_IN`). The sidebar, top bar,
 * right rail, stories rail and players are outside the animated element, so
 * they never move.
 *
 * Nothing is remounted. The perf audit removed `app/template.tsx` (remount
 * per navigation) on purpose, so this never keys `{children}` and never
 * holds the old page: it runs one Web Animations keyframe on the element
 * that already holds the new page, the moment React commits it. There is
 * no "out" phase, because one would need the old content held back or the
 * navigation delayed, and navigation is never delayed.
 *
 * - First load never animates (the intro cascade owns that). The last path
 *   lives at module scope, so the (main) shell and the Messages layout share
 *   it: Home to Messages mounts a new layout, and that still counts as a
 *   client navigation, not a first load.
 * - The path is locale-stripped (`useAppPathname`), so /es/explore and
 *   /explore are the same page.
 * - Direction follows the sidebar's order: moving down the list enters from
 *   the right, up from the left; a page that is not in the nav (a profile,
 *   a post URL) rises from below.
 * - Moving inside one "scene" (a chat to another chat, one settings section
 *   to the next) is not a page change: those surfaces have their own panes
 *   and the column must not slide under the person's pointer.
 * - The post layer opens without changing the path, so it never triggers.
 * - Reduced motion (both triggers, `motionReduced()`): nothing plays.
 */

let lastPath: string | null = null;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Surfaces whose sub-paths are panes, not pages. */
const SCENES = ["/messages", "/settings"];

function sceneOf(path: string): string {
	for (const s of SCENES) {
		if (path === s || path.startsWith(`${s}/`)) return s;
	}
	return path;
}

const NAV_ORDER = sidebarList
	.map((i) => i.link)
	.filter((l) => l.startsWith("/"));

function navIndex(path: string): number {
	if (path === "/") return NAV_ORDER.indexOf("/");
	let best = -1;
	let bestLen = 0;
	NAV_ORDER.forEach((link, i) => {
		if (link === "/") return;
		if ((path === link || path.startsWith(`${link}/`)) && link.length > bestLen) {
			best = i;
			bestLen = link.length;
		}
	});
	return best;
}

/**
 * Plays the page-in keyframe on `ref.current` whenever the app path moves to
 * a different page. The element is animated with no fill, so once it ends
 * it carries no transform or filter (a transform left behind would capture
 * fixed-position descendants).
 */
export function useRouteTransition(ref: RefObject<HTMLElement | null>) {
	const pathname = useAppPathname();
	const running = useRef<Animation | null>(null);
	// Per instance, because the document can hold a second, hidden copy of
	// MainShell: a shared "last path" would let one copy swallow the change
	// before the visible one saw it. The module value only seeds a fresh
	// mount (read during render, before any sibling's effect writes it).
	const seen = useRef<string | null>(null);
	const entry = useRef<string | null | undefined>(undefined);
	if (entry.current === undefined) entry.current = lastPath;

	useIsoLayoutEffect(() => {
		const prev = seen.current ?? entry.current ?? null;
		seen.current = pathname;
		lastPath = pathname;
		if (prev === null || prev === pathname) return;
		if (sceneOf(prev) === sceneOf(pathname)) return;
		const el = ref.current;
		if (!el || typeof el.animate !== "function") return;
		if (motionReduced()) return;

		const from = navIndex(prev);
		const to = navIndex(pathname);
		let offset: string;
		if (from >= 0 && to >= 0 && from !== to) {
			offset = `translate3d(${to > from ? PAGE_IN.distance : -PAGE_IN.distance}px, 0, 0)`;
		} else {
			offset = `translate3d(0, ${PAGE_IN.distance}px, 0)`;
		}

		running.current?.cancel();
		running.current = el.animate(
			[
				{ opacity: 0, transform: offset, filter: `blur(${PAGE_IN.blur}px)` },
				{ opacity: 1, transform: "translate3d(0, 0, 0)", filter: "blur(0px)" },
			],
			{
				duration: PAGE_IN.duration,
				delay: PAGE_IN.delay,
				easing: PAGE_IN.easing,
				// Hold the start frame through the delay so the new page never
				// flashes in place first; nothing is held after the end.
				fill: "backwards",
			},
		);
	}, [pathname, ref]);

	useEffect(() => () => running.current?.cancel(), []);
}

/**
 * The Messages layout is a server component; this is its `<main>` with the
 * transition attached, so the layout needs no client boundary of its own.
 */
export function RouteTransitionMain(props: React.ComponentPropsWithoutRef<"main">) {
	const ref = useRef<HTMLElement>(null);
	useRouteTransition(ref);
	return <main ref={ref} {...props} />;
}
