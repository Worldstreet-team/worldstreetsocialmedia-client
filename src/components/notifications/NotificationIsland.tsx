"use client";

import { CaretDown, CaretRight, Heart, ChatCircle, UserPlus, Repeat, At, Bell, Check } from "@phosphor-icons/react";
import clsx from "clsx";
import { motion, useReducedMotionConfig } from "framer-motion";
import { useAtom, useAtomValue } from "jotai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { AppNotification } from "@/components/notifications/types";
import { displayName } from "@/components/ui/PersonName";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { PULSE_MS, usePulse, useToast } from "@/components/ui/Toast/ToastContext";
import { useT } from "@/i18n/client";
import { useAppPathname } from "@/i18n/useAppPathname";
import { EASE } from "@/lib/motion-presets";
import { followUserDirect } from "@/lib/upload-direct";
import { notificationsAtom, notificationsLoadedAtom } from "@/store/notifications.atom";
import { followingIdsAtom } from "@/store/ui.atom";

/**
 * The notification island (owner pick 2026-10-12, "Toasts · islands").
 * A notification that lands while you are elsewhere in the app is
 * announced once; more that land before it goes join it as an avatar
 * stack: their faces, who in one line, and the count. "View" opens a short
 * list with "See all".
 *
 * Since 2026-12-03 (owner, prototype port) it is drawn by the Pulse, the
 * one pill at the top of the column, instead of a glass panel with a notch
 * pointing at the bell: one place for every receipt, morphing instead of
 * stacking. This component keeps the queue and hands the Pulse what to say.
 *
 * It reads the shared list NotificationCountSync already keeps fresh from
 * the realtime channel, so it adds no request of its own. Only ids that
 * arrive AFTER the first load count: an old unread backlog never pops up.
 */

/** The Pulse's own clock (owner 2026-12-04: every pill leaves after
 *  3-4s; this was 6.5s). */
const HOLD_MS = PULSE_MS;
/** "Align back" turns into "Aligned", then the pill leaves (prototype). */
const ALIGNED_LEAVE_MS = 1300;
const PULSE_KEY = "notifications";
const MAX_LIST = 4;

const GLYPH: Partial<Record<AppNotification["type"], { icon: typeof Heart; tone: string; ink: string }>> = {
	// Like is the danger token everywhere else (CLAUDE.md), never a raw pink.
	like: { icon: Heart, tone: "bg-danger", ink: "text-danger" },
	reply: { icon: ChatCircle, tone: "bg-brand", ink: "text-brand" },
	mention: { icon: At, tone: "bg-brand", ink: "text-brand" },
	repost: { icon: Repeat, tone: "bg-success", ink: "text-success" },
	quote: { icon: Repeat, tone: "bg-success", ink: "text-success" },
	follow: { icon: UserPlus, tone: "bg-success", ink: "text-success" },
};

function hrefFor(n: AppNotification): string {
	if (n.type === "message") return n.conversation ? `/messages/${n.conversation}` : "/messages";
	if (n.type === "announcement") return n.href || "/notifications";
	if (n.type === "mention" && !n.post?._id && n.conversation) return `/messages/${n.conversation}`;
	if (n.type === "follow") return n.sender?.username ? `/profile/${n.sender.username}` : "/notifications";
	return n.post?._id ? `/post/${n.post._id}` : "/notifications";
}

