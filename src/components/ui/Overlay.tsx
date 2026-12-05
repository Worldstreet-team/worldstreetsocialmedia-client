"use client";

import { motionReduced } from "@/lib/motion";
import { navigationInFlight } from "@/lib/pending-nav";

import clsx from "clsx";
import { AnimatePresence, type MotionProps, motion } from "framer-motion";
import { X } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	DUR,
	EASE,
	EASE_IN,
	EASE_SHEET,
	menu,
	press,
	swap,
} from "@/lib/motion-presets";
import { naturalHeight, placeFixed } from "@/lib/dropdown-place";
import { recentOrigin } from "@/lib/origin";

/**
 * THE overlay grammar. Every popover, sheet, select and modal in the app is
 * built from these — ratified from the home search window, 2026-08-27.
 *
 * Before this there were forty-odd overlays, each with its own scrim opacity,
 * radius, easing and close affordance. They were recognisably the same idea
 * rendered forty different ways, which is the definition of an app that feels
 * unfinished. Reach for these instead of hand-rolling a `fixed inset-0`.
 *
 * The rules, so a new surface does not drift:
 *
 * - **One blur per stack.** The panel carries `backdrop-blur`; the scrim is a
 *   flat wash. Blur the scrim too and the page behind goes to soup.
 * - **`glass-frost` follows the theme** (dark fill in dark, white in light),
 *   so ink must come from theme tokens — `text-primary`, `text-muted`,
 *   `text-subtle` — never `glass-ink`, which is fixed white and vanishes on
 *   the light panel.
 * - **Chips inside are tints**, not another glass layer.
 * - Radius is `rounded-2xl` (20, the WorldStreet DS modal/sheet radius);
 *   phone sheets round their top corners only. Depth is the DS sheet shadow
 *   plus a hairline rim, never a border colour of its own.
 */

export const overlayPanelClass =
	"glass-frost backdrop-blur-2xl backdrop-saturate-150 shadow-sheet ring-1 ring-hairline overflow-hidden flex flex-col";

/** Same box, no glass fill — for callers that own their ground. */
export const overlayPanelBare = "overflow-hidden flex flex-col";

/**
 * Drops down from the top. For search, command and anything centred.
 * Mostly keyboard-opened (Cmd+K, `/`), so it stays on the quick house curve:
 * a plate someone summoned by key must not make them wait for a flourish.
 * Leaving is quicker than arriving, and accelerates away.
 */
export const centerMotion = {
	initial: { opacity: 0, y: -10, scale: 0.985 },
	animate: {
		opacity: 1,
		y: 0,
		scale: 1,
		transition: { duration: DUR.base, ease: EASE },
	},
	exit: {
		opacity: 0,
		y: -10,
		scale: 0.985,
		transition: { duration: DUR.fast, ease: EASE_IN },
	},
};

/**
 * Grows from the control that opened it. For anchored popovers and sheets.
 * The sheet curve launches at once and settles long, which is what a panel
 * coming up under a thumb wants. DUR.slow, not DUR.travel: the rise is 16px,
 * not a full-height slide.
 *
 * The exit stays on the house curve, NOT the accelerating EASE_IN the centred
 * plate leaves on. A drag-dismissed sheet is already off screen at opacity 0
 * when this exit starts, and framer fades from ITS last value, which is 1.
 * EASE drops that to half within a fifth of the run, so nothing shows; a
 * curve that starts slow would hold a ghost of the sheet on screen.
 */
export const anchoredMotion = {
	initial: { opacity: 0, y: 16, scale: 0.98 },
	animate: {
		opacity: 1,
		y: 0,
		scale: 1,
		transition: { duration: DUR.slow, ease: EASE_SHEET },
	},
	exit: {
		opacity: 0,
		y: 16,
		scale: 0.98,
		transition: { duration: DUR.base, ease: EASE },
	},
};

// Sentinel entries whose owner closed this task and that are waiting to be
// stepped back over. Module state on purpose: the remount that reclaims an
// entry is a different effect run (or a different overlay) from the cleanup
// that released it.
let pendingBacks = 0;
let pendingBackTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSentinelBack() {
	pendingBacks += 1;
	if (pendingBackTimer !== null) return;
	pendingBackTimer = setTimeout(() => {
		const n = pendingBacks;
		pendingBacks = 0;
		pendingBackTimer = null;
		if (n <= 0 || navigationInFlight() || !window.history.state?.wsOverlay) return;
		markSelfPop();
		if (n === 1) window.history.back();
		else window.history.go(-n);
	}, 0);
}

