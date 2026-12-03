"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getVoteCycle } from "@/lib/votes";
import { swap } from "@/lib/motion-presets";

/**
 * The /votes size (lg) was made smaller and quieter in the prototype port
 * (owner 2026-12-03): 22px digits on the rest wash instead of 32px on the
 * raised fill, so the clock heads the page without outweighing the board.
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
						? "skeleton inline-block h-[66px] w-60 rounded-lg"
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

	return (
		<div
			className={lg ? "inline-flex flex-col gap-2" : "inline-flex flex-col gap-2"}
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
}