export function NotificationIsland() {
	const t = useT();
	const router = useRouter();
	const pathname = useAppPathname();
	const reduce = useReducedMotionConfig();
	const { show, clear } = usePulse();
	const list = useAtomValue(notificationsAtom);
	const loaded = useAtomValue(notificationsLoadedAtom);

	const seen = useRef<Set<string> | null>(null);
	const [queue, setQueue] = useState<AppNotification[]>([]);
	const [open, setOpen] = useState(false);
	const { toast } = useToast();
	const [followingIds, setFollowingIds] = useAtom(followingIdsAtom);
	/** The sender just aligned back from the pill (profile id). */
	const [alignedBack, setAlignedBack] = useState<string | null>(null);
	const leaveTimer = useRef<number | null>(null);

	const onNotifications = pathname.startsWith("/notifications");

	// New ids after the first load join the queue, newest first.
	useEffect(() => {
		if (!loaded) return;
		if (seen.current === null) {
			seen.current = new Set(list.map((n) => n._id));
			return;
		}
		const fresh = list.filter((n) => !seen.current?.has(n._id) && !n.read);
		for (const n of list) seen.current.add(n._id);
		if (fresh.length === 0 || onNotifications) return;
		setQueue((q) => [...fresh, ...q].slice(0, 12));
	}, [list, loaded, onNotifications]);

	const dismiss = useCallback(() => {
		setQueue([]);
		setOpen(false);
		setAlignedBack(null);
		if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
		leaveTimer.current = null;
	}, []);

	/*
	 * The notifications page's follow-back, the same calls in the same
	 * order (optimistic id into followingIdsAtom, followUserDirect, roll
	 * back and say so on failure). The pill then reads "Aligned" and leaves
	 * 1.3s later (prototype `align-back`, owner 2026-12-03).
	 */
	const alignBack = useCallback(
		async (profileId: string) => {
			if (!profileId) return;
			setAlignedBack(profileId);
			setFollowingIds((prev) => (prev.includes(profileId) ? prev : [...prev, profileId]));
			if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
			leaveTimer.current = window.setTimeout(() => {
				leaveTimer.current = null;
				dismiss();
			}, ALIGNED_LEAVE_MS);
			const res = await followUserDirect(profileId);
			if (!res.success) {
				setFollowingIds((prev) => prev.filter((x) => x !== profileId));
				toast(res.message || t("rail.followFailed"), { type: "error" });
			}
		},
		[setFollowingIds, dismiss, toast, t],
	);

	useEffect(
		() => () => {
			if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
		},
		[],
	);

	useEffect(() => {
		if (onNotifications) dismiss();
	}, [onNotifications, dismiss]);

	/*
	 * Drawn by the Pulse (owner 2026-12-03, prototype port): the island no
	 * longer hangs off the bell as its own glass panel; it is the one pill
	 * at the top of the column, like every other receipt. Same queue, same
	 * hold (HOLD_MS of being shown, a hover or focus holds it, a new arrival
	 * restarts it), same "tap opens the short list": the pill grows into the
	 * list card in place, and Escape or a click outside folds it back.
	 */
	useEffect(() => {
		if (queue.length === 0) {
			clear(PULSE_KEY);
			return;
		}

		const go = (href: string) => {
			dismiss();
			router.push(href);
		};

		const names = Array.from(new Set(queue.map((n) => displayName(n.sender).split(" ")[0]))).filter(Boolean);
		// "Kemi", "Kemi and Tunde", "Kemi, Tunde and Ada", "Kemi, Tunde and 3 others".
		const summary =
			names.length <= 2
				? names.join(` ${t("notif.and")} `)
				: names.length === 3
					? `${names[0]}, ${names[1]} ${t("notif.and")} ${names[2]}`
					: `${names[0]}, ${names[1]} ${t("notif.others.many").replace("{n}", String(names.length - 2))}`;

		// Up to three distinct faces, newest first, for the avatar stack.
		const faces = queue
			.map((n) => n.sender)
			.filter((p, i, all) => p && all.findIndex((q) => q?._id === p._id) === i)
			.slice(0, 3);

		const first = queue[0];
		const single = queue.length === 1;
		const verb = first.type === "announcement" && first.title ? first.title : t(`notif.verb.${first.type}`);
		const newCount = t("notif.newCount").replace("{n}", String(queue.length));

		const card = open ? (
			<div className="flex w-[min(348px,calc(100vw-32px))] flex-col gap-1.5 p-2">
				<div className="flex items-center gap-2 px-2 pb-1 pt-1">
					<span className="font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">{newCount}</span>
					<span className="min-w-0 flex-1 truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">{summary}</span>
					<button
						type="button"
						onClick={() => setOpen(false)}
						aria-label={t("common.close")}
						className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
					>
						<CaretDown size={12} weight="bold" className="rotate-180" />
					</button>
				</div>
				{queue.slice(0, MAX_LIST).map((n, i) => (
					<motion.div
						key={n._id}
						initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
						animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE, delay: i * 0.03 } }}
					>
						<IslandCard n={n} onOpen={() => go(hrefFor(n))} />
					</motion.div>
				))}
				<button
					type="button"
					onClick={() => go("/notifications")}
					className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-pill bg-primary/5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-gold transition-colors hover:bg-primary/10"
				>
					{t("notif.seeAll")}
					<CaretRight size={12} weight="bold" />
				</button>
			</div>
		) : undefined;

		const g = GLYPH[first.type] ?? { icon: Bell, tone: "bg-brand" };
		const Glyph = g.icon;
		const lead = single ? (
			<span className="relative h-9 w-9 shrink-0">
				<span className="relative block h-9 w-9 overflow-hidden rounded-pill bg-raised">
					<SafeAvatar src={first.sender?.avatar} className="object-cover" sizes="36px" />
				</span>
				<span className={clsx("absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-pill border-2 border-surface text-white", g.tone)}>
					<Glyph size={8} weight="fill" />
				</span>
			</span>
		) : (
			// Several: their faces stacked (owner 2026-10-12: "avatar stack,
			// not card stack"), who in one line, and the count.
			<span className="flex shrink-0 -space-x-2.5">
				{faces.map((p) => (
					<span key={p._id} className="relative block h-9 w-9 overflow-hidden rounded-pill bg-raised ring-2 ring-surface">
						<SafeAvatar src={p.avatar} className="object-cover" sizes="36px" />
					</span>
				))}
			</span>
		);

		const sentence = single ? (
			<span className="line-clamp-2">
				<span className="font-semibold">{displayName(first.sender)}</span>{" "}
				<span className="text-muted">{verb}</span>
			</span>
		) : (
			<span className="line-clamp-2">
				<span className="font-semibold">{summary}</span>{" "}
				<span className="text-muted tabular-nums">· {newCount}</span>
			</span>
		);

		/*
		 * Prototype pills (owner 2026-12-03, prototype port, Round 2): one
		 * notification is the face and one sentence, and a tap on it goes
		 * there. A new alignment carries the gold "Align back" (unless you
		 * already align with them), and a tap elsewhere on that pill opens
		 * Notifications. Several keep "View", which grows the short list.
		 */
		const senderId = first.sender?._id ? String(first.sender._id) : "";
		const followPill = single && first.type === "follow" && Boolean(senderId);
		const already =
			Boolean(first.sender?.isFollowing) || (senderId !== "" && followingIds.includes(senderId));
		const justAligned = followPill && alignedBack === senderId;

		const actions = single
			? followPill && (justAligned || !already)
				? [
						justAligned
							? {
									label: t("profile.followingState"),
									icon: <Check size={12} weight="bold" />,
									disabled: true,
									keepOpen: true,
									onClick: () => {},
								}
							: {
									label: t("notif.followBack"),
									primary: true,
									keepOpen: true,
									onClick: () => void alignBack(senderId),
								},
					]
				: []
			: [{ label: t("pulse.view"), onClick: () => setOpen(true) }];

		show(
			{
				key: PULSE_KEY,
				text: single ? `${displayName(first.sender)} ${verb}` : `${newCount}: ${summary}`,
				content: sentence,
				lead,
				actions,
				onPress: single
					? () => go(followPill ? "/notifications" : hrefFor(first))
					: () => setOpen(true),
				dismissible: true,
				// No X on any pill (owner 2026-12-04). The open list is a card,
				// which waits; "Aligned" leaves on ALIGNED_LEAVE_MS.
				duration: HOLD_MS,
				onDismiss: dismiss,
				card,
				onCollapse: () => setOpen(false),
			},
			"state",
		);
	}, [queue, open, t, router, reduce, show, clear, dismiss, followingIds, alignedBack, alignBack]);

	useEffect(() => () => clear(PULSE_KEY), [clear]);

	return null;
}

function IslandCard({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
	const t = useT();
	const g = GLYPH[n.type] ?? { icon: Bell, tone: "bg-brand", ink: "text-brand" };
	const Glyph = g.icon;
	return (
		<button
			type="button"
			onClick={onOpen}
			className="flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-primary/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-primary/[0.1]"
		>
			<span className="relative h-10 w-10 shrink-0">
				<span className="relative block h-10 w-10 overflow-hidden rounded-pill bg-raised">
					<SafeAvatar src={n.sender?.avatar} className="object-cover" sizes="40px" />
				</span>
				<span className={clsx("absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-pill border-2 border-surface text-white", g.tone)}>
					<Glyph size={9} weight="fill" />
				</span>
			</span>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-sans text-[calc(13.5px*var(--ws-fs))] text-primary">
					<span className="font-semibold">{displayName(n.sender)}</span>{" "}
					{n.type === "announcement" && n.title ? n.title : t(`notif.verb.${n.type}`)}
				</span>
				{(n.post?.content || n.body) && (
					<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
						{n.post?.content || n.body}
					</span>
				)}
			</span>
			<span className="shrink-0 font-sans text-[calc(13px*var(--ws-fs))] text-subtle">{t("time.justnow")}</span>
		</button>
	);
}