// True from the moment an overlay steps back over its own sentinel until
// every listener has heard the popstate that step causes. Other popstate
// listeners (PostLayer's, a parent overlay's) must ignore that pop: it is
// the overlay tidying up after a button close, not the person pressing back.
let selfPop = false;
let selfPopSafety: ReturnType<typeof setTimeout> | null = null;

function markSelfPop() {
	selfPop = true;
	if (selfPopSafety !== null) clearTimeout(selfPopSafety);
	// Cleared one task AFTER the popstate, so every listener in that
	// dispatch sees it, whatever order they were added in.
	const clear = () => {
		window.removeEventListener("popstate", onSelfPop);
		if (selfPopSafety !== null) clearTimeout(selfPopSafety);
		selfPopSafety = null;
		setTimeout(() => {
			selfPop = false;
		}, 0);
	};
	const onSelfPop = () => clear();
	window.addEventListener("popstate", onSelfPop);
	// A traversal that never lands (nothing to go back to) must not leave
	// the flag up and swallow the next real back press.
	selfPopSafety = setTimeout(clear, 1000);
}

/** True while the current popstate was caused by an overlay stepping back
 *  over its own sentinel entry; such a pop is not a back press. */
export function overlaySelfPopInProgress() {
	return selfPop;
}

/**
 * Esc to dismiss, and the page behind must not scroll under the panel.
 * Every overlay needs both; almost none of them had both.
 *
 * Two close signals beyond Esc (research pass 2026-09-01):
 *
 * - CloseWatcher, where the platform has it (Chromium): the Android back
 *   gesture closes the overlay instead of leaving the page — THE native
 *   expectation on that platform. It also owns Esc, so the manual keydown
 *   listener only exists as the fallback on browsers without it (Safari).
 * - `backSentinel`, opt-in for surfaces a user would call "a screen"
 *   (lightboxes, the story viewer): a history entry is minted on open, so
 *   iOS's edge swipe-back — Safari and standalone both — dismisses the
 *   surface instead of leaving the app. X ships its media viewer as a
 *   route for exactly this reason. Never enable it for menus or popovers;
 *   transient UI in the back stack wrecks the back button.
 */
export function useOverlayDismiss(
	open: boolean,
	onClose: () => void,
	opts: { backSentinel?: boolean } = {},
) {
	const { backSentinel = false } = opts;
	// The close callback is almost always an inline arrow; chasing its
	// identity would tear down and re-mint the sentinel every render.
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (!open) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		type Watcher = { onclose: (() => void) | null; destroy: () => void };
		let watcher: Watcher | null = null;
		let onKey: ((e: KeyboardEvent) => void) | null = null;
		const CW = (
			window as unknown as { CloseWatcher?: new () => Watcher }
		).CloseWatcher;
		if (typeof CW === "function") {
			try {
				watcher = new CW();
				watcher.onclose = () => onCloseRef.current();
			} catch {
				watcher = null;
			}
		}
		if (!watcher) {
			onKey = (e: KeyboardEvent) => {
				if (e.key === "Escape") onCloseRef.current();
			};
			window.addEventListener("keydown", onKey);
		}

		let popped = false;
		let onPop: (() => void) | null = null;
		if (backSentinel) {
			// A sentinel whose step back is still pending (the cleanup of a
			// mount that is immediately mounting again: StrictMode's
			// mount -> cleanup -> mount, or one overlay handing over to the
			// next in the same task) is reused instead of popped and pushed.
			// Popping it here fired a popstate that THIS mount heard, so the
			// story viewer flashed open and shut (owner 2026-12-04).
			if (pendingBacks > 0 && window.history.state?.wsOverlay) {
				pendingBacks -= 1;
				if (pendingBacks === 0 && pendingBackTimer !== null) {
					clearTimeout(pendingBackTimer);
					pendingBackTimer = null;
				}
			} else {
				window.history.pushState({ wsOverlay: true }, "");
			}
			onPop = () => {
				// Another overlay's tidy-up step back (one closed inside this
				// one) is not a back press for this one.
				if (selfPop) return;
				popped = true;
				onCloseRef.current();
			};
			window.addEventListener("popstate", onPop);
		}

		return () => {
			document.body.style.overflow = prev;
			watcher?.destroy();
			if (onKey) window.removeEventListener("keydown", onKey);
			if (onPop) window.removeEventListener("popstate", onPop);
			// Closed by button/drag/Esc: consume our own entry so the NEXT
			// back press leaves the page, not a ghost. Closed BY the pop:
			// the entry is already gone. Closed because the person tapped a
			// link inside (a profile in a story): never step back, while the
			// next page loads or after it lands, or the back cancels that
			// navigation and returns them to the page they left (owner
			// 2026-10-16: "if someone click on something let it go").
			// The step back is deferred one task so a remount can claim the
			// entry back (see above); it re-checks both guards when it runs.
			if (backSentinel && !popped && !navigationInFlight() && window.history.state?.wsOverlay)
				scheduleSentinelBack();
		};
	}, [open, backSentinel]);
}

