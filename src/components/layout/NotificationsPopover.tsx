"use client";

import { StateArt } from "@/components/ui/state-art/StateArt";
import { useCallback, useEffect, useState } from "react";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence } from "framer-motion";
import { Bell } from "@phosphor-icons/react";
import clsx from "clsx";
import { useAtom, useAtomValue } from "jotai";

import { Badge } from "@/components/ui/Badge";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { unreadNotificationsCountAtom } from "@/store/ui.atom";
import {
	notificationsAtom,
	notificationsLoadedAtom,
} from "@/store/notifications.atom";
import { groupNotifications } from "@/components/notifications/notification-groups";
import { NotificationRow } from "@/components/notifications/NotificationRow";
import type { NotificationGroup } from "@/components/notifications/types";
import { markNotificationsReadAction } from "@/lib/notification.actions";
import { followingIdsAtom } from "@/store/ui.atom";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useT } from "@/i18n/client";

/** How many fit before the panel stops being a glance and becomes a page. */
const PREVIEW_COUNT = 6;

/**
 * Notifications as a peek, from the mobile header.
 *
 * They used to be a tab in the bottom bar, which cost a permanent slot for
 * something you check rather than navigate to — and reaching them meant
 * leaving whatever you were reading. A popover answers "anything new?" without
 * moving you off the page, and "See all" is still one tap from the real thing.
 *
 * Fetched on OPEN, not on mount: this sits in the header of every page, and a
 * request per page load to fill a panel nobody opened is a request wasted.
 *
 * The grammar's `anchored` panel: a bottom sheet on a phone, a floating card
 * on anything wider. It replaces the hand-rolled anchor maths this used to do
 * — measuring the bell and portalling to fixed coordinates so the feed's
 * sticky tab bar could not draw through it. The panel is still portalled and
 * now sits at `z-modal`, so there is nothing left to draw through it.
 */
