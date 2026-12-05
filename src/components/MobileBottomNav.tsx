"use client";

import Link from "next/link";
import { usePressPrefetch } from "@/hooks/usePressPrefetch";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAppPathname } from "@/i18n/useAppPathname";
// Nav uses Phosphor with weight="fill" on the active tab, matching the rail.
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Bell, ChatCircleDots, House, Binoculars } from "@phosphor-icons/react";
import clsx from "clsx";
import { motion, useReducedMotionConfig } from "framer-motion";
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai";
import { BadgedIcon } from "@/components/ui/Badge";
import { VividOrb } from "@/components/vivid/VividOrb";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { unreadNotificationsCountAtom } from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { usePostLayerOpen } from "@/components/feed/PostLayer";
import { navShownAtom } from "@/lib/phone-dock";
// Aliased: `press` in this file is already the prefetch-on-pointer-down hook.
import { DUR, EASE, press as pressTap, snappySpring } from "@/lib/motion-presets";

const MotionLink = motion.create(Link);

/**
 * Whether the phone tab bar has folded into its one-tab circle (owner
 * 2026-12-05, X's bar). CreateFab reads it: the plus rides above the full
 * bar and drops level with the circle when it folds.
 */
export const navCollapsedAtom = atom(false);

/* Press feedback only, and only on the glyph. The whole cell is the target,
   so the cell carries the gesture and the glyph answers it. No entrance and
   no pop on becoming active: this bar is tapped all day, and a bar that
   performs on every tap gets tiring by lunch. Nothing here scales the
   blurred bar itself. */
const GLYPH_TAP = { tap: pressTap.whileTap } as const;

/* Geometry of the X-style bar (owner 2026-12-05): one wide pill inset 16px
   from the edges, 64px tall, 12px off the bottom (inside
   `--ws-nav-clearance`, 76px + safe area + 16px, so every `pb-nav` call
   site still clears it). Folded, it is a 56px circle at the bottom-left. */
const BAR_H = 64;
const DOT = 56;
const BAR_PAD = 8;

const navIcon = (Icon: PhosphorIcon) => {
	const NavIcon = ({ isActive }: { isActive?: boolean }) => (
		// Line glyphs in the rail's own style, filled when active (owner
		// 2026-10-16: the big duotone set "looks disgusting"; keep the
		// Explore glyph's style). Five even cells, no labels: clean.
		<Icon
			size={24}
			weight={isActive ? "fill" : "regular"}
			aria-hidden="true"
		/>
	);
	NavIcon.displayName = `NavIcon(${Icon.displayName ?? "icon"})`;
	return NavIcon;
};

const HomeIcon = navIcon(House);
// Binoculars matches the rail's Explore glyph (owner rulings 2026-08-28 +
// 2026-09-03: the tab is the explore ROUTE, wearing the explore glyph).
const SearchIcon = navIcon(Binoculars);
const BellIcon = navIcon(Bell);
const MessageIcon = navIcon(ChatCircleDots);
/** Vivid takes the middle, where X keeps its assistant (owner 2026-12-05).
 *  Its dot sphere is already monochrome (currentColor), so it reads as one
 *  of the line glyphs; still at rest, turning slowly only while it is the
 *  open tab. */
const VividIcon = ({ isActive }: { isActive?: boolean }) => (
	<span aria-hidden="true" className="flex size-6 items-center justify-center">
		<VividOrb size={24} speed={isActive ? 0.6 : 0} />
	</span>
);
VividIcon.displayName = "NavIcon(Vivid)";