/**
 * The click-catcher behind a panel.
 *
 * `dim={false}` for a desktop popover: a popover is not a modal, and dimming
 * the thing you are acting on — the video you are commenting on, the feed you
 * are searching — is exactly backwards. Sheets and modals dim.
 */
export function OverlayScrim({
	onClose,
	dim = true,
	strong = false,
	blur = false,
	label = "Close",
}: {
	onClose: () => void;
	dim?: boolean;
	/** Deeper wash for surfaces that float over a busy page (the create fan). */
	strong?: boolean;
	/**
	 * Soften the page behind, not just dim it (owner 2026-10-12: "clean dark
	 * blurs"). A deliberate exception to one-blur-per-stack, kept light so
	 * the page reads as a soft ground rather than soup. For the create
	 * surfaces: the menu, the compose window, the story sheets.
	 */
	blur?: boolean;
	label?: string;
}) {
	return (
		<motion.button
			type="button"
			aria-label={label}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: DUR.base, ease: EASE }}
			onClick={onClose}
			className={clsx(
				"fixed inset-0 z-modal cursor-default",
				blur && "backdrop-blur-[6px]",
				// Dimmed on mobile even for popovers: down there the panel owns
				// the screen and there is nothing to keep visible behind it.
				// `bg-scrim` is the theme's own wash, so a palette moves it.
				// `strong` stays literal black: its one caller (the create fan)
				// draws fixed-white ink on it, which needs a dark ground in
				// both themes.
				strong
					? "bg-black/70"
					: dim
						? "bg-scrim"
						: "bg-scrim sm:bg-transparent",
			)}
		/>
	);
}

export type OverlayVariant = "center" | "anchored" | "sheet";

/**
 * Centring is `inset-x-0` + `mx-auto`, never `left-1/2` + `-translate-x-1/2`.
 * Framer writes its enter/exit animation to the element's INLINE transform,
 * which clobbers a Tailwind translate class outright — so a translate-centred
 * panel opens at the 50% mark with no correction and only snaps into place
 * if and when framer clears the transform. Every `sheet` in the app was
 * landing half a panel to the right (found 2026-09-10 measuring the chat
 * theme panel: left 1163px on a 2327px window, inline transform carrying
 * only translateY + scale). Auto margins do not fight the animation.
 */
const VARIANT: Record<OverlayVariant, string> = {
	// Search, command palette, pickers: a plate that drops from the top.
	center:
		"fixed inset-x-0 top-[7vh] z-modal mx-auto w-[min(680px,94vw)] max-h-[78vh] rounded-2xl",
	// Menus, pickers, small dialogs: bottom sheet on a phone. On a desktop
	// the box is unplaced here: `ANCHORED_DESKTOP` decides, under the opener
	// (popover) or centred (dialog). It used to park at `sm:right-6
	// sm:bottom-6`, so every menu opened in the bottom-right corner, nowhere
	// near what was clicked (owner 2026-12-03, prototype port: "dropdowns
	// are supposed to appear under the button that is being clicked, and a
	// modal is supposed to appear in the middle of the page").
	anchored:
		"fixed z-modal inset-x-0 bottom-0 max-h-[74vh] rounded-t-2xl sm:rounded-2xl",
	// Forms and flows that want the width: full sheet up from the bottom.
	sheet:
		"fixed z-modal inset-x-0 bottom-0 max-h-[88vh] rounded-t-2xl sm:bottom-auto sm:top-[7vh] sm:mx-auto sm:w-[min(560px,94vw)] sm:rounded-2xl",
};

