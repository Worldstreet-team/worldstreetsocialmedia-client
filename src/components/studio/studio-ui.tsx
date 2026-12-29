"use client";

import { ArrowDownRight, ArrowUpRight } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useId } from "react";
import { pop, swap, thumbSpring } from "@/lib/motion-presets";

/**
 * The Studio's kit — flat professional dark, benchmarked against
 * reference-grade analytics dashboards (owner review 2026-08-26):
 *
 *  - **No borders.** Depth comes from fill contrast alone: the page token,
 *    card one soft step lighter. A hairline on every card is where dashboards go
 *    to look like wireframes.
 *  - **No gradients, no ambient decoration.** The data is the visual.
 *  - Every count that can carry an honest comparison carries a DeltaChip;
 *    a number without context is trivia.
 *  - Theme tokens throughout (2026-10-16): the shell's `ws-chrome` maps the
 *    `glass-ink*` classes onto the text tokens, so light mode works too.
 */

export const fmt = (n: number) => {
	if (n >= 1_000_000)
		return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
	if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
	return String(n);
};

/** The card fill. One string so every surface stays on the same step. */
export const CARD = "rounded-2xl bg-surface";

/** A section label: sentence case, the DS label weight. Replaces the old
 *  10px uppercase tracked eyebrow, which read as signage. */
export const LABEL =
	"font-sans text-[calc(13px*var(--ws-fs))] font-medium glass-ink-dim";

/** A bento cell on the overview's 12-col grid; spans apply at xl only. */
export function Cell({
	span,
	className,
	children,
}: {
	span: 3 | 4 | 5 | 6 | 7 | 8 | 12;
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			className={clsx(
				CARD,
				"min-w-0",
				span === 3 && "xl:col-span-3",
				span === 4 && "xl:col-span-4",
				span === 5 && "xl:col-span-5",
				span === 6 && "xl:col-span-6",
				span === 7 && "xl:col-span-7",
				span === 8 && "xl:col-span-8",
				span === 12 && "xl:col-span-12",
				className,
			)}
		>
			{children}
		</div>
	);
}

/** Card header: eyebrow + optional right-side control. */
export function CellHead({
	label,
	action,
}: {
	label: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="flex items-center justify-between gap-3 px-5 pt-5 pb-1">
			<span className={LABEL}>{label}</span>
			{action}
		</div>
	);
}

/**
 * Change vs the previous window, in the compact chip grammar every analytics
 * product speaks: arrow + percentage, green up / red down, on a soft wash.
 * `delta` is a fraction (0.09 = +9%); null renders nothing — an absent
 * comparison beats an invented one.
 */
export function DeltaChip({
	delta,
	suffix = "%",
	caption,
}: {
	delta: number | null;
	suffix?: string;
	caption?: string;
}) {
	if (delta === null || !Number.isFinite(delta)) return null;
	const up = delta >= 0;
	const magnitude = Math.abs(suffix === "%" ? delta * 100 : delta);
	const value = magnitude >= 100 ? Math.round(magnitude) : magnitude.toFixed(1);
	return (
		<span className="flex items-center gap-1.5">
			{/* Lands once, when the comparison resolves. A window change updates
			    it in place: no key, so no replay. */}
			<motion.span
				initial={pop.initial}
				animate={pop.animate}
				className={clsx(
					"inline-flex items-center gap-0.5 rounded-pill px-2 py-0.5 font-sans text-[calc(12px*var(--ws-fs))] font-medium tabular-nums",
					up ? "bg-success/10 text-success" : "bg-danger/10 text-danger",
				)}
			>
				{up ? (
					<ArrowUpRight size={11} weight="bold" />
				) : (
					<ArrowDownRight size={11} weight="bold" />
				)}
				{value}
				{suffix}
			</motion.span>
			{caption && (
				<span className="font-sans text-[calc(12px*var(--ws-fs))] glass-ink-dim">{caption}</span>
			)}
		</span>
	);
}

/**
 * A headline metric: icon chip + label up top, the number as the hero, the
 * honest comparison under it, and the metric's own pulse on the right.
 */
