"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getVoteCycle } from "@/lib/votes";
import { swap } from "@/lib/motion-presets";

/**
 * The /votes size (lg) follows the prototype's liquid-clock tiles at their
 * exact size (owner 2026-12-03, round 3: "exact" sizes), without the liquid
 * animation. An earlier round had shrunk it to 22px digits; round 3 wins.
 *
 * The clock, redesigned (owner note: the flat gold line read bland).
 * Each unit sits in its own quiet raised tile — gold tabular digits, tiny
 * uppercase labels — over a hairline track that fills as the week burns
 * down. No card behind it: the tiles ARE the surface, so it floats on the
 * page instead of sitting in a bright box.
 */
export function VoteCountdown({
	size = "md",
}: {
	/** md = right rail / sidebar; lg = the /votes stage. */
	size?: "md" | "lg";
}) {
	const [endsAt, setEndsAt] = useState<number | null>(null);
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		let alive = true;
		void getVoteCycle().then((c) => {
			if (alive && c) setEndsAt(new Date(c.endsAt).getTime());
		});
		// Render-only tick, but it mounts app-wide via the rail — a hidden
		// tab has no business re-rendering every second (audit 2026-09-01).
		const t = setInterval(() => {
			if (document.visibilityState !== "hidden") setNow(Date.now());
		}, 1000);
		return () => {
			alive = false;
			clearInterval(t);
		};
	}, []);

	const lg = size === "lg";

	if (!endsAt) {
		return (
			<span
				className={
					lg
						? "skeleton inline-block h-[66px] w-60 rounded-lg md:mx-auto md:mt-6 md:mb-3 md:block md:h-[156px] md:w-full md:max-w-[568px] md:rounded-[26px]"
						: "skeleton inline-block h-9 w-44 rounded-md"
				}
			/>
		);
	}

	const left = Math.max(0, endsAt - now);
	if (left === 0) {
		return (
			<span
				className={
					lg
						? "font-display text-xl font-semibold text-gold"
						: "font-display text-sm font-semibold text-gold"
				}
			>
				Voting closed — winner incoming
			</span>
		);
	}
	const d = Math.floor(left / 86_400_000);
	const h = Math.floor((left % 86_400_000) / 3_600_000);
	const m = Math.floor((left % 3_600_000) / 60_000);
	const s = Math.floor((left % 60_000) / 1000);
	const pad = (n: number) => String(n).padStart(2, "0");

	const cells: [string, string][] = [
		[pad(d), "days"],
		[pad(h), "hrs"],
		[pad(m), "min"],
		[pad(s), "sec"],
	];

	// The /votes stage (owner 2026-12-03, round 3): the prototype's `.lcd`
	// clock, four 156px tiles in a 4-up grid, radius 26, 48px bold digits
	// and an 11px label pinned 14px off the floor. The liquid fill and its
	// waves were left out (endless decorative motion is off the table);
	// sizes and spacing are the prototype's. The rail (md) is unchanged.
	// md and up only: a phone keeps the Figma clock below (mobile first,
	// owner 2026-12-04), so lg renders both and CSS picks one.
	const stage = lg ? (
			<div
				className="mx-auto hidden w-full max-w-[600px] grid-cols-4 gap-3 px-4 pb-3 pt-6 md:grid"
				role="timer"
				aria-label="Time left in this week's vote"
			>
				{cells.map(([v, l]) => (
					<span
						key={l}
						className="relative grid h-[156px] place-items-center overflow-hidden rounded-[26px] border border-hairline bg-sunken"
					>
						<span className="-mt-4 flex font-display text-[calc(48px*var(--ws-fs))] font-bold leading-none tracking-[-0.02em] tabular-nums text-primary">
							{l === "sec" ? (
								v
							) : (
								<AnimatePresence mode="popLayout" initial={false}>
									<motion.span key={v} {...swap} className="inline-block">
										{v}
									</motion.span>
								</AnimatePresence>
							)}
						</span>
						<span className="absolute bottom-3.5 font-sans text-[calc(11px*var(--ws-fs))] font-bold text-muted">
							{l}
						</span>
					</span>
				))}
			</div>
	) : null;

	const classic = (
		<div
			className={lg ? "inline-flex flex-col gap-2 md:hidden" : "inline-flex flex-col gap-2"}
			role="timer"
			aria-label="Time left in this week's vote"
		>
			<div className={lg ? "flex items-center gap-1.5" : "flex items-center gap-1.5"}>
				{cells.map(([v, l], i) => (
					<span key={l} className="flex items-center gap-1.5">
						{i > 0 && (
							<span
								className={
									lg
										? "-mt-5 font-display text-base font-medium text-subtle"
										: "-mt-4 font-display text-[calc(13px*var(--ws-fs))] font-medium text-subtle"
								}
							>
								:
							</span>
						)}
						<span className="flex flex-col items-center gap-1">
							<span
								className={
									lg
										? "relative flex min-w-[48px] items-center justify-center overflow-hidden rounded-lg bg-primary/5 px-2 py-2 font-display text-[calc(22px*var(--ws-fs))] font-medium leading-none tabular-nums text-gold"
										: "relative flex min-w-[36px] items-center justify-center overflow-hidden rounded-md bg-raised px-1.5 py-1.5 font-display text-[calc(16px*var(--ws-fs))] font-medium leading-none tabular-nums text-gold"
								}
							>
								{/* Days, hours and minutes roll: each changes once a
								    minute at most. Seconds cut. This clock sits in the
								    rail app-wide, and a roll every second is a loop. */}
								{l === "sec" ? (
									v
								) : (
									<AnimatePresence mode="popLayout" initial={false}>
										<motion.span key={v} {...swap} className="inline-block">
											{v}
										</motion.span>
									</AnimatePresence>
								)}
							</span>
							<span
								className={
									lg
										? "font-sans text-[calc(11.5px*var(--ws-fs))] font-medium text-muted"
										: "font-sans text-[calc(10.5px*var(--ws-fs))] font-medium text-muted"
								}
							>
								{l}
							</span>
						</span>
					</span>
				))}
			</div>
		</div>
	);

	return lg ? (
		<>
			{classic}
			{stage}
		</>
	) : (
		classic
	);
}