/**
 * Desktop placement of an `anchored` panel (owner 2026-12-03, prototype
 * port). `popover` sits under the control that opened it (or above it when
 * there is no room), aligned to the edge on its side of the screen, clamped
 * inside the viewport, growing out of the corner that touches the trigger.
 * `dialog` is centred, like the prototype's modals. A popover that cannot
 * find its opener (opened by a shortcut or a timer) centres too, so nothing
 * ever lands in a corner. `custom` is a caller that measured its own
 * trigger and passes inline `top/left/right/bottom`: its numbers win.
 */
const ANCHORED_DESKTOP = {
	popover: "sm:inset-x-auto sm:bottom-auto sm:w-[380px] sm:max-h-[min(600px,72vh)]",
	dialog:
		"sm:inset-0 sm:m-auto sm:h-fit sm:w-[min(440px,94vw)] sm:max-h-[min(640px,84vh)]",
	custom: "sm:inset-x-auto sm:bottom-auto sm:w-[380px] sm:max-h-[min(600px,72vh)]",
} as const;

const SM_QUERY = "(min-width: 640px)";
const GAP = 8;
const CAP = 600;

type Placed = {
	style: React.CSSProperties;
	origin: "top-left" | "top-right" | "bottom-left" | "bottom-right";
};

/** Under (or above) the trigger rect, aligned to the edge on the trigger's
 *  side of the screen, inside the viewport (the shared rule in
 *  lib/dropdown-place, owner 2026-12-05). `w`/`h` are the panel's natural
 *  size (an estimate before the first measure). Feeds left/top/bottom and
 *  max-height only. */
function placeAt(
	r: DOMRect,
	w: number,
	h: number,
	current?: "below" | "above" | null,
): Placed {
	// `current`: the side it shows now, so a scroll flips it only when that
	// side stops fitting (sticky, lib/dropdown-place).
	const p = placeFixed(r, w, Math.min(h, CAP), { gap: GAP, current });
	return {
		style: { ...p.style, right: "auto", maxHeight: Math.min(CAP, p.style.maxHeight) },
		origin: p.origin,
	};
}

function hasInlinePosition(style?: React.CSSProperties) {
	return (
		!!style &&
		(style.top !== undefined ||
			style.left !== undefined ||
			style.right !== undefined ||
			style.bottom !== undefined)
	);
}

