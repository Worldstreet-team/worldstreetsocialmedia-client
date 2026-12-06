"use client";

import { MobileHeader } from "@/components/layout/MobileHeader";
import { useBackWithFallback } from "@/lib/nav";
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Crown, Lightning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { VoteCountdown } from "@/components/votes/VoteCountdown";
import { formatCompact } from "@/lib/utils";
import { getVoteLeaderboard } from "@/lib/votes";
import {
	rankReorder,
	reveal,
	staggerItem,
	staggerParentFast,
	staggerPop,
} from "@/lib/motion-presets";

interface BoardRow {
	post: {
		id: string;
		content: string;
		image: string | null;
		video: string | null;
		hasAudio: boolean;
		locked: boolean;
	};
	author: {
		id: string;
		username: string;
		name: string;
		avatar?: string;
		isVerified?: boolean;
		verification?: any;
	};
	votes: number;
}

const PRIZE: Record<string, string> = {
	bronze: "$50",
	silver: "$100",
	gold: "$200",
};

/**
 * The stage. Rank 1 is the hero — face, name, count, the post itself —
 * everyone else races beneath, and the gold clock over it all says exactly
 * how long they have to change the order. History rows at the bottom prove
 * the money is real, week after week.
 */
export function VotesScreen() {
	const router = useRouter();
	const goBack = useBackWithFallback();
	const [board, setBoard] = useState<BoardRow[] | null>(null);
	const [history, setHistory] = useState<any[]>([]);

	// Rows whose rank moved since the last board this screen held, each with a
	// token that re-keys its flash (prototype port, owner 2026-12-03). The
	// first board sets the baseline and flashes nothing.
	const lastRanks = useRef<Map<string, number> | null>(null);
	const [flash, setFlash] = useState<Record<string, number>>({});
	useEffect(() => {
		if (!board) return;
		const next = new Map(board.map((r, i) => [r.post.id, i]));
		const prev = lastRanks.current;
		lastRanks.current = next;
		if (!prev) return;
		const moved = board.filter((r, i) => prev.has(r.post.id) && prev.get(r.post.id) !== i);
		if (!moved.length) return;
		setFlash((f) => {
			const out = { ...f };
			for (const r of moved) out[r.post.id] = (out[r.post.id] ?? 0) + 1;
			return out;
		});
	}, [board]);

	useEffect(() => {
		// The 60s module cache resolves synchronously-fast on a revisit, so
		// the skeletons only ever show on a genuinely cold stage.
		void getVoteLeaderboard().then((res: any) => {
			setBoard(res?.board ?? []);
			setHistory(res?.history ?? []);
		});
	}, []);

	const leader = board?.[0];
	const rest = board?.slice(1) ?? [];

	return (
		<div className="mx-auto min-h-dvh w-full max-w-[680px] pb-nav md:pb-10">
			{/* Round-3 sizes from md up; phones keep the Figma page (mobile
			    first, owner 2026-12-04). */}
			{/* Phones (owner 2026-12-05, X's header): the title is in the
			    global bar; this header (back, title, prize line) is md+. */}
			<MobileHeader title="The Weekly Vote" back="/" />
			{/* md and up, X's desktop bar (owner 2026-12-06): 53px, a bare ←,
			    the title centred at 17px 700 with the prize line under it. */}
			<header className="sticky top-0 z-sticky hidden h-[53px] items-center border-b border-hairline bg-page px-4 md:flex">
				<button
					type="button"
					onClick={() => goBack("/")}
					aria-label="Back"
					className="-ml-1.5 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/10"
				>
					<ArrowLeft size={20} weight="bold" />
				</button>
				<div className="pointer-events-none absolute left-1/2 top-1/2 flex max-w-[calc(100%-120px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center">
					<h1 className="truncate font-display text-[calc(17px*var(--ws-fs))] font-bold leading-tight text-primary">
						The Weekly Vote
					</h1>
					<p className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted">
						Most-voted post wins · paid every Friday night
					</p>
				</div>
			</header>

			{/* The countdown and one short prize line, then the board (owner
			    2026-12-03, prototype port): the deadline is a quiet line over
			    the clock and the prize a plain muted line under it, where it
			    used to be a shining gold pill. */}
			<div className="animate-rise flex flex-col items-center gap-3 px-4 pb-8 pt-4 text-center md:gap-0 md:px-0 md:pb-4">
				<p className="font-sans text-[calc(13px*var(--ws-fs))] text-muted md:px-4 md:text-[calc(12.5px*var(--ws-fs))]">
					Ends Friday 11:59 PM
				</p>
				<VoteCountdown size="lg" />
				<p className="font-sans text-[calc(13px*var(--ws-fs))] text-muted md:mx-4 md:mt-1 md:text-[calc(15px*var(--ws-fs))] md:text-primary/80">
					Winner paid by tick:{" "}
					<span className="tabular-nums">
						Bronze $50 · Silver $100 ·{" "}
						<span className="font-medium text-gold md:font-bold">Gold $200</span>
					</span>
				</p>
			</div>

			{board === null ? (
				<div className="flex flex-col gap-2 px-3 md:px-4 md:py-3">
					<div className="skeleton h-[124px] w-full rounded-2xl" />
					{[0, 1].map((i) => (
						<div key={i} className="flex h-16 items-center gap-3 px-3 md:h-12 md:gap-2.5 md:p-2">
							<span className="skeleton h-4 w-5 rounded-pill" />
							<span className="skeleton h-10 w-10 shrink-0 rounded-pill md:h-8 md:w-8" />
							<span className="skeleton h-4 w-2/5 rounded-pill" />
							<span className="ml-auto skeleton h-4 w-10 rounded-pill" />
						</div>
					))}
				</div>
			) : board.length === 0 ? (
				<motion.p
					{...reveal()}
					className="px-6 py-14 text-center font-sans text-[calc(14px*var(--ws-fs))] text-muted"
				>
					No votes yet this week. The first free vote starts the race.
				</motion.p>
			) : (
				// The board loads once per visit, so this is a first-open cascade
				// by construction. It was animate-rise, which the intro kill
				// switch turns off for the rest of the session.
				<motion.div
					variants={staggerParentFast}
					initial="hidden"
					animate="show"
					className="flex flex-col gap-1 px-3 md:gap-0.5 md:px-4 md:py-3"
				>
					{leader && (
						<motion.div
							variants={staggerItem}
							layout="position"
							transition={{ layout: rankReorder }}
							className="mb-2"
						>
						<Link
							href={`/post/${leader.post.id}`}
							className="relative isolate block overflow-hidden rounded-2xl bg-surface p-4 transition-colors hover:bg-raised"
						>
							{flash[leader.post.id] ? (
								<span
									key={`${leader.post.id}-${flash[leader.post.id]}`}
									aria-hidden
									className="ws-row-flash pointer-events-none absolute inset-0 -z-10"
								/>
							) : null}
							<div className="flex items-center gap-2 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-gold">
								{/* The crown lands with the card it sits on. */}
								<motion.span variants={staggerPop} className="flex">
									<Crown size={18} weight="fill" />
								</motion.span>
								Leading this week
							</div>
							<div className="mt-3 flex items-center gap-3">
								<span className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-pill bg-raised">
									<SafeAvatar src={leader.author.avatar} />
								</span>
								<div className="min-w-0 flex-1">
									<span className="flex items-center gap-1.5">
										<span className="truncate font-display text-[calc(15px*var(--ws-fs))] font-semibold text-primary md:text-[calc(17px*var(--ws-fs))]">
											{leader.author.name}
										</span>
										<UserBadges
											isVerified={leader.author.isVerified}
											verification={leader.author.verification}
							badges={(leader.author as any)?.badges}
											size={15}
										/>
									</span>
									<span className="font-sans text-[calc(13px*var(--ws-fs))] text-muted">
										@{leader.author.username}
									</span>
								</div>
								<div className="flex flex-col items-end">
									<span className="flex items-center gap-1 font-display text-[calc(24px*var(--ws-fs))] font-medium leading-none tabular-nums text-gold">
										<Lightning size={17} weight="fill" />
										{formatCompact(leader.votes)}
									</span>
									<span className="mt-1 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
										votes
									</span>
								</div>
							</div>
							{(leader.post.content || leader.post.image) && (
								<div className="mt-3 flex items-center gap-3">
									{leader.post.image && (
										<span className="block h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-raised">
											{/* eslint-disable-next-line @next/next/no-img-element */}
											<img
												src={leader.post.image}
												alt=""
												className="h-full w-full object-cover"
											/>
										</span>
									)}
									<p className="line-clamp-1 font-sans text-[calc(14px*var(--ws-fs))] text-primary/85">
										{leader.post.content ||
											(leader.post.video
												? "Video post"
												: leader.post.hasAudio
													? "Voice post"
													: "")}
									</p>
								</div>
							)}
						</Link>
						</motion.div>
					)}

					{/* When the board changes under the reader (ranks moved after a
					    vote) the rows re-sort by FLIP (framer `layout`, 560ms on
					    the settle curve) and a moved row flashes once (prototype
					    port, owner 2026-12-03). Not a virtualised list, so
					    `layout` is safe here. Reduced motion: MotionConfig cuts. */}
					{rest.map((row, i) => (
						<motion.div
							key={row.post.id}
							variants={staggerItem}
							layout="position"
							transition={{ layout: rankReorder }}
							className="relative isolate"
						>
						{flash[row.post.id] ? (
							<span
								key={`${row.post.id}-${flash[row.post.id]}`}
								aria-hidden
								className="ws-row-flash pointer-events-none absolute inset-0 -z-10 rounded-xl md:rounded-[12px]"
							/>
						) : null}
						<Link
							href={`/post/${row.post.id}`}
							// One line per row on the bare page (owner 2026-12-03,
							// prototype port): rank, face, name, the post's first
							// words, votes. The handle shows from sm up; the leader
							// alone keeps a card.
							className="flex min-h-16 items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-primary/5 md:min-h-0 md:gap-2.5 md:rounded-[12px] md:p-2"
						>
							<span className="w-7 shrink-0 text-center font-sans text-[calc(15px*var(--ws-fs))] font-medium tabular-nums text-muted md:w-[18px] md:font-bold">
								{i + 2}
							</span>
							<span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-pill bg-raised md:h-8 md:w-8">
								<SafeAvatar src={row.author.avatar} />
							</span>
							{/* Phones stack the post under the name (mobile round
							    2026-12-05): inline beside a name at 375px the
							    excerpt kept three or four letters ("Behind t...").
							    md+ keeps the one-line row. */}
							<div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-1.5">
								<span className="flex min-w-0 items-center gap-1.5 md:contents">
									<span className="min-w-0 max-w-full truncate md:max-w-[55%] md:shrink-0 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary md:text-[calc(14px*var(--ws-fs))] md:font-semibold">
										{row.author.name}
									</span>
									<UserBadges
										isVerified={row.author.isVerified}
										verification={row.author.verification}
							badges={(row.author as any)?.badges}
										size={13}
									/>
									<span className="hidden min-w-0 shrink-[2] truncate font-sans text-[calc(13px*var(--ws-fs))] text-subtle sm:inline md:text-[calc(12.5px*var(--ws-fs))]">
										@{row.author.username}
									</span>
								</span>
									{(row.post.content ||
										row.post.video ||
										row.post.hasAudio) && (
										<>
											<span aria-hidden className="hidden text-subtle md:inline">
												·
											</span>
											<span className="min-w-0 truncate font-sans text-[calc(13.5px*var(--ws-fs))] text-muted md:flex-1 md:text-[calc(12.5px*var(--ws-fs))]">
												{row.post.content ||
													(row.post.video ? "Video post" : "Voice post")}
											</span>
										</>
									)}
							</div>
							<span className="flex h-8 shrink-0 items-center gap-1 px-1 font-sans text-[calc(14px*var(--ws-fs))] font-medium tabular-nums text-gold md:font-bold">
								<Lightning size={15} weight="fill" />
								{formatCompact(row.votes)}
							</span>
						</Link>
						</motion.div>
					))}
				</motion.div>
			)}

			{history.length > 0 && (
				<div className="mt-10 px-4">
					<h2 className="px-1 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary/85 md:mb-1.5 md:mt-2.5 md:px-0 md:text-[calc(12px*var(--ws-fs))] md:font-bold md:text-muted">
						Past winners
					</h2>
					<div className="mt-2.5 flex flex-col rounded-2xl bg-surface px-4 md:mt-0 md:rounded-[22px] md:border md:border-hairline md:bg-sunken">
						{history.map((h: any) => (
							<div
								key={h.cycle}
								className="flex items-center gap-3 border-b border-hairline py-3 last:border-b-0"
							>
								<span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-pill bg-raised">
									<SafeAvatar src={h.winnerAuthor?.avatar} />
								</span>
								<div className="min-w-0 flex-1">
									<span className="flex items-center gap-1.5 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary">
										{h.winnerAuthor
											? [
													h.winnerAuthor.firstName,
													h.winnerAuthor.lastName,
												]
													.filter(Boolean)
													.join(" ") || h.winnerAuthor.username
											: "No verified winner"}
										{h.winnerAuthor && (
											<UserBadges
												isVerified={h.winnerAuthor.isVerified}
												verification={h.winnerAuthor.verification}
							badges={(h.winnerAuthor as any)?.badges}
												size={13}
											/>
										)}
									</span>
									<span className="font-sans text-[calc(13px*var(--ws-fs))] text-subtle">
										Week of {h.cycle}
										{h.passedDown ? " · highest verified" : ""}
									</span>
								</div>
								<div className="flex flex-col items-end">
									{h.prizeMinor ? (
										<span className="font-sans text-[calc(15px*var(--ws-fs))] font-medium tabular-nums text-credit">
											${(h.prizeMinor / 100).toFixed(0)}
										</span>
									) : null}
									{h.winnerVotes ? (
										<span
											className={clsx(
												"font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-subtle",
											)}
										>
											{formatCompact(h.winnerVotes)} votes
										</span>
									) : null}
								</div>
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