export function NotificationsPopover({
	compact = false,
	placement = "header",
}: {
	/** Mobile top bar: match the 40px circles beside it. */
	compact?: boolean;
	/** `topbar`: the desktop Web Top Bar's bell; the card hangs under it
	 *  instead of parking in the bottom-right corner. */
	placement?: "header" | "topbar";
} = {}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	// Read, never fetched. NotificationCountSync already pulls this list once
	// per app load and the realtime channel keeps it current, so opening the
	// panel costs nothing and shows content immediately.
	const [followingIds, setFollowingIds] = useAtom(followingIdsAtom);
	const { toast } = useToast();

	// Same handlers as the page, so a row behaves identically wherever it is
	// rendered — opening marks the group read, follow-back is optimistic.
	const openGroup = useCallback((group: NotificationGroup) => {
		void markNotificationsReadAction(group.ids);
		setOpen(false);
	}, []);

	const followBack = useCallback(
		async (profileId: string) => {
			if (!profileId) return;
			setFollowingIds((prev) =>
				prev.includes(profileId) ? prev : [...prev, profileId],
			);
			const res = await followUserDirect(profileId);
			if (!res.success) {
				setFollowingIds((prev) => prev.filter((x) => x !== profileId));
				toast(res.message || "Could not follow", { type: "error" });
			}
		},
		[setFollowingIds, toast],
	);

	const all = useAtomValue(notificationsAtom);
	const loaded = useAtomValue(notificationsLoadedAtom);
	const [unread, setUnread] = useAtom(unreadNotificationsCountAtom);

	/**
	 * GROUPED, the same way the full page groups them: "Ada and 4 others liked
	 * your post" rather than five rows that each say "liked your post". Without
	 * this the panel is six near-identical lines and the one thing that is not
	 * a like scrolls out of sight.
	 */
	const groups = groupNotifications(all).slice(0, PREVIEW_COUNT);
	/**
	 * Still PORTALLED to the body rather than nested under the bell, because
	 * the header is `z-sticky` and therefore its own stacking context — a
	 * child at `z-dropdown` cannot rise above a sibling of the HEADER at the
	 * same z, and the feed's sticky tab bar was drawing straight through the
	 * middle of the panel.
	 */
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);

	// Outside click is the scrim's job now; Escape and the scroll lock are the
	// hook's. Nothing is listening while the panel is shut.
	const close = useCallback(() => setOpen(false), []);
	useOverlayDismiss(open, close);

	const toggle = () => {
		const next = !open;
		setOpen(next);
		if (next) {
			// Opening is seeing. The count clears here rather than waiting for
			// the full page, which is what "already read that" should mean.
			setUnread(0);
		}
	};

	return (
		<div className="relative">
			<button
				type="button"
				onClick={toggle}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label={t("nav.notifications")}
				data-notif-anchor
				// The DS icon button: a 40px circle on a hairline ring, the
				// glyph at 20px. Pressed and open take the selected wash.
				className={clsx(
					"relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/5 active:bg-primary/10",
					open && "bg-primary/10",
					compact && "bg-page/40",
				)}
			>
				<Bell size={20} weight={open ? "fill" : "regular"} />
				{/* Always mounted: Badge owns its own presence, and gating it
				    here meant the pill could neither pop in nor leave. */}
				<span className="absolute -right-0.5 -top-0.5">
					<Badge count={unread} />
				</span>
			</button>

			{mounted &&
				createPortal(
					<AnimatePresence>
						{open && (
							// A popover is not a modal: the feed behind it stays
							// lit on desktop, and dims only where the panel owns
							// the screen.
							<OverlayScrim
								key="notif-scrim"
								onClose={close}
								dim={false}
								label={t("nav.notifications")}
							/>
						)}
						{open && (
							<OverlayPanel
								key="notif-panel"
								dragClose={close} variant="anchored"
								label={t("nav.notifications")}
								// Topbar: a measured inline spot. Sidebar: no style, so
								// the panel places itself under the row that opened it
								// (OverlayPanel `desktop="popover"`). Phones keep the
								// bottom sheet.
								style={
									placement === "topbar" && window.innerWidth >= 640
										? { top: 72, bottom: "auto", right: 24, transformOrigin: "top right" }
										: undefined
								}
							>
								<OverlayHeader onClose={close}>
									<span className="flex-1 font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary md:text-[calc(16px*var(--ws-fs))]">
										{t("nav.notifications")}
									</span>
									<Link
										href="/notifications"
										onClick={close}
										className="rounded-pill px-2.5 py-1 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary"
									>
										{t("rail.seeAll")}
									</Link>
								</OverlayHeader>

								{/* Capped in ROWS, not viewport height: a dvh cap lands
								    wherever it lands and slices whichever row is there,
								    which is what the panel was doing — two half-rows
								    visible at once. Each row is 56px, so five rows end on
								    a boundary and the sixth peeking is a scroll hint. */}
								<div className="max-h-[280px] overflow-y-auto overscroll-contain">
									{!loaded ? (
										[0, 1, 2].map((i) => (
											<div key={i} className="flex h-14 items-center gap-2.5 px-3">
												<div className="skeleton h-8 w-8 shrink-0 rounded-pill" />
												<div className="min-w-0 flex-1">
													<div className="skeleton mb-1.5 h-3 w-2/3 rounded-sm" />
													<div className="skeleton h-3 w-1/3 rounded-sm" />
												</div>
											</div>
										))
									) : groups.length === 0 ? (
										// The page's bell, small: the same glyph the All tab
										// morphs from.
										<div className="flex flex-col items-center gap-1.5 px-3 py-5">
											<StateArt scene="bell" className="size-[72px]" />
											<p className="font-sans text-[calc(13px*var(--ws-fs))] text-muted">
												{t("notif.empty.all.title")}
											</p>
										</div>
									) : (
										groups.map((g, i) => (
											<NotificationRow
												key={g.key}
												group={g}
												unread={!g.read}
												onOpen={openGroup}
												onFollowBack={followBack}
												followed={followingIds.includes(g.senders[0]?._id)}
												delay={Math.min(i * 30, 180)}
											/>
										))
									)}
								</div>
							</OverlayPanel>
						)}
					</AnimatePresence>,
					document.body,
				)}
		</div>
	);
}
