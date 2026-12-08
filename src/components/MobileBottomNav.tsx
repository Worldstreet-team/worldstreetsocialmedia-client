"use client";

import Link from "next/link";
import { useAppPathname } from "@/i18n/useAppPathname";
import { Binoculars, ChatCircleDots, House, MonitorPlay } from "@phosphor-icons/react";
import { BadgedIcon } from "@/components/ui/Badge";
import { useAtomValue } from "jotai";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { useT } from "@/i18n/client";
import { usePostLayerOpen } from "@/components/feed/PostLayer";
import { WsDock } from "@/ws/nav/dock";

/**
 * The phone bottom bar is the shared WorldStreet dock (ws/nav/dock.tsx, Owen 8 Dec 2026): Home, Explore, Videos and
 * Messages around the round WorldStreet button that opens the platform switcher. Profile left the bar: it is the
 * avatar row at the top of the menu drawer (MobileNavigation). Phones only (the dock hides itself from md up).
 */
export const MobileBottomNav = () => {
	const t = useT();
	const pathname = useAppPathname();
	const unreadMessages = useAtomValue(unreadMessagesCountAtom);
	// Reading a post (the layer over the feed, or the post's own page) the dock steps aside.
	const postOpen = usePostLayerOpen();

	// Not on auth/onboarding flows, a post, or deep in a conversation (its own composer sits at the bottom).
	if (
		postOpen ||
		pathname.startsWith("/post/") ||
		pathname.startsWith("/sign-in") ||
		pathname.startsWith("/sign-up") ||
		pathname.startsWith("/onboarding") ||
		(pathname.startsWith("/messages/") && pathname.split("/").length > 2)
	) {
		return null;
	}

	const on = (active: boolean) => (active ? "fill" : "regular");
	const home = pathname === "/";
	const explore = pathname.startsWith("/explore");
	// Exact-match /live (plus real subroutes): a bare startsWith("/live") would also catch /live-now.
	const videos = pathname === "/live" || pathname.startsWith("/live/");
	const messages = pathname.startsWith("/messages");

	return (
		<WsDock
			current="social"
			homeHref="/"
			linkAs={Link}
			upTo="md"
			items={[
				{ href: "/", label: t("nav.home"), active: home, icon: <House size={20} weight={on(home)} aria-hidden /> },
				{ href: "/explore", label: t("nav.explore"), active: explore, icon: <Binoculars size={20} weight={on(explore)} aria-hidden /> },
				{ href: "/live", label: t("nav.videos"), active: videos, icon: <MonitorPlay size={20} weight={on(videos)} aria-hidden /> },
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
	);
};