export function OverlayPanel({
	variant = "center",
	desktop = "popover",
	className,
	style,
	ground = "frost",
	label,
	role = "dialog",
	dragClose,
	motionOverride,
	children,
}: {
	variant?: OverlayVariant;
	/**
	 * `anchored` only, desktop only (phones always get the bottom sheet).
	 * `popover` (default): menus, pickers, small choices, placed under the
	 * control that opened it, found through `recentOrigin()`. `dialog`: a
	 * real modal (a list, a form, analytics), centred.
	 */
	desktop?: "popover" | "dialog";
	className?: string;
	/** Inline positioning, for a panel anchored to a measured trigger rect. */
	style?: React.CSSProperties;
	/**
	 * `frost` is the default and what almost everything wants.
	 *
	 * `solid` is the Halo surface (owner pick 2026-10-11, glass since
	 * 2026-10-12): the surface step as frosted glass, a hairline, the pop
	 * shadow and a 28px radius, in the user's theme. The creation flows (compose, story, voice, quote, go live,
	 * drafts) use it.
	 *
	 * `none` drops the glass fill so the caller can own the ground. Needed in
	 * two places: a media lightbox wants black behind the picture, not a 50%
	 * wash; and the Creator Studio is deliberately fixed-dark, so a frost
	 * panel there put its dark cards on a white sheet in light mode. The fill
	 * has to be dropped rather than overridden — `.glass-frost` is unlayered
	 * CSS, so a layered `bg-*` utility loses the cascade to it.
	 */
	ground?: "frost" | "none" | "solid";
	/** Accessible name. A dialog without one is unnavigable by screen reader. */
	label: string;
	/**
	 * `alertdialog` for a destructive confirm — it tells a screen reader this
	 * interrupts for a decision rather than merely opening. Hardcoding
	 * `dialog` here quietly downgraded every confirm in the app.
	 */
	role?: "dialog" | "alertdialog";
	/**
	 * Phone sheets: dragging the top strip down dismisses. Pass the same
	 * close the scrim gets. The gesture arms only in the panel's top 64px —
	 * the handle/header strip — so the sheet body's own scrolling is never
	 * fought over. No-op on desktop pointers and on the centred plate.
	 */
	dragClose?: () => void;
	/**
	 * Replaces the variant's enter/exit, for a caller that animates the
	 * panel itself (the compose window pours out of its button with WAAPI,
	 * owner 2026-12-03 prototype port). Omit it everywhere else.
	 */
	motionOverride?: Pick<MotionProps, "initial" | "animate" | "exit">;
	children: React.ReactNode;
}) {
	const panelRef = useRef<HTMLDivElement | null>(null);

	// Desktop placement of an anchored panel. The opener and the breakpoint
	// are read once, at mount (the press that opened the panel is the newest
	// one then); the first placement is computed during that render so the
	// panel never paints anywhere else first, then corrected with the
	// measured size before paint and again on resize.
	const anchoredDesk = variant === "anchored";
	const [isDesk] = useState(
		() =>
			anchoredDesk &&
			typeof window !== "undefined" &&
			window.matchMedia(SM_QUERY).matches,
	);
	const [opener] = useState<Element | null>(() =>
		isDesk && desktop === "popover" ? recentOrigin() : null,
	);
	const [placed, setPlaced] = useState<Placed | null>(() => {
		if (!opener) return null;
		const r = opener.getBoundingClientRect();
		return r.width > 0 || r.height > 0 ? placeAt(r, 380, 320) : null;
	});
	const custom = hasInlinePosition(style);
	useLayoutEffect(() => {
		if (!opener || custom) return;
		// The NATURAL height decides the side (scrollHeight: a panel already
		// clamped by max-height on the short side would otherwise measure
		// small and never flip back). Re-measured when the content lands
		// (a list that loads after open grows the panel), on resize, and on
		// any scroll, since the panel is fixed and its trigger is not
		// (owner 2026-12-05: dropdowns follow the space left).
		let raf = 0;
		const measure = () => {
			const el = panelRef.current;
			if (!el || !opener.isConnected) return;
			const r = opener.getBoundingClientRect();
			if (r.width === 0 && r.height === 0) return;
			setPlaced((prev) =>
				placeAt(
					r,
					el.offsetWidth || 380,
					naturalHeight(el, 320),
					prev ? (prev.origin.startsWith("top") ? "below" : "above") : null,
				),
			);
		};
		const soon = () => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(measure);
		};
		measure();
		const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(soon) : null;
		const el = panelRef.current;
		if (el && ro) {
			ro.observe(el);
			for (const c of Array.from(el.children)) ro.observe(c);
		}
		window.addEventListener("resize", soon);
		window.addEventListener("scroll", soon, true);
		return () => {
			cancelAnimationFrame(raf);
			ro?.disconnect();
			window.removeEventListener("resize", soon);
			window.removeEventListener("scroll", soon, true);
		};
	}, [opener, custom]);

	const mode: keyof typeof ANCHORED_DESKTOP = custom
		? "custom"
		: desktop === "popover" && placed
			? "popover"
			: "dialog";
	const deskPopover = isDesk && mode === "popover" && placed;
	const deskDialog = isDesk && mode === "dialog";

	const motionProps: Pick<MotionProps, "initial" | "animate" | "exit"> =
		motionOverride ??
		(variant === "center" || deskDialog
			? centerMotion
			: deskPopover
				? (() => {
						// A dropdown unfolds from the corner touching its
						// trigger and folds back into it (the house menu curve).
						const { initial, animate, exit } = menu(placed.origin);
						return { initial, animate, exit };
					})()
				: anchoredMotion);
	const dragRef = useRef<{ y: number; t: number; dy: number } | null>(null);
	const closingRef = useRef(false);

	const drag =
		dragClose && variant !== "center"
			? {
					onTouchStart: (e: React.TouchEvent) => {
						if (e.touches.length !== 1 || closingRef.current) return;
						const el = panelRef.current;
						if (!el) return;
						const y = e.touches[0].clientY;
						if (y - el.getBoundingClientRect().top > 64) return;
						dragRef.current = { y, t: Date.now(), dy: 0 };
					},
					onTouchMove: (e: React.TouchEvent) => {
						const d = dragRef.current;
						const el = panelRef.current;
						if (!d || !el) return;
						d.dy = Math.max(0, e.touches[0].clientY - d.y);
						if (
							motionReduced()
						)
							return;
						el.style.transition = "none";
						el.style.transform = d.dy
							? `translateY(${d.dy}px)`
							: "";
					},
					onTouchEnd: () => {
						const d = dragRef.current;
						const el = panelRef.current;
						dragRef.current = null;
						if (!d || !el) return;
						const speed = d.dy / Math.max(1, Date.now() - d.t);
						if (d.dy > 120 || (d.dy > 40 && speed > 0.5)) {
							closingRef.current = true;
							el.style.transition =
								"transform 200ms var(--ws-ease), opacity 200ms var(--ws-ease)";
							el.style.transform = "translateY(100%)";
							el.style.opacity = "0";
							window.setTimeout(() => dragClose(), 170);
						} else {
							el.style.transition =
								"transform 200ms var(--ws-ease)";
							el.style.transform = "";
						}
					},
				}
			: null;

	return (
		<motion.div
			ref={panelRef}
			role={role}
			aria-modal="true"
			aria-label={label}
			{...motionProps}
			{...(drag ?? {})}
			style={{
				...(variant === "anchored"
					? {
							transformOrigin: deskPopover
								? placed.origin.replace("-", " ")
								: deskDialog
									? "center"
									: // Phones keep HEAD's bottom sheet origin
										// (mobile first, owner 2026-12-04).
										"bottom right",
						}
					: null),
				...(deskPopover ? placed.style : null),
				...style,
			}}
			className={clsx(
				ground === "frost" ? overlayPanelClass : overlayPanelBare,
				VARIANT[variant],
				variant === "anchored" && ANCHORED_DESKTOP[mode],
				ground === "solid" &&
					clsx(
						// Glass since 2026-10-12 (owner: "clean dark blurs",
						// white in the light theme). WorldStreet DS (2026-12):
						// the surface step as strong glass (the Figma's
						// glass/surface-strong) over a strong backdrop blur, a
						// hairline rim and the DS sheet shadow, on the same 20px
						// corners as every other panel.
						"bg-surface/90 shadow-sheet ring-1 ring-hairline backdrop-blur-2xl backdrop-saturate-150",
					),
				className,
			)}
		>
			{/* Grab handle, phones only, and only where the panel rises from the
			    bottom edge — it is a lie on a centred plate. */}
			{variant !== "center" && (
				<span
					aria-hidden
					className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-pill bg-primary/20 sm:hidden"
				/>
			)}
			{children}
		</motion.div>
	);
}

