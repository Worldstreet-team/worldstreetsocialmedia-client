"use client";

import { X } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { PostComposer } from "@/components/feed/PostComposer";
import {
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { useT } from "@/i18n/client";
import { motionReduced } from "@/lib/motion";
import {
	EASE,
	EASE_IN,
	EASE_POUR,
	EASE_POUR_BACK,
	EASE_SHEET,
	OPEN_FROM,
	cssEase,
	press,
} from "@/lib/motion-presets";
import {
	cancelAnimations,
	liveRect,
	originTransform,
	recentOrigin,
} from "@/lib/origin";
import { draftsAtom, draftsOpenAtom } from "@/store/drafts.atom";
import { composeOpenAtom, goLiveOpenAtom } from "@/store/ui.atom";

/**
 * The compose window (owner ruling 2026-09-03): posting must never require
 * going back home. The sidebar Post button and the create FAB open THIS —
 * the real PostComposer in an overlay — from any route.
 *
 * Shape is the ratified composer decision: phones get the near-full sheet
 * (grab handle, drag-dismiss), desktop the centred plate. Since 2026-10-11
 * it is a Halo glass window in the user's theme, and its header
 * is the one switch between the three things you can start here: a post,
 * a live stream or a Space (post flow, states 01, 09 and 10).
 *
 * Mounted in the root layout OUTSIDE app/template.tsx — a fixed panel inside
 * the template's transient transform gets trapped by it (same rule as the
 * FAB and the palette).
 *
 * On a desktop it pours out of the button that opened it and drains back
 * into it (owner 2026-12-03, prototype port, PROTOTYPE-NOTES 3.10): the
 * panel starts as the button (its rect, its pill corners, a flash of its
 * colour), glides to its place with a small overshoot, and the contents
 * rise in behind it. The opener is the control pressed just before (see
 * `recentOrigin`), so no call site passes anything. With no opener (a
 * keyboard shortcut, Vivid), on a phone (the bottom sheet stays) or under
 * reduced motion it keeps the Overlay's own entrance.
 */

/** The panel's corner radius at rest (rounded-2xl). */
const PANEL_RADIUS = 20;

function canPour() {
	return (
		typeof window !== "undefined" &&
		!motionReduced() &&
		window.matchMedia("(min-width: 640px)").matches
	);
}

function setHidden(el: Element, hidden: boolean) {
	if (el instanceof HTMLElement) el.style.visibility = hidden ? "hidden" : "";
}

/** Every pour/drain is WAAPI on the live panel; framer only holds it. */
const POUR_MOTION = { initial: false, animate: {}, exit: {} } as const;
export function ComposeSheet() {
	const t = useT();
	const router = useRouter();
	const [open, setOpen] = useAtom(composeOpenAtom);
	const setGoLive = useSetAtom(goLiveOpenAtom);
	const setDraftsOpen = useSetAtom(draftsOpenAtom);
	const drafts = useAtomValue(draftsAtom);
	const close = useCallback(() => setOpen(false), [setOpen]);
	const panelRef = useRef<HTMLDivElement | null>(null);
	const flashRef = useRef<HTMLSpanElement | null>(null);
	const postedRef = useRef(false);

	// The button this window poured out of, chosen as it opens; while it is
	// set, the panel stays mounted through `closing` to drain back into it.
	const [pour, setPour] = useState<{ el: Element } | null>(null);
	const [closing, setClosing] = useState(false);
	const [wasOpen, setWasOpen] = useState(open);
	if (wasOpen !== open) {
		setWasOpen(open);
		if (open) {
			const el = canPour() ? recentOrigin() : null;
			setPour(el ? { el } : null);
			setClosing(false);
			postedRef.current = false;
		} else if (pour) setClosing(true);
	}
	const dialog = () =>
		panelRef.current?.querySelector<HTMLElement>('[role="dialog"]') ?? null;

	// Pour out of the button.
	// biome-ignore lint/correctness/useExhaustiveDependencies: plays once per open, keyed on the pour chosen as it opened.
	useLayoutEffect(() => {
		if (!pour || !open) return;
		const panel = dialog();
		if (!panel) return;
		const flash = flashRef.current;
		const content = panel.querySelectorAll("[data-pour-content]");
		cancelAnimations(panel, flash, ...content);
		const to = panel.getBoundingClientRect();
		const from = liveRect(pour.el);
		if (!from) {
			panel.animate(
				[
					{ opacity: 0, transform: "translateY(16px) scale(0.98)" },
					{ opacity: 1, transform: "none" },
				],
				{ duration: OPEN_FROM.postPlain, easing: cssEase(EASE_SHEET) },
			);
			return;
		}
		const { dx, dy, sx, sy } = originTransform(from, to);
		const r = from.height / 2;
		panel.animate(
			[
				{
					transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
					clipPath: `inset(0px round ${r / sx}px / ${r / sy}px)`,
				},
				{
					transform: `translate(${dx * 0.03}px, ${dy * 0.03 - 6}px) scale(1.014, 0.986)`,
					clipPath: `inset(0px round ${PANEL_RADIUS}px)`,
					offset: 0.6,
				},
				// Past the box at the end, so the sheet shadow is not cut
				// when the clip comes off.
				{ transform: "none", clipPath: `inset(-48px round ${PANEL_RADIUS + 48}px)` },
			],
			{ duration: OPEN_FROM.pourOpen, easing: cssEase(EASE_POUR) },
		);
		// The panel starts the colour of the button.
		const bg = getComputedStyle(pour.el).backgroundColor;
		if (flash && bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
			flash.style.background = bg;
			flash.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: OPEN_FROM.pourFlash,
				easing: cssEase(EASE),
			});
		}
		for (const [i, c] of [...content].entries())
			c.animate(
				[
					{ opacity: 0, transform: "translateY(8px)", filter: "blur(4px)" },
					{ opacity: 1, transform: "none", filter: "blur(0px)" },
				],
				{
					duration: OPEN_FROM.pourContentIn,
					delay: OPEN_FROM.pourContentDelay + i * OPEN_FROM.pourContentStep,
					easing: cssEase(EASE),
					fill: "backwards",
				},
			);
		// The button is the panel now; it is back when the pour lands.
		setHidden(pour.el, true);
		const t = window.setTimeout(() => setHidden(pour.el, false), OPEN_FROM.pourOpen);
		return () => {
			window.clearTimeout(t);
			setHidden(pour.el, false);
		};
	}, [pour]);

	// Drain back into it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per close.
	useLayoutEffect(() => {
		if (!closing || !pour) return;
		const panel = dialog();
		const finish = () => setClosing(false);
		// Dragged off on a phone-width pointer: already gone.
		if (!panel || panel.style.opacity === "0") {
			finish();
			return;
		}
		const flash = flashRef.current;
		const content = panel.querySelectorAll("[data-pour-content]");
		cancelAnimations(panel, flash, ...content);
		panel.style.pointerEvents = "none";
		const into = postedRef.current ? null : liveRect(pour.el);
		let anim: Animation;
		if (into) {
			const box = panel.getBoundingClientRect();
			const { dx, dy, sx, sy } = originTransform(into, box);
			const r = into.height / 2;
			for (const c of content)
				c.animate([{ opacity: 1 }, { opacity: 0 }], {
					duration: OPEN_FROM.pourContentOut,
					easing: cssEase(EASE_IN),
					fill: "forwards",
				});
			const bg = getComputedStyle(pour.el).backgroundColor;
			if (flash && bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
				flash.style.background = bg;
				flash.animate([{ opacity: 0 }, { opacity: 1 }], {
					duration: 300,
					delay: 140,
					easing: cssEase(EASE),
					fill: "both",
				});
			}
			anim = panel.animate(
				[
					{ transform: "none", clipPath: `inset(0px round ${PANEL_RADIUS}px)` },
					{
						transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
						clipPath: `inset(0px round ${r / sx}px / ${r / sy}px)`,
					},
				],
				{
					duration: OPEN_FROM.pourClose,
					easing: cssEase(EASE_POUR_BACK),
					fill: "forwards",
				},
			);
			setHidden(pour.el, true);
			const el = pour.el;
			anim.finished.then(
				() => {
					setHidden(el, false);
					// The button takes the window back with a small spring.
					el.animate(
						[
							{ transform: "scale(0.82)" },
							{ transform: "scale(1.06)", offset: 0.6 },
							{ transform: "none" },
						],
						{ duration: OPEN_FROM.pourLand, easing: cssEase(EASE) },
					);
				},
				() => setHidden(el, false),
			);
		} else {
			// Posted, or the button has gone: rise (posted) or sink away.
			anim = panel.animate(
				[
					{ opacity: 1, transform: "none" },
					{
						opacity: 0,
						transform: postedRef.current
							? "translateY(-24px) scale(0.96)"
							: "translateY(16px) scale(0.98)",
					},
				],
				{
					duration: OPEN_FROM.postPlain,
					easing: cssEase(EASE_IN),
					fill: "forwards",
				},
			);
		}
		anim.finished.then(finish, finish);
	}, [closing]);

	useOverlayDismiss(open, close);

	// Focus the sheet's OWN composer input — never a #post-composer-input
	// query, which would find the feed's composer first on the home route.
	useEffect(() => {
		if (!open) return;
		const id = window.setTimeout(() => {
			panelRef.current
				?.querySelector<HTMLElement>("[contenteditable], textarea")
				?.focus();
		}, 120);
		return () => window.clearTimeout(id);
	}, [open]);

	// Go live and Space keep their own setup surfaces; the switch hands over
	// to them so all three start from the same window.
	const modes = [
		{ key: "post", label: t("composer.post"), run: () => {} },
		{
			key: "live",
			label: t("fab.live"),
			run: () => {
				close();
				setGoLive(true);
			},
		},
		{
			key: "space",
			label: t("fab.space"),
			run: () => {
				close();
				router.push("/voice?create=1");
			},
		},
	];

	return (
		<AnimatePresence>
			{open && (
				<OverlayScrim
					key="compose-scrim"
					blur
					onClose={close}
					label={t("common.close")}
				/>
			)}
			{(open || closing) && (
				<div key="compose-sheet" ref={panelRef}>
					<OverlayPanel
						variant="sheet"
						ground="solid"
						label={t("fab.post")}
						dragClose={close}
						motionOverride={pour ? POUR_MOTION : undefined}
						className="max-h-[92dvh] sm:!w-[min(600px,94vw)]"
					>
						<div
							data-pour-content
							className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-4"
						>
							<div className="flex w-[96px] shrink-0">
								<motion.button
									type="button"
									onClick={close}
									aria-label={t("common.close")}
									{...press}
									className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
								>
									<X size={18} />
								</motion.button>
							</div>
							<div className="flex flex-1 justify-center">
								<div className="flex items-center gap-0.5 rounded-pill bg-[var(--cx-surface)] p-1 ring-1 ring-inset ring-hairline">
									{modes.map((m) => (
										<button
											key={m.key}
											type="button"
											onClick={m.run}
											aria-pressed={m.key === "post"}
											className={clsx(
												"flex h-9 cursor-pointer items-center gap-1.5 rounded-pill px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium transition-colors",
												m.key === "post"
													? "bg-[var(--cx-surface-3)] text-primary"
													: "text-muted hover:text-primary",
											)}
										>
											{m.key === "live" && (
												<span aria-hidden className="h-1.5 w-1.5 rounded-pill bg-danger" />
											)}
											{m.label}
										</button>
									))}
								</div>
							</div>
							<div className="flex w-[96px] shrink-0 justify-end">
								{drafts.length > 0 && (
									<button
										type="button"
										onClick={() => setDraftsOpen(true)}
										className="flex h-10 cursor-pointer items-center gap-2 rounded-pill pl-3.5 pr-2 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary"
									>
										{t("fab.drafts")}
										<span className="flex h-6 min-w-6 items-center justify-center rounded-pill bg-primary/10 px-1.5 text-[calc(12px*var(--ws-fs))] font-semibold tabular-nums text-primary">
											{drafts.length}
										</span>
									</button>
								)}
							</div>
						</div>
						<div
							data-pour-content
							className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
						>
							<PostComposer
								onPostSuccess={() => {
									postedRef.current = true;
									close();
								}}
								alwaysOpen
							/>
						</div>
						{pour && (
							<span
								ref={flashRef}
								aria-hidden
								className="pointer-events-none absolute inset-0 opacity-0"
							/>
						)}
					</OverlayPanel>
				</div>
			)}
		</AnimatePresence>
	);
}
