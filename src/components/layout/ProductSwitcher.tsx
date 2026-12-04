"use client";

import { ArrowRight, GearSix } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ProductMark } from "@/components/layout/products/dial";
import { OverlayScrim } from "@/components/ui/Overlay";
import { ECOSYSTEM } from "@/data/ecosystem";
import { useT } from "@/i18n/client";
import { DUR, EASE, EASE_IN } from "@/lib/motion-presets";
import clsx from "clsx";

/** The hub: the home of the account (the same origin proxy.ts signs in at). */
export const HUB_URL = "https://www.worldstreetgold.com";

const WIDTH = 392;

/**
 * WorldStreet's W on its gold tile (the Figma capsule and switcher mark):
 * solid, not the self-drawing BrandMark, because a tile is a door, not a
 * moment. Always WorldStreet gold (owner 2026-12-04): it is WorldStreet's
 * mark, not WorldSpace's, so it never follows the app palette.
 */
export function WorldStreetTile({ size = 40, className }: { size?: number; className?: string }) {
	return (
		<span
			aria-hidden
			className={clsx(
				"flex shrink-0 items-center justify-center rounded-[28%] bg-[#EAB308] text-[#0C0A09]",
				className,
			)}
			style={{ width: size, height: size }}
		>
			<svg viewBox="0 0 435.32 245.73" width={Math.round(size * 0.56)} fill="currentColor" focusable="false" aria-hidden="true">
				<polygon points="0,0 159.68,0 217.66,102.5 139.01,245.73" />
				<polygon points="435.32,0 275.64,0 217.66,102.5 296.32,245.73" />
			</svg>
		</span>
	);
}

type Place =
	| { kind: "popover"; left: number; top: number }
	| { kind: "sheet" };

function place(anchor: HTMLElement | null): Place {
	if (!anchor || window.innerWidth < 768) return { kind: "sheet" };
	const r = anchor.getBoundingClientRect();
	const rail = anchor.closest("[data-ws-rail]") as HTMLElement | null;
	// A collapsed rail is 72px wide: the card opens beside it, not under a
	// 40px tile it would cover.
	const narrow = rail ? rail.getBoundingClientRect().width < 120 : false;
	const left = narrow ? (rail?.getBoundingClientRect().right ?? r.right) + 8 : r.left;
	const top = narrow ? r.top : r.bottom + 8;
	return {
		kind: "popover",
		left: Math.max(8, Math.min(left, window.innerWidth - WIDTH - 8)),
		top: Math.max(8, Math.min(top, window.innerHeight - 480)),
	};
}

/**
 * The Product Switcher (Figma NAVIGATION / Product Switcher): opened from the
 * sidebar header (product name + chevron) on a desktop and from the drawer's
 * WorldStreet capsule on a phone. The Hub first, as the home of the account,
 * then the WorldStreet products as a 3x3 grid, then Account & settings.
 *
 * The products are exactly the app's own list (data/ecosystem.ts), each
 * opening in a new tab as it always has. Arrow keys move between tiles in
 * the grid's own geometry; Escape closes and hands focus back to the control
 * that opened it.
 */
