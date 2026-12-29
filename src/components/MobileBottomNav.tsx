"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useAppPathname } from "@/i18n/useAppPathname";
import { Bell, Binoculars, ChatCircleDots, House } from "@phosphor-icons/react";
import clsx from "clsx";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { BadgedIcon } from "@/components/ui/Badge";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { unreadNotificationsCountAtom } from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { usePostLayerOpen } from "@/components/feed/PostLayer";
import { navShownAtom } from "@/lib/phone-dock";
import { WsDock } from "@/ws/nav/dock";

/**
 * Whether the phone bar has folded to a circle. The shared dock never folds,
 * so this stays false; CreateFab, the room pill and LiveDock still read it.
 */
export const navCollapsedAtom = atom(false);

/**
 * The phone bottom bar is the shared WorldStreet dock (ws/nav/dock.tsx, Owen 8 Dec 2026), carrying the redesign's
 * tabs (Home, Explore, Notifications, Messages) around the round WorldStreet button that opens the platform
 * switcher. Vivid, the redesign's middle tab, is in the menu drawer (MobileNavigation).
 */
export const MobileBottomNav = () => {
	const t = useT();
	const pathname = useAppPathname();
	const unreadMessages = useAtomValue(unreadMessagesCountAtom);
	const unreadNotifications = useAtomValue(unreadNotificationsCountAtom);
	// Reading a post (the layer over the feed, or the post's own page) the dock steps aside.
	const postOpen = usePostLayerOpen();
	// The Space keeps the bar, on the black band under the video. Exact-match /live (plus real subroutes): a bare
	// startsWith("/live") would also catch /live-now.
	const onSpace = pathname === "/live" || pathname.startsWith("/live/");

	// Not on auth/onboarding flows, a post, or deep in a conversation (its own composer sits at the bottom).
	const hidden =
		postOpen ||
		pathname.startsWith("/post/") ||
		pathname.startsWith("/sign-in") ||
		pathname.startsWith("/sign-up") ||
		pathname.startsWith("/onboarding") ||
		(pathname.startsWith("/messages/") && pathname.split("/").length > 2);

	// The phone bottom stack (lib/phone-dock) needs to know whether the bar
	// is on screen: the room pill and the + sit relative to it.
	const setNavShown = useSetAtom(navShownAtom);
	useEffect(() => {
		const phone = window.matchMedia("(max-width: 767px)");
		const sync = () => setNavShown(phone.matches && !hidden);
		sync();
		phone.addEventListener("change", sync);
		return () => {
			phone.removeEventListener("change", sync);
			setNavShown(false);
		};
	}, [hidden, setNavShown]);

	if (hidden) return null;

	const on = (active: boolean) => (active ? "fill" : "regular");
	const home = pathname === "/";
	const explore = pathname.startsWith("/explore");
	const notifications = pathname.startsWith("/notifications");
	const messages = pathname.startsWith("/messages");

	return (
		<div
			// Dropdowns keep clear of the floating bar (lib/dropdown-place), so this box has the bar's real height.
			data-ws-dock=""
			// On The Space the bar wears the dark tokens in either theme, on the black under the video.
			data-ws-theme={onSpace ? "platform" : undefined}
			className={clsx(
				"fixed inset-x-0 bottom-0 md:hidden",
				onSpace
					? "z-modal h-[calc(56px+var(--ws-safe-bottom))] bg-black"
					: "pointer-events-none z-sticky h-[calc(76px+var(--ws-safe-bottom))]",
			)}
		>
			<WsDock
				current="social"
				homeHref="/"
				linkAs={Link}
				upTo="md"
				className={onSpace ? "bottom-[var(--ws-safe-bottom)]" : undefined}
				items={[
					{ href: "/", label: t("nav.home"), active: home, icon: <House size={20} weight={on(home)} aria-hidden /> },
					{ href: "/explore", label: t("nav.explore"), active: explore, icon: <Binoculars size={20} weight={on(explore)} aria-hidden /> },
					{
						href: "/notifications",
						label: t("nav.notifications"),
						active: notifications,
						icon: (
							<BadgedIcon count={unreadNotifications} label={t("nav.notifications")} size={20}>
								<Bell size={20} weight={on(notifications)} aria-hidden />
							</BadgedIcon>
						),
					},
					{
						href: "/messages",
						label: t("nav.messages"),
						active: messages,
						icon: (
							<BadgedIcon count={unreadMessages} label={t("nav.messages")} size={20}>
								<ChatCircleDots size={20} weight={on(messages)} aria-hidden />
							</BadgedIcon>
						),
					},
				]}
			/>
		</div>
	);
};
