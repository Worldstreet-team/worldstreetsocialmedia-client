"use client";

import { useSyncExternalStore } from "react";

/**
 * Below the `md` breakpoint (768px), the phone layout. Mobile first (owner
 * 2026-12-04): phones follow the Greatness Figma, the desktop prototype
 * sizes apply from md up. Prefer `md:` classes; reach for this only where a
 * split cannot be expressed in CSS (a different order, a different tree).
 * The server snapshot is the desktop answer; a phone corrects on hydration.
 */
const QUERY = "(max-width: 767px)";

function subscribe(onChange: () => void) {
	const mq = window.matchMedia(QUERY);
	mq.addEventListener("change", onChange);
	return () => mq.removeEventListener("change", onChange);
}

export function useIsPhone(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => window.matchMedia(QUERY).matches,
		() => false,
	);
}