export function ProductSwitcher({
	anchor,
	open,
	onClose,
}: {
	anchor: React.RefObject<HTMLElement | null>;
	open: boolean;
	onClose: () => void;
}) {
	const t = useT();
	const reduced = useReducedMotionConfig();
	const [mounted, setMounted] = useState(false);
	const [where, setWhere] = useState<Place>({ kind: "sheet" });
	const panel = useRef<HTMLDivElement>(null);
	useEffect(() => setMounted(true), []);

	useLayoutEffect(() => {
		if (open) setWhere(place(anchor.current));
	}, [open, anchor]);

	const close = useCallback(
		(refocus: boolean) => {
			onClose();
			if (refocus) anchor.current?.focus({ preventScroll: true });
		},
		[onClose, anchor],
	);

	// Escape (focus goes home), a resize, and the page's scroll lock.
	useEffect(() => {
		if (!open) return;
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.stopPropagation();
			close(true);
		};
		const resize = () => close(false);
		window.addEventListener("keydown", key, true);
		window.addEventListener("resize", resize);
		const prev = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		return () => {
			window.removeEventListener("keydown", key, true);
			window.removeEventListener("resize", resize);
			document.body.style.overflow = prev;
		};
	}, [open, close]);

	// Focus lands on the Hub when the card opens.
	useEffect(() => {
		if (!open) return;
		const id = window.requestAnimationFrame(() => {
			panel.current?.querySelector<HTMLElement>("[data-tile]")?.focus({ preventScroll: true });
		});
		return () => window.cancelAnimationFrame(id);
	}, [open]);

	/** Arrows walk the tiles: the Hub row, the 3x3 grid, the footer row. */
	const onKeyDown = (e: React.KeyboardEvent) => {
		const tiles = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? []);
		const i = tiles.indexOf(document.activeElement as HTMLElement);
		if (i < 0) return;
		const last = tiles.length - 1;
		// 0 = hub, 1..9 = grid, last = footer.
		const gridStart = 1;
		const gridEnd = last - 1;
		let next = i;
		switch (e.key) {
			case "ArrowRight":
				next = Math.min(last, i + 1);
				break;
			case "ArrowLeft":
				next = Math.max(0, i - 1);
				break;
			case "ArrowDown":
				if (i === 0) next = gridStart;
				else if (i >= gridStart && i <= gridEnd) next = i + 3 > gridEnd ? last : i + 3;
				break;
			case "ArrowUp":
				if (i === last) next = gridEnd - 1;
				else if (i >= gridStart && i <= gridEnd) next = i - 3 < gridStart ? 0 : i - 3;
				break;
			case "Home":
				next = 0;
				break;
			case "End":
				next = last;
				break;
			default:
				return;
		}
		e.preventDefault();
		tiles[next]?.focus();
	};

	if (!mounted) return null;

	const sheet = where.kind === "sheet";

	return createPortal(
		<AnimatePresence>
			{open && (
				<OverlayScrim
					key="switcher-scrim"
					onClose={() => close(false)}
					dim={sheet}
					label={t("common.close")}
				/>
			)}
			{open && (
				<motion.div
					key="switcher-panel"
					ref={panel}
					role="dialog"
					aria-modal="true"
					aria-label={t("nav.switchProduct")}
					onKeyDown={onKeyDown}
					initial={reduced ? { opacity: 0 } : sheet ? { y: "100%" } : { opacity: 0, y: -6, scale: 0.98 }}
					animate={
						reduced
							? { opacity: 1 }
							: sheet
								? { y: 0, transition: { type: "spring", stiffness: 420, damping: 40 } }
								: { opacity: 1, y: 0, scale: 1, transition: { duration: DUR.base, ease: EASE } }
					}
					exit={
						reduced
							? { opacity: 0 }
							: sheet
								? { y: "100%", transition: { duration: DUR.fast, ease: EASE_IN } }
								: { opacity: 0, y: -4, transition: { duration: DUR.fast, ease: EASE_IN } }
					}
					style={
						where.kind === "popover"
							? { left: where.left, top: where.top, width: WIDTH, transformOrigin: "top left" }
							: undefined
					}
					className={clsx(
						"fixed z-modal flex flex-col gap-3 border border-primary/[0.12] bg-surface p-4 text-primary shadow-sheet",
						sheet
							? "inset-x-0 bottom-0 rounded-t-3xl pb-[calc(16px+var(--ws-safe-bottom))]"
							: "rounded-[24px]",
					)}
				>
					{sheet && <div aria-hidden className="mx-auto -mt-1 h-1 w-10 rounded-pill bg-primary/20" />}
					<p className="px-1 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-muted">
						Switch product
					</p>

					{/* The Hub, the home of the account. */}
					<a
						data-tile
						href={HUB_URL}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() => close(false)}
						className="group flex items-center gap-3 rounded-2xl bg-primary/5 p-3 outline-none transition-colors hover:bg-primary/10 focus-visible:shadow-[var(--cx-focus-ring)]"
					>
						<WorldStreetTile size={48} />
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-tight text-primary md:text-[calc(17px*var(--ws-fs))]">
								Hub
							</span>
							<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
								{t("products.hubCaption")}
							</span>
						</span>
						<ArrowRight size={20} className="shrink-0 text-primary" aria-hidden />
					</a>

					{/* The products, three by three. */}
					<div className="grid grid-cols-3 gap-1">
						{ECOSYSTEM.map((app) => (
							<a
								key={app.title}
								data-tile
								href={app.href}
								target="_blank"
								rel="noopener noreferrer"
								title={app.description}
								onClick={() => close(false)}
								className="group flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl px-1 py-3 text-center outline-none transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:shadow-[var(--cx-focus-ring)]"
							>
								<span className="flex h-11 w-11 items-center justify-center rounded-pill bg-primary/[0.08] text-primary">
									<ProductMark title={app.title} size={app.title === "Xstream" || app.title === "Vivid AI" ? 26 : 30} />
								</span>
								<span className="line-clamp-2 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium leading-tight text-primary">
									{app.title}
								</span>
								<span className="sr-only">{app.description}</span>
							</a>
						))}
					</div>

					<div className="border-t border-hairline pt-2">
						<Link
							data-tile
							href="/settings"
							onClick={() => close(false)}
							className="flex h-11 items-center gap-3 rounded-xl px-3 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary outline-none transition-colors hover:bg-primary/5 focus-visible:shadow-[var(--cx-focus-ring)]"
						>
							<GearSix size={20} aria-hidden />
							Account &amp; settings
						</Link>
					</div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