export function StatCard({
	icon: Icon,
	label,
	value,
	delta = null,
	deltaSuffix,
	deltaCaption,
	chart,
	sub,
}: {
	icon: React.ComponentType<{ size?: number; weight?: any }>;
	label: string;
	value: string;
	delta?: number | null;
	deltaSuffix?: string;
	deltaCaption?: string;
	chart?: React.ReactNode;
	sub?: string;
}) {
	return (
		<div className="flex h-full flex-col px-4 py-4 sm:px-5 sm:py-5">
			<div className="flex items-center gap-2.5">
				<span className="flex h-9 w-9 items-center justify-center rounded-pill bg-primary/5 text-gold">
					<Icon size={18} />
				</span>
				<span className={LABEL}>{label}</span>
			</div>
			<div className="mt-3 flex items-end justify-between gap-3">
				<span className="relative font-display text-[calc(32px*var(--ws-fs))] font-medium leading-none tracking-tight glass-ink tabular-nums">
					{/* The number rolls when the window changes; initial={false}
					    keeps first paint still. */}
					<AnimatePresence mode="popLayout" initial={false}>
						<motion.span key={value} {...swap} className="inline-block">
							{value}
						</motion.span>
					</AnimatePresence>
				</span>
				{chart}
			</div>
			{/* Phones: no reserved line when there is nothing to say under
			    the number (mobile round 2026-12-05). */}
			<div className="mt-2.5 empty:hidden sm:min-h-[18px] sm:empty:block">
				{delta !== null ? (
					<DeltaChip
						delta={delta}
						suffix={deltaSuffix}
						caption={deltaCaption}
					/>
				) : sub ? (
					<span className="font-sans text-[calc(12px*var(--ws-fs))] glass-ink-dim">{sub}</span>
				) : null}
			</div>
		</div>
	);
}

/** label · value line inside a panel. Divider only between rows — the one
 *  place a hairline earns its keep. */
export function MetricRow({
	label,
	value,
	hint,
}: {
	label: string;
	value: string;
	hint?: string;
}) {
	return (
		<div className="flex items-baseline justify-between gap-3 py-2.5 last:border-0">
			<span className="min-w-0">
				<span className="block font-sans text-[calc(14px*var(--ws-fs))] glass-ink-dim">
					{label}
				</span>
				{hint && (
					<span className="mt-0.5 block font-sans text-[calc(12px*var(--ws-fs))] glass-ink-dim opacity-80">
						{hint}
					</span>
				)}
			</span>
			<span className="relative shrink-0 font-sans text-[calc(15px*var(--ws-fs))] font-medium glass-ink tabular-nums">
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span key={value} {...swap} className="inline-block">
						{value}
					</motion.span>
				</AnimatePresence>
			</span>
		</div>
	);
}

/** The 7/28/90-day window switch, segmented-control style. */
export function WindowSwitch({
	value,
	onChange,
}: {
	value: number;
	onChange: (days: number) => void;
}) {
	// Per instance: the overview and a post drilldown can both be on screen.
	const thumbId = useId();
	return (
		<div className="flex h-11 items-center gap-0.5 rounded-pill border border-hairline bg-[var(--cx-surface)] p-[2px] md:h-10 md:p-[3px]">
			{[7, 28, 90].map((d) => (
				<button
					key={d}
					type="button"
					onClick={() => onChange(d)}
					aria-pressed={value === d}
					className={clsx(
						"relative h-full min-w-11 cursor-pointer rounded-pill px-4 font-sans md:min-w-0 md:px-3.5 text-[calc(13.5px*var(--ws-fs))] font-medium tabular-nums transition-colors",
						value === d ? "glass-ink" : "glass-ink-dim hover:glass-ink",
					)}
				>
					{value === d && (
						<motion.span
							layoutId={`${thumbId}-window`}
							transition={thumbSpring}
							className="absolute inset-0 rounded-pill bg-[var(--cx-surface-3)]"
						/>
					)}
					<span className="relative">{d}d</span>
				</button>
			))}
		</div>
	);
}

/** Empty note inside a card — quiet, centred. */
export function CellEmpty({ children }: { children: React.ReactNode }) {
	return (
		<p className="px-5 py-10 text-center font-sans text-[calc(14px*var(--ws-fs))] glass-ink-dim">
			{children}
		</p>
	);
}

/**
 * Subpage intro. The shell's header bar names the section at every width
 * since 2026-12-06 (X's headers, centred title), so the title is no longer
 * drawn here (a second row saying the same word); `title` stays for the
 * screen-reader-free API callers pass. Caption and action remain.
 */
export function PageHead({
	title: _title,
	caption,
	action,
}: {
	title: string;
	caption?: string;
	action?: React.ReactNode;
}) {
	if (!caption && !action) return null;
	return (
		<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
			<div className="min-w-0">
				{caption && (
					<p className="max-w-[68ch] font-sans text-[calc(14px*var(--ws-fs))] glass-ink-dim">
						{caption}
					</p>
				)}
			</div>
			{action}
		</div>
	);
}