export const MobileBottomNav = () => {
	const t = useT();
	const pathname = useAppPathname();
	const press = usePressPrefetch();
	const unreadMessages = useAtomValue(unreadMessagesCountAtom);
	const unreadNotifications = useAtomValue(unreadNotificationsCountAtom);
	// Reading a post, the bar slides down out of the way and comes back up
	// when you leave it (owner 2026-10-16): the layer over the feed, or the
	// post's own page.
	const postOpen = usePostLayerOpen();
	const reduced = useReducedMotionConfig();
	const tucked = postOpen || pathname.startsWith("/post/");
	// The Space keeps the bar, TikTok-style (owner 2026-10-16), on solid
	// black under the video. Exact-match /live (plus real subroutes): a bare
	// startsWith("/live") would also catch /live-now.
	const onSpace = pathname === "/live" || pathname.startsWith("/live/");

	/* The bar's full width, measured, so the fold can animate between two
	   pixel widths and the active glyph knows how far it travels. */
	const rowRef = useRef<HTMLDivElement>(null);
	const [fullW, setFullW] = useState(0);
	useLayoutEffect(() => {
		const el = rowRef.current;
		if (!el) return;
		const measure = () => {
			const cs = getComputedStyle(el);
			setFullW(
				el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
			);
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, [pathname]);

	/* Scroll down and the bar folds to the active tab; scroll up and it
	   opens again (owner 2026-12-05, X's bar). Only the main column
	   (#ws-main-scroll, MainShell) drives it, listened for at the document in
	   the capture phase so a remounted scroller needs no re-wiring. Pages
	   without that scroller (Messages, The Space, Vivid's own panes) never
	   fold: the bar behaves there exactly as it did. Every navigation opens
	   it again. */
	const [collapsed, setCollapsed] = useAtom(navCollapsedAtom);
	useEffect(() => {
		setCollapsed(false);
		if (onSpace) return;
		const phone = window.matchMedia("(max-width: 767px)");
		// From the top: a navigation lands there, and a restored scroll that
		// jumps down reads as one long run down, which folds the bar.
		let last = 0;
		let run = 0;
		const onScroll = (e: Event) => {
			const el = e.target;
			if (!(el instanceof HTMLElement) || el.id !== "ws-main-scroll") return;
			if (!phone.matches) return;
			const y = el.scrollTop;
			const d = y - last;
			last = y;
			// Near the top it is always open (and iOS bounce reads negative).
			if (y < 64) {
				run = 0;
				setCollapsed(false);
				return;
			}
			if (d === 0) return;
			// A run in one direction; a turn starts counting again, so a jitter
			// of a few pixels never flips the bar.
			if (Math.sign(d) !== Math.sign(run)) run = 0;
			run += d;
			if (run > 24) setCollapsed(true);
			else if (run < -24) setCollapsed(false);
		};
		document.addEventListener("scroll", onScroll, { capture: true, passive: true });
		return () => document.removeEventListener("scroll", onScroll, { capture: true });
	}, [pathname, onSpace, setCollapsed]);

	// The phone bottom stack (lib/phone-dock) needs to know whether the bar
	// is on screen: the room pill and the + sit relative to it.
	const hiddenRoute =
		pathname.startsWith("/sign-in") ||
		pathname.startsWith("/sign-up") ||
		pathname.startsWith("/onboarding") ||
		(pathname.startsWith("/messages/") && pathname.split("/").length > 2);
	const setNavShown = useSetAtom(navShownAtom);
	useEffect(() => {
		const phone = window.matchMedia("(max-width: 767px)");
		const sync = () => setNavShown(phone.matches && !hiddenRoute && !tucked);
		sync();
		phone.addEventListener("change", sync);
		return () => {
			phone.removeEventListener("change", sync);
			setNavShown(false);
		};
	}, [hiddenRoute, tucked, setNavShown]);

	const navItems = [
		{
			href: "/",
			icon: HomeIcon,
			label: t("nav.home"),
			active: pathname === "/",
		},
		{
			href: "/explore",
			icon: SearchIcon,
			label: t("nav.explore"),
			active: pathname.startsWith("/explore"),
		},
		{
			href: "/vivid",
			icon: VividIcon,
			label: t("nav.vivid"),
			active: pathname === "/vivid" || pathname.startsWith("/vivid/"),
		},
		{
			href: "/notifications",
			icon: BellIcon,
			label: t("nav.notifications"),
			active: pathname.startsWith("/notifications"),
			badge: unreadNotifications,
		},
		{
			href: "/messages",
			icon: MessageIcon,
			label: t("nav.messages"),
			active: pathname.startsWith("/messages"),
			badge: unreadMessages,
		},
	];

	// Don't show on auth/onboarding flows.
	if (
		pathname.startsWith("/sign-in") ||
		pathname.startsWith("/sign-up") ||
		pathname.startsWith("/onboarding")
	) {
		return null;
	}

	// Hide on message detail screens (when deep in a conversation)
	if (pathname.startsWith("/messages/") && pathname.split("/").length > 2) {
		return null;
	}

	const folded = collapsed && !onSpace && fullW > 0;
	// The folded circle holds the open tab; off the five (Bookmarks, a
	// community...) it holds Home, unfilled, and a tap opens the bar.
	const activeIndex = navItems.findIndex((item) => item.active);
	const keepIndex = activeIndex < 0 ? 0 : activeIndex;
	const unreadAny = unreadNotifications + unreadMessages > 0;
	const cellW = fullW > 0 ? (fullW - BAR_PAD * 2) / navItems.length : 0;
	const barH = onSpace ? 48 : BAR_H;
	const morph = reduced ? { duration: 0 } : snappySpring;
	const fade = reduced ? { duration: 0 } : { duration: DUR.fast, ease: EASE };

	return (
		<>
			{/* X's tab bar (owner 2026-12-05, replacing the Figma's small
			    left pill): one wide glass pill inset from the edges, five even
			    glyphs, no labels, the open tab on a rounded wash. Glass that
			    follows the theme (one of the sanctioned blurs). Profile left the
			    bar for the header avatar (which opens the drawer, as on X) and
			    The Space for the header's right circle and the drawer.

			    The compose FAB is CreateFab (root layout), the one create entry
			    point; it rides above this bar and drops level with the folded
			    circle. */}
			<motion.div
				initial={false}
				animate={{ y: tucked ? "130%" : 0 }}
				transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 40 }}
				aria-hidden={tucked || undefined}
				inert={tucked || undefined}
				// On The Space the bar wears the dark tokens in either theme, so
				// its glyphs read on the black under the video.
				data-ws-theme={onSpace ? "platform" : undefined}
				// Dropdowns keep clear of the floating bar (lib/dropdown-place).
				data-ws-dock=""
				className={clsx(
					"fixed inset-x-0 bottom-0 md:hidden",
					// The Space sizes its video to a 56px band under it: there the
					// pill sits in that black band instead of floating.
					onSpace ? "z-modal bg-black" : "pointer-events-none z-sticky",
				)}
				style={{
					paddingBottom: onSpace
						? "var(--ws-safe-bottom)"
						: "calc(var(--ws-safe-bottom) + 12px)",
				}}
			>
				<div
					ref={rowRef}
					className={clsx("flex items-end px-4", onSpace && "h-[56px] items-center")}
				>
					<motion.nav
						aria-label={t("nav.main")}
						initial={false}
						animate={{
							width: folded ? DOT : fullW > 0 ? fullW : "100%",
							height: folded ? DOT : barH,
						}}
						transition={morph}
						className={clsx(
							"pointer-events-auto relative shrink-0 overflow-hidden rounded-pill ring-1 ring-inset ring-hairline",
							onSpace
								? "bg-primary/[0.06]"
								: "bg-surface/80 shadow-nav backdrop-blur-[40px] backdrop-saturate-[1.8]",
						)}
						style={fullW > 0 ? undefined : { width: "100%", height: barH }}
					>
						{/* The row keeps its full width while the pill narrows, so
						    nothing reflows: the other glyphs fade and the open one
						    slides to the circle's centre. */}
						<div
							className="absolute inset-y-0 left-0 flex items-center"
							style={{
								width: fullW > 0 ? fullW : "100%",
								paddingInline: BAR_PAD,
							}}
						>
							{navItems.map((item, i) => {
								const kept = i === keepIndex;
								const dx = cellW ? DOT / 2 - (BAR_PAD + cellW * (i + 0.5)) : 0;
								return (
									<motion.div
										key={item.href}
										initial={false}
										animate={{
											opacity: folded && !kept ? 0 : 1,
											x: folded && kept ? dx : 0,
										}}
										transition={folded && !kept ? fade : morph}
										className="flex h-full min-w-0 flex-1 items-center justify-center"
									>
										<MotionLink
											href={item.href}
											{...press(item.href)}
											whileTap="tap"
											aria-label={item.label}
											aria-current={item.active ? "page" : undefined}
											tabIndex={folded ? -1 : undefined}
											className="relative flex h-12 w-full max-w-[64px] items-center justify-center rounded-pill text-primary"
										>
											{/* Active = the filled glyph on a rounded wash, X's
											    grammar. Folded, the circle itself is the wash. */}
											{item.active && (
												<motion.span
													aria-hidden
													initial={false}
													animate={{ opacity: folded ? 0 : 1 }}
													transition={fade}
													className="absolute inset-0 rounded-pill bg-primary/10"
												/>
											)}
											<motion.span
												variants={GLYPH_TAP}
												transition={pressTap.transition}
												className="relative flex"
											>
												<BadgedIcon
													count={folded ? 0 : item.badge}
													label={item.label}
													size={24}
												>
													<item.icon isActive={item.active} />
												</BadgedIcon>
											</motion.span>
										</MotionLink>
									</motion.div>
								);
							})}
						</div>

						{/* Folded: the circle is one button that opens the bar
						    again (owner: expanding beats navigating), with a brand
						    dot while anything is unread, like X's blue dot. */}
						{folded && (
							<button
								type="button"
								onClick={() => setCollapsed(false)}
								aria-label={t("nav.showTabs")}
								className="absolute inset-0 z-10 cursor-pointer rounded-pill"
							>
								{unreadAny && (
									<span
										aria-hidden
										className="absolute top-2.5 right-2.5 size-2 rounded-pill bg-brand"
									/>
								)}
							</button>
						)}
					</motion.nav>
				</div>
			</motion.div>
		</>
	);
};