/** Title row with the standard close chip. */
export function OverlayHeader({
	title,
	count,
	onClose,
	closeLabel = "Close",
	children,
}: {
	title?: React.ReactNode;
	/** Rendered next to the title in muted tabular figures. */
	count?: React.ReactNode;
	onClose: () => void;
	closeLabel?: string;
	/** Replaces the title entirely — a search field, a segmented control. */
	children?: React.ReactNode;
}) {
	return (
		<div className="flex h-14 shrink-0 items-center gap-2 px-4">
			{children ?? (
				<h2 className="flex-1 truncate font-sans text-[calc(16px*var(--ws-fs))] font-semibold tracking-[-0.005em] text-primary">
					{title}
					{count != null && (
						<span className="relative ml-1.5 inline-block font-normal tabular-nums text-muted">
							{/* A list shrinking or growing rolls its number. Not on
							    open: the panel's own entrance is the event then. */}
							<AnimatePresence mode="popLayout" initial={false}>
								<motion.span
									key={
										typeof count === "number" || typeof count === "string"
											? count
											: "count"
									}
									{...swap}
									className="inline-block"
								>
									{count}
								</motion.span>
							</AnimatePresence>
						</span>
					)}
				</h2>
			)}
			<motion.button
				type="button"
				onClick={onClose}
				aria-label={closeLabel}
				{...press}
				/* A tint, not another blur — nesting backdrop-filter inside a
				   blurred panel blurs the panel's own fill. The DS secondary
				   icon button at sm: 32px circle, wash fill, hairline ring,
				   16px glyph; touch screens extend it to a 44px hit area. */
				className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-muted ring-1 ring-inset ring-hairline transition-colors before:absolute before:-inset-1.5 before:content-[''] hover:bg-primary/10 hover:text-primary"
			>
				<X size={16} />
			</motion.button>
		</div>
	);
}
