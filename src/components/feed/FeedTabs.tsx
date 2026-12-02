"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useAtom } from "jotai";
import { Plus } from "@phosphor-icons/react";
import { feedTabAtom } from "@/store/ui.atom";
import { getCommunitiesAction } from "@/lib/community.actions";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { snappySpring, staggerItem, staggerParentFast } from "@/lib/motion-presets";

/* Once per app session. The chips arrive after a fetch that every visit to
   the feed repeats; they cascade the first time and are simply there after. */
let chipsIntroPlayed = false;

interface CommunityChip {
	id: string;
	name: string;
	slug: string;
	avatar?: string;
}

/**
 * The feed bar: rounded chips, the CURRENT tab pinned left and never
 * scrolling away. The scroller behind it carries the other two timelines and
 * then the communities you have actually JOINED (name + avatar, not a generic
 * link). Nothing else — destinations and topic browsing both belong
 * elsewhere, and anything extra here buries the communities.
 */
export function FeedTabs() {
	const t = useT();
	const [tab, setTab] = useAtom(feedTabAtom);
	const [myCommunities, setMyCommunities] = useState<CommunityChip[]>([]);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			const res = await getCommunitiesAction();
			if (cancelled || !res.success) return;
			setMyCommunities(
				(res.communities ?? [])
					.filter((c: any) => c.joined)
					.slice(0, 8)
					.map((c: any) => ({
						id: String(c.id),
						name: c.name,
						slug: c.slug,
						avatar: c.avatar || undefined,
					})),
			);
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

	// The Figma feed switcher (WorldStreet DS, 2026-12-02): plain words, the
	// selected timeline on a gold pill with dark ink that slides between
	// them. After the timelines come the communities you have JOINED, as
	// neutral wash pills with their picture, and a round + at the end to go
	// and find more.
	const tabCls =
		"relative flex h-9 shrink-0 items-center gap-2 rounded-pill px-4 font-sans text-[calc(15px*var(--ws-fs))] whitespace-nowrap transition-colors";
	const pill = (
		<motion.span
			layoutId="feed-tab-pill"
			transition={snappySpring}
			aria-hidden
			className="absolute inset-0 rounded-pill bg-brand"
		/>
	);

	return (
		<div className="flex h-full w-full items-center">
			<div
				role="tablist"
				aria-label="Timeline"
				className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pl-3 pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
								on ? "font-semibold text-brand-on" : "cursor-pointer font-medium text-muted hover:text-primary",
							)}
						>
							{on && pill}
							<span className="relative">{x.label}</span>
						</button>
					);
				})}

				<motion.div
					variants={staggerParentFast}
					initial={chipsIntroPlayed ? false : "hidden"}
					animate="show"
					className="contents"
				>
					{myCommunities.map((c) => (
						<motion.div key={c.id} variants={staggerItem} className="flex shrink-0">
							<Link
								href={`/communities/${c.slug}`}
								className={clsx(tabCls, "bg-primary/5 pl-1.5 pr-3.5 font-medium text-muted hover:bg-primary/10 hover:text-primary")}
							>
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
					))}
				</motion.div>
			</div>

			{/* Pin another feed: for now, find a community to join; joined
			    ones appear in the row above. */}
			<div className="flex shrink-0 items-center pl-1 pr-3">
				<Link
					href="/communities?tab=explore"
					aria-label={t("nav.communities")}
					className="flex size-9 items-center justify-center rounded-pill bg-primary/5 text-muted ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary"
				>
					<Plus size={18} />
				</Link>
			</div>
		</div>
	);
}
