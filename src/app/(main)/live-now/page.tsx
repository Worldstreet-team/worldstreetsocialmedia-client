"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { PhoneBackButton } from "@/components/layout/MobileHeader";
import { formatCompact } from "@/lib/utils";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { Radio } from "@/components/ui/icons";
import { listLiveStreamsAction } from "@/lib/live.actions";
import { staggerItem, staggerParentFast, swap } from "@/lib/motion-presets";

import { useT } from "@/i18n/client";
import { EmptyState } from "@/components/ui/EmptyState";
import { SafeAvatar } from "@/components/ui/SafeAvatar";

interface Row {
	id: string;
	title: string;
	category: string;
	viewers: number;
	username: string;
	avatar: string;
}

/** The live directory: everything broadcasting right now, watchable in-app. */
export default function LiveNowPage() {
	const t = useT();
	const [rows, setRows] = useState<Row[]>([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		let cancelled = false;
		const load = async () => {
			const res = await listLiveStreamsAction();
			if (cancelled) return;
			setRows(res.streams);
			setLoading(false);
		};
		void load();
		const poll = setInterval(() => {
			if (document.visibilityState !== "hidden") load();
		}, 20_000);
		return () => {
			cancelled = true;
			clearInterval(poll);
		};
	}, []);

	return (
		// pb-nav: clear the fixed bottom tab bar, like every (main) sibling.
		<div className="pb-nav md:pb-10">
			{/* THE page title row (mobile audit 2026-12-05): the bespoke 22px
			    header was the one page off the phone scale (17px). */}
			{/* X's sub-page header (owner 2026-12-06): ← and the title
			    centred, in the phone bar and in the desktop bar. */}
			<PageHeader
				title={t("liveNow.title")}
				leading={<PhoneBackButton fallback="/" />}
				phoneBack="/"
			/>

			{loading ? (
				<div className="p-3 space-y-2">
					{[1, 2, 3].map((i) => (
						<div key={i} className="h-[76px] skeleton rounded-2xl" />
					))}
				</div>
			) : rows.length === 0 ? (
				<EmptyState
					icon={Radio}
					title={t("liveNow.emptyTitle")}
					caption={t("liveNow.emptyCaption")}
				/>
			) : (
				// The cascade is the first load only: the 20s poll keeps the same
				// keys, so a refresh moves nothing. A broadcast that starts later
				// rises in on its own, one that ends fades out.
				<motion.div
					variants={staggerParentFast}
					initial="hidden"
					animate="show"
					className="p-3 flex flex-col gap-2"
				>
					<AnimatePresence>
						{rows.map((row, i) => (
							<motion.div
								key={row.id}
								// The first screenful only, so row 20 is not late.
								variants={i < 8 ? staggerItem : undefined}
								exit="exit"
							>
								<Link
									href={`/live?tab=live&s=${row.id}`}
									className="flex items-center gap-3.5 rounded-2xl bg-surface px-4 py-3.5 hover:bg-raised transition-colors"
								>
									<span className="relative w-12 h-12 rounded-pill p-[2px] bg-danger shrink-0">
										<span className="relative block w-full h-full rounded-pill overflow-hidden border-2 border-page bg-raised">
											<SafeAvatar src={row.avatar} className="object-cover" />
										</span>
									</span>
									<span className="min-w-0 flex-1">
										{/* Two lines on a phone (mobile audit 2026-12-05): the title is
										    the reason to tap, and one line left "London open: GBPU…". */}
										<span className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary line-clamp-2 break-words md:block md:truncate">
											{row.title}
										</span>
										<span className="block font-sans text-[calc(13px*var(--ws-fs))] text-muted truncate">
											@{row.username}
											{row.category ? ` · ${row.category}` : ""}
										</span>
									</span>
									<span className="flex h-7 items-center gap-1.5 rounded-pill bg-primary/5 px-2.5 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary tabular-nums shrink-0">
										<Eye size={14} />
										{/* Other people arriving: the number rolls, keyed by
										    the shown text so 1,204 to 1,205 stays still. */}
										<span className="relative inline-flex overflow-hidden">
											<AnimatePresence mode="popLayout" initial={false}>
												<motion.span
													key={formatCompact(row.viewers)}
													{...swap}
													className="inline-block"
												>
													{formatCompact(row.viewers)}
												</motion.span>
											</AnimatePresence>
										</span>
									</span>
									{/* md and up: on a phone the red ring and the page title already
									    say live, and the word cost the title its room. */}
									<span className="shrink-0 hidden md:flex items-center gap-1 rounded-sm bg-danger px-1.5 py-0.5 text-[calc(11px*var(--ws-fs))] font-semibold text-white font-sans">
										{t("live.badge")}
									</span>
								</Link>
							</motion.div>
						))}
					</AnimatePresence>
				</motion.div>
			)}
		</div>
	);
}
