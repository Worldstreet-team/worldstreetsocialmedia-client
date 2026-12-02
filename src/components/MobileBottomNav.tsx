"use client";

import Link from "next/link";
import { usePressPrefetch } from "@/hooks/usePressPrefetch";
import { Fragment, useEffect, useState } from "react";
import { useAppPathname } from "@/i18n/useAppPathname";
// Nav uses Phosphor with weight="fill" on the active tab, matching the rail.
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import {
	ChatCircleDots,
	House,
	Binoculars,
	MonitorPlay,
	UserCircle,
} from "@phosphor-icons/react";
import clsx from "clsx";
import { motion, useReducedMotionConfig } from "framer-motion";
import { BadgedIcon } from "@/components/ui/Badge";
import { useAtomValue } from "jotai";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { userAtom } from "@/store/user.atom";
import { useT } from "@/i18n/client";
import { usePostLayerOpen } from "@/components/feed/PostLayer";
// Aliased: `press` in this file is already the prefetch-on-pointer-down hook.
import { press as pressTap } from "@/lib/motion-presets";

const MotionLink = motion.create(Link);

/* Press feedback only, and only on the glyph. The whole cell is the target,
   so the cell carries the gesture and the glyph answers it. No entrance and
   no pop on becoming active: this bar is tapped all day, and a bar that
   performs on every tap gets tiring by lunch. Nothing here scales the
   blurred bar itself. */
const GLYPH_TAP = { tap: pressTap.whileTap } as const;

const navIcon = (Icon: PhosphorIcon) => {
	const NavIcon = ({ isActive }: { isActive?: boolean }) => (
		<Icon
			// Line glyphs in the rail's own style, filled when active (owner
			// 2026-10-16: the big duotone set "looks disgusting"; keep the
			// Explore glyph's style). Five even cells, no labels: clean.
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
const MessageIcon = navIcon(ChatCircleDots);
// The W left the middle (owner 2026-10-16): The Space takes it, in the
// rail's own glyph. The ecosystem is in the drawer's Products.
const SpaceIcon = navIcon(MonitorPlay);


/**
 * The profile tab carries the glyph, not the account's photo (owner ruling
 * 2026-08-28). It previously rendered the avatar; the bar reads as one set of
 * controls, and a photo in a row of line icons breaks that.
 *
 * It also means this tab no longer depends on the user atom, which hydrates on
 * the client — the whole reason this component had to defer its first paint.
 */
const ProfileIcon = ({ isActive }: { isActive?: boolean }) => (
	<UserCircle size={24} weight={isActive ? "fill" : "regular"} aria-hidden />
);
ProfileIcon.displayName = "ProfileIcon";

export const MobileBottomNav = () => {
	const t = useT();
	const pathname = useAppPathname();
	const press = usePressPrefetch();
	const unreadMessages = useAtomValue(unreadMessagesCountAtom);
	const storedUser = useAtomValue(userAtom);
	/**
	 * The icon no longer needs the user, but the HREF still does, and the atom
	 * hydrates on the client: the server renders "/profile" and the client's
	 * first pass would render "/profile/<handle>". React counts that as a
	 * hydration mismatch and throws the whole tree away, re-rendering the app
	 * on every load — the same trap StudioShell defers around.
	 *
	 * Holding the server's answer for one paint costs nothing visible: both
	 * routes land on your own profile.
	 */
	const [hydrated, setHydrated] = useState(false);
	useEffect(() => setHydrated(true), []);
	const user = hydrated ? storedUser : null;
	// Reading a post, the bar slides down out of the way and comes back up
	// when you leave it (owner 2026-10-16): the layer over the feed, or the
	// post's own page.
	const postOpen = usePostLayerOpen();
	const reduced = useReducedMotionConfig();
	const tucked = postOpen || pathname.startsWith("/post/");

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
			href: "/live",
			icon: SpaceIcon,
			label: t("nav.videos"),
			active: pathname === "/live" || pathname.startsWith("/live/"),
		},
		{
			href: "/messages",
			icon: MessageIcon,
			label: t("nav.messages"),
			active: pathname.startsWith("/messages"),
			badge: unreadMessages,
		},
		{
			// Right end, where a thumb reaches last — you go to your own profile
			// deliberately, not while skimming.
			href: user?.username ? `/profile/${user.username}` : "/profile",
			icon: ProfileIcon,
			label: t("nav.profile"),
			active: pathname.startsWith("/profile"),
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

	// The Space keeps the bar, TikTok-style (owner 2026-10-16), on solid
	// black under the video. Exact-match /live (plus real subroutes): a bare
	// startsWith("/live") would also catch /live-now.
	const onSpace = pathname === "/live" || pathname.startsWith("/live/");

	const glyph = (item: (typeof navItems)[number]) => (
		<motion.span variants={GLYPH_TAP} transition={pressTap.transition} className="flex">
			<BadgedIcon count={item.badge} label={item.label} size={24}>
				<item.icon isActive={item.active} />
			</BadgedIcon>
		</motion.span>
	);

	return (
		<>
			{/* The Figma WorldSpace tab bar: a small floating pill on the left,
			    hugging its five glyphs (Profile last, where a thumb reaches
			    last), with CreateFab's gold + level with it on the right. Glass
			    that follows the theme (one of the sanctioned blurs). It floats
			    12px off the bottom and is 56px tall, so it sits inside the
			    existing `--ws-nav-clearance` (76px + safe area + 16px): every
			    `pb-nav` / `bottom-nav` call site still clears it.

			    The compose FAB is CreateFab (root layout), the one create entry
			    point. */}
			<motion.div
				initial={false}
				animate={{ y: tucked ? "130%" : 0 }}
				transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 40 }}
				aria-hidden={tucked || undefined}
				inert={tucked || undefined}
				// On The Space the bar wears the dark tokens in either theme, so
				// its glyphs read on the black under the video.
				data-ws-theme={onSpace ? "platform" : undefined}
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
				<div className={clsx("flex items-center px-4", onSpace && "h-[56px] justify-center")}>
					<div
						className={clsx(
							"pointer-events-auto flex items-center gap-0.5 rounded-pill px-1.5 ring-1 ring-inset ring-hairline",
							onSpace
								? "h-12 bg-primary/[0.06]"
								: "h-14 bg-surface/80 shadow-nav backdrop-blur-[40px] backdrop-saturate-[1.8]",
						)}
					>
						{navItems.map((item) => (
							<Fragment key={item.href}>
								<MotionLink
									href={item.href}
									{...press(item.href)}
									whileTap="tap"
									aria-label={item.label}
									aria-current={item.active ? "page" : undefined}
									className={clsx(
										// Icon-only (owner ruling 2026-09-02): the name lives on
										// as the aria-label and the badge label. Active = the
										// filled glyph on the selected wash, as in the Figma.
										"flex h-11 w-11 shrink-0 items-center justify-center rounded-pill transition-colors",
										item.active ? "bg-primary/10 text-primary" : "text-muted",
									)}
								>
									{glyph(item)}
								</MotionLink>
							</Fragment>
						))}
					</div>
				</div>
			</motion.div>
		</>
	);
};
