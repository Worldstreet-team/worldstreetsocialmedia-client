"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CaretRight } from "@phosphor-icons/react";
import clsx from "clsx";
import { RailCard, RailCardTitle } from "@/components/layout/RailCard";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { VoteBox } from "@/components/votes/VoteBox";
import { useT } from "@/i18n/client";
import { getVoteCycle, getVoteLeaderboard, type VoteCycleInfo } from "@/lib/votes";
import { rankReorder } from "@/lib/motion-presets";

interface BoardRow {
	post: { id: string; content: string };
	author: { id: string; username: string; name: string; avatar?: string; isVerified?: boolean; verification?: any };
	votes: number;
}

/** How many rows of the board the rail shows (the prototype's four). */
const BOARD_ROWS = 4;

/** "2d 14h", "6h 12m", "14m": the two largest units. */
function leftText(ms: number) {
	const m = Math.floor(ms / 60_000);
	const d = Math.floor(m / 1440);
	const h = Math.floor((m % 1440) / 60);
	if (d > 0) return `${d}d ${h}h`;
	if (h > 0) return `${h}h ${m % 60}m`;
	return `${Math.max(1, m)}m`;
}

const n = (v: number) => v.toLocaleString();

/**
 * The Weekly Vote on the right rail, the prototype's card (owner
 * 2026-12-03, prototype port, Round 2; it replaces Concept B "Leader
 * preview" from 2026-10-16). The title with the ballot box and the time
 * left, one prize line, the board's top four (rank, face, name, the first
 * line of the post, votes), and your free vote's state under a hairline,
 * which is the door to /votes. "Where your post sits" is on /votes, not
 * here: the rail shows little by default.
 *
 * The ballot box no longer drops a ballot every few seconds (that was the
 * 2026-10-15 ruling; the port brief bans endless decorative motion). Rows
 * re-sort with `rankReorder` when the board changes under the card, and a
 * new leader's row flashes once. Reduced motion: framer's MotionConfig
 * flattens the re-sort, and `ws-row-flash` is flattened in CSS.
 */
export function WeeklyVoteCard({ delay }: { delay?: number }) {
	const t = useT();
	const [cycle, setCycle] = useState<VoteCycleInfo | null>(null);
	const [board, setBoard] = useState<BoardRow[] | null>(null);
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		let alive = true;
		void getVoteCycle().then((c) => alive && setCycle(c));
		void getVoteLeaderboard().then((r: any) => alive && setBoard((r?.board ?? []) as BoardRow[]));
		const id = setInterval(() => {
			if (document.visibilityState !== "hidden") setNow(Date.now());
		}, 60_000);
		return () => {
			alive = false;
			clearInterval(id);
		};
	}, []);

	const left = cycle ? new Date(cycle.endsAt).getTime() - now : null;
	const rows = board?.slice(0, BOARD_ROWS) ?? null;
	const leader = board?.[0];

	// A new leader after a vote (the board changing under the card) flashes
	// the top row once. The first board is the baseline.
	const lastLeader = useRef<string | null | undefined>(undefined);
	const [leaderFlash, setLeaderFlash] = useState(0);
	const leaderId = board === null ? undefined : (leader?.post.id ?? null);
	useEffect(() => {
		if (leaderId === undefined) return;
		const prev = lastLeader.current;
		lastLeader.current = leaderId;
		if (prev !== undefined && prev !== leaderId && leaderId) setLeaderFlash((k) => k + 1);
	}, [leaderId]);

	const used = cycle?.freeAvailable === false;

	return (
		<RailCard delay={delay}>
			<Link href="/votes" className="block no-underline!">
				<RailCardTitle
					lead={
						<span className="flex shrink-0 items-center text-gold">
							<VoteBox open={false} size={17} />
						</span>
					}
					trailing={
						<span
							suppressHydrationWarning
							className="font-sans text-[calc(12.5px*var(--ws-fs))] font-medium tabular-nums text-muted"
						>
							{left === null ? "" : left > 0 ? leftText(left) : t("rail.vote.closed")}
						</span>
					}
				>
					{t("rail.vote.title")}
				</RailCardTitle>
			</Link>

			{/* One prize line; the full ladder lives on /votes. */}
			<p className="mt-1 mb-2.5 font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
				{t("rail.vote.prizeLead")} ·{" "}
				<b className="font-semibold text-gold">{t("rail.vote.prizeGold")}</b>
			</p>

			{rows === null ? (
				<div className="flex flex-col gap-0.5" aria-hidden>
					{Array.from({ length: BOARD_ROWS }, (_, i) => (
						<div key={i} className="flex items-center gap-2.5 p-2">
							<span className="w-[18px] shrink-0" />
							<span className="skeleton size-8 shrink-0 rounded-pill" />
							<span className="flex flex-1 flex-col gap-1.5">
								<span className="skeleton h-3 w-24 rounded-sm" />
								<span className="skeleton h-2.5 w-36 rounded-sm" />
							</span>
						</div>
					))}
				</div>
			) : rows.length === 0 ? (
				<p className="px-2 py-2 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
					{t("rail.vote.empty")}
				</p>
			) : (
				<ol className="m-0 flex list-none flex-col gap-0.5 p-0">
					{rows.map((row, i) => {
						const firstLine = row.post.content?.split("\n")[0] ?? "";
						return (
							<motion.li
								key={row.post.id}
								layout="position"
								transition={{ layout: rankReorder }}
								className="relative isolate"
							>
								{i === 0 && leaderFlash > 0 && (
									<span
										key={leaderFlash}
										aria-hidden
										className="ws-row-flash pointer-events-none absolute inset-0 -z-10 rounded-lg"
									/>
								)}
								<Link
									href={`/post/${row.post.id}`}
									className="flex items-center gap-2.5 rounded-lg p-2 no-underline! transition-colors hover:bg-primary/5"
								>
									<span
										className={clsx(
											"w-[18px] shrink-0 text-center font-sans text-[calc(14px*var(--ws-fs))] font-bold tabular-nums",
											i === 0 ? "text-gold" : "text-muted",
										)}
									>
										{i + 1}
									</span>
									<span className="relative size-8 shrink-0 overflow-hidden rounded-pill bg-raised">
										<SafeAvatar src={row.author.avatar} />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">
											{row.author.name}
										</span>
										{firstLine && (
											<span className="block truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
												{firstLine}
											</span>
										)}
									</span>
									<span className="shrink-0 font-sans text-[calc(14px*var(--ws-fs))] font-bold tabular-nums text-primary">
										<RollingNumber value={row.votes} format={n} />
									</span>
								</Link>
							</motion.li>
						);
					})}
				</ol>
			)}

			{/* Your free vote this week: the door to the full board. */}
			<Link
				href="/votes"
				className="group mt-2.5 flex items-center gap-2 border-t border-hairline pt-2.5 font-sans text-[calc(13px*var(--ws-fs))] text-primary/80 no-underline! transition-colors hover:text-primary"
			>
				<span
					aria-hidden
					className={clsx("size-2 shrink-0 rounded-pill transition-colors", used ? "bg-primary/30" : "bg-brand")}
				/>
				<span className="min-w-0 flex-1 truncate">
					{used ? t("rail.vote.freeUsed") : t("rail.vote.freeUnused")}
				</span>
				<CaretRight size={14} aria-hidden className="shrink-0 transition-transform group-hover:translate-x-0.5" />
			</Link>
		</RailCard>
	);
}
