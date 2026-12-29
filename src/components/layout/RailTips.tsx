"use client";

import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RAIL_TIP_DELAY, railTip } from "@/lib/motion-presets";

/**
 * Labels for the folded sidebar (owner 2026-12-05: "when the sidebar text
 * collapses and only icons are left, I want customised tooltips to tell
 * the user what page it is when they hover").
 *
 * One delegated host for the whole rail: any element inside `root` that
 * carries `data-tip` gets a pill to its right on hover or keyboard focus,
 * after `RAIL_TIP_DELAY`; sweeping icon to icon swaps it at once. The pill
 * is portalled (the rail clips with overflow-hidden) and `aria-hidden`: the
 * control's own aria-label stays its accessible name. Off while the rail
 * is expanded (`enabled`). It leaves on press, Escape and a scroll that moves the rail.
 */
export function RailTips({
	root,
	enabled,
}: {
	root: RefObject<HTMLElement | null>;
	enabled: boolean;
}) {
	const reduced = useReducedMotionConfig();
	const [tip, setTip] = useState<{ label: string; x: number; y: number; id: number } | null>(null);
	const timer = useRef(0);
	const shown = useRef(false);
	shown.current = tip !== null;

	useEffect(() => {
		const host = root.current;
		if (!enabled || !host) {
			setTip(null);
			return;
		}
		let current: HTMLElement | null = null;
		const show = (el: HTMLElement) => {
			const label = el.dataset.tip;
			if (!label) return;
			const r = el.getBoundingClientRect();
			setTip((prev) => ({
				label,
				x: Math.round(r.right + 10),
				y: Math.round(r.top + r.height / 2),
				// A new key per element only when nothing was showing, so a
				// sweep swaps the words in place instead of re-entering.
				id: prev ? prev.id : Date.now(),
			}));
		};
		const enter = (el: HTMLElement | null) => {
			if (el === current) return;
			current = el;
			window.clearTimeout(timer.current);
			if (!el) {
				setTip(null);
				return;
			}
			if (shown.current) show(el);
			else timer.current = window.setTimeout(() => show(el), RAIL_TIP_DELAY);
		};
		const target = (e: Event) =>
			(e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
		const over = (e: PointerEvent) => {
			if (e.pointerType === "touch") return;
			enter(target(e));
		};
		const leave = (e: PointerEvent) => {
			const to = e.relatedTarget as Node | null;
			if (to && host.contains(to)) return;
			enter(null);
		};
		const focusIn = (e: FocusEvent) => {
			const el = target(e);
			// Keyboard focus only: a click focuses too, and the press hides it.
			const focused = e.target as Element | null;
			if (el && focused?.matches?.(":focus-visible")) enter(el);
		};
		const focusOut = (e: FocusEvent) => {
			const to = e.relatedTarget as Node | null;
			if (to && host.contains(to)) return;
			enter(null);
		};
		const hide = () => {
			window.clearTimeout(timer.current);
			setTip(null);
		};
		// Only a scroll that moves the rail (its own nav, or the page around
		// it) takes the tip away; the feed or a chat list scrolling beside it
		// does not.
		const onScroll = (e: Event) => {
			const t = e.target;
			if (t === document || (t instanceof Node && (t.contains(host) || host.contains(t)))) hide();
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === "Escape") hide();
		};
		host.addEventListener("pointerover", over);
		host.addEventListener("pointerleave", leave);
		host.addEventListener("focusin", focusIn);
		host.addEventListener("focusout", focusOut);
		host.addEventListener("pointerdown", hide);
		window.addEventListener("scroll", onScroll, { capture: true, passive: true });
		window.addEventListener("keydown", key);
		return () => {
			window.clearTimeout(timer.current);
			host.removeEventListener("pointerover", over);
			host.removeEventListener("pointerleave", leave);
			host.removeEventListener("focusin", focusIn);
			host.removeEventListener("focusout", focusOut);
			host.removeEventListener("pointerdown", hide);
			window.removeEventListener("scroll", onScroll, { capture: true });
			window.removeEventListener("keydown", key);
			setTip(null);
		};
	}, [enabled, root]);

	if (typeof document === "undefined") return null;
	return createPortal(
		<AnimatePresence>
			{tip && (
				<div
					key={tip.id}
					aria-hidden
					className="pointer-events-none fixed z-toast -translate-y-1/2"
					style={{ left: tip.x, top: tip.y }}
				>
					<motion.div
						{...(reduced
							? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
							: railTip)}
						className="whitespace-nowrap rounded-pill bg-surface px-2.5 py-2 font-sans text-[calc(13px*var(--ws-fs))] font-semibold leading-none text-primary shadow-pop ring-1 ring-hairline"
					>
						{tip.label}
					</motion.div>
				</div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
