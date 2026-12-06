"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useAtom } from "jotai";
import { Plus } from "@phosphor-icons/react";
import { feedTabAtom } from "@/store/ui.atom";
import { getCommunitiesAction } from "@/lib/community.actions";
import { cacheKeys, readCache, writeCache } from "@/lib/cache";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { snappySpring, staggerItem } from "@/lib/motion-presets";

/* Once per app session. The chips arrive after a fetch that every visit to
   the feed repeats; they rise in the first time and are simply there after. */
let chipsIntroPlayed = false;

interface CommunityChip {
	id: string;
	name: string;
	slug: string;
	avatar?: string;
}

/**
 * The feed bar, at every width: X's tab strip (owner 2026-12-06, "match X
 * exactly", replacing the 2026-12-04 brand pills): For you / Aligned /
 * Newest as plain words with a sliding brand underline, then the
 * communities you have actually JOINED and the + that goes to find more,
 * all in one sideways-scrolling row. Kept from round 3: the chips are seeded from
 * the read cache and always re-fetched, and each chip animates on its own so
 * none is ever stuck invisible.
 */
function joinedChips(res: { success: boolean; communities?: unknown[] } | undefined): CommunityChip[] {
	if (!res?.success) return [];
	return ((res.communities ?? []) as any[])
		.filter((c) => c.joined)
		.slice(0, 8)
		.map((c) => ({
			id: String(c.id),
			name: c.name,
			slug: c.slug,
			avatar: c.avatar || undefined,
		}));
}

export function FeedTabs() {
	const t = useT();
	const [tab, setTab] = useAtom(feedTabAtom);
	// Seeded from the per-account read cache, so the joined communities are
	// there on the first frame after the first visit instead of waiting
	// their turn behind the feed's own server actions (owner 2026-12-03:
	// "sometimes the community shows, sometimes it doesn't").
	const [myCommunities, setMyCommunities] = useState<CommunityChip[]>(() =>
		joinedChips(readCache<{ success: boolean; communities?: unknown[] }>(cacheKeys.communities())?.data),
	);
	// Read once per mount: a chip list that lands after the first visit's
	// intro renders still, never stuck half-way.
	const [chipsEnter] = useState(() => !chipsIntroPlayed);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			// Always ask: a community joined a minute ago must appear. The
			// cache only paints the first frame.
			const res = await getCommunitiesAction();
			if (cancelled || !res.success) return;
			writeCache(cacheKeys.communities(), res);
			setMyCommunities(joinedChips(res));
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (myCommunities.length > 0) chipsIntroPlayed = true;
	}, [myCommunities.length]);

	// The three timelines, in the order they are offered: ranked, then the
	// people you chose, then raw chronological.
	const TABS = [
		{ key: "foryou" as const, label: t("feed.tab.foryou") },
		{ key: "following" as const, label: t("feed.tab.following") },
		{ key: "newest" as const, label: t("feed.tab.newest") },
	];

	// X's strip (owner 2026-12-06: "match X exactly"): plain words, 15px,
	// the selected one 700 primary with a 4px rounded brand underline as wide
	// as its word that slides between them, the rest 500 muted. A tab fills
	// its share of the row when few, and the row scrolls sideways when the
	// joined communities make it longer (X's pinned lists).
	const tabCls =
		"relative flex h-full min-w-fit flex-1 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap px-4 font-sans text-[calc(15px*var(--ws-fs))] transition-colors hover:bg-primary/[0.03]";
	const labelCls = "relative flex h-full items-center";
	const chipLink =
		"flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill bg-primary/5 pl-1.5 pr-3.5 font-sans text-[calc(14px*var(--ws-fs))] md:text-[calc(15px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/10 hover:text-primary";

	// Joined communities, each its own word in the strip (links: they open
	// the community), each with its own initial/animate so it always lands
	// visible: the old parent-variants wrapper (`contents`) could leave chips
	// that arrived after mount stuck at opacity 0 (owner 2026-12-03, round 3:
	// "must always render").
	const chips = myCommunities.map((c, i) => (
		<motion.div
			key={c.id}
			initial={chipsEnter ? staggerItem.hidden : false}
			animate={{
				...staggerItem.show,
				transition: { ...staggerItem.show.transition, delay: chipsEnter ? i * 0.035 : 0 },
			}}
			className="flex shrink-0 items-center px-1"
		>
			{/* Kept as the owner had them (2026-12-06: "they should look as
			    they looked before"): the community's round logo in a pill
			    whose rounding matches it. */}
			<Link href={`/communities/${c.slug}`} className={chipLink}>
				<span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-raised">
					{c.avatar ? (
						<SafeAvatar src={c.avatar} className="object-cover" />
					) : (
						<span className="font-sans text-[calc(10px*var(--ws-fs))] font-bold uppercase text-subtle">
							{c.name.slice(0, 1)}
						</span>
					)}
				</span>
				{c.name}
			</Link>
		</motion.div>
	));
	// Pin another feed: for now, find a community to join; joined ones
	// appear beside the timelines. The round + is the profile row's (owner 2026-12-06).
	const morePlus = (
		<Link
			href="/communities?tab=explore"
			aria-label={t("nav.communities")}
			className="flex size-10 items-center justify-center rounded-pill bg-primary/5 text-muted md:size-9 ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary"
		>
			<Plus size={18} />
		</Link>
	);

	return (
		<div className="flex h-full w-full items-stretch">
			<div
				role="tablist"
				aria-label="Timeline"
				className="flex h-full min-w-0 flex-1 items-stretch overflow-x-auto overscroll-x-contain pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
			>
				{TABS.map((x) => {
					const on = tab === x.key;
					return (
						<button
							key={x.key}
							type="button"
							role="tab"
							aria-selected={on}
							onClick={() => setTab(x.key)}
							className={clsx(
								tabCls,
								on ? "font-bold text-primary" : "font-medium text-muted hover:text-primary",
							)}
						>
							<span className={labelCls}>
								{x.label}
								{on && (
									<motion.span
										layoutId="feed-tab-underline"
										transition={snappySpring}
										aria-hidden
										className="absolute inset-x-0 bottom-0 h-1 rounded-pill bg-brand"
									/>
								)}
							</span>
						</button>
					);
				})}
				{chips}
			</div>
			<div className="flex shrink-0 items-center pl-1 pr-2">{morePlus}</div>
		</div>
	);
}
