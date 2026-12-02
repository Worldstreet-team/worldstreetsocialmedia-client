"use client";

import { useMemo, useState } from "react";
import { MagnifyingGlass, Check } from "@phosphor-icons/react";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
	CATEGORIES,
	VERTICALS,
	MAX_INTERESTS,
	type ContentCategory,
} from "@/data/categories";
import { pop, press, staggerItem, staggerParent } from "@/lib/motion-presets";

/**
 * The interest picker. 100 categories is far too many for a flat grid, so
 * they stay grouped by vertical and a search box cuts across the groups —
 * someone who knows they want "Afrobeats" types it, someone browsing scrolls.
 *
 * Selection is by category ID, never label: the ids are permanent algorithm
 * keys the ranking service stores interest vectors against.
 *
 * `sensitive` categories (politics, betting, mental health…) are shown but
 * never pre-selected — they are opt-in by design.
 */
export function InterestPicker({
	selected,
	onToggle,
}: {
	selected: string[];
	onToggle: (id: string) => void;
}) {
	const [query, setQuery] = useState("");
	// Latched by the first keystroke. The groups deal in once, when the step
	// arrives; after that, searching adds and removes them with a cut.
	const [typed, setTyped] = useState(false);
	const atCap = selected.length >= MAX_INTERESTS;

	const groups = useMemo(() => {
		const q = query.trim().toLowerCase();
		const match = (c: ContentCategory) =>
			!q ||
			c.label.toLowerCase().includes(q) ||
			c.keywords.some((k) => k.includes(q));

		return VERTICALS.map((v) => ({
			vertical: v,
			items: CATEGORIES.filter((c) => c.vertical === v.id && match(c)),
		})).filter((g) => g.items.length > 0);
	}, [query]);

	return (
		<div className="w-full space-y-4">
			<div className="relative">
				<MagnifyingGlass
					size={16}
					className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
				/>
				<input
					type="text"
					value={query}
					onChange={(e) => {
						setTyped(true);
						setQuery(e.target.value);
					}}
					placeholder="Search topics"
					aria-label="Search topics"
					// text-base on touch: a smaller field makes iOS zoom the card.
					// The DS Search Input: pill, field wash and border, gold focus border and halo.
					className="w-full rounded-pill h-11 border border-[color:var(--cx-field-border)] bg-[var(--cx-field)] pl-11 pr-4 text-primary placeholder:text-muted outline-none transition-[border-color,box-shadow,background-color] hover:bg-[var(--cx-field-hover)] focus:border-[color:var(--cx-focus-border)] focus:[box-shadow:var(--cx-focus-halo)] font-sans text-base sm:text-[calc(14px*var(--ws-fs))]"
				/>
			</div>

			{/* The cap is a HEIGHT BUDGET, not a taste call: the card also carries
			    a lockup, progress, heading, caption, search field, count and two
			    buttons. At 42dvh the whole thing overran the viewport and pushed
			    "Create profile" below the fold — the one control the step exists
			    to reach. 32dvh keeps the CTA on screen down to a laptop. */}
			<motion.div
				variants={staggerParent}
				initial="hidden"
				animate="show"
				className="max-h-[min(300px,32dvh)] overflow-y-auto overscroll-contain pr-1 space-y-5 text-left"
			>
				{groups.map(({ vertical, items }) => (
					<motion.section
						key={vertical.id}
						variants={staggerItem}
						initial={typed ? false : undefined}
						className="space-y-2"
					>
						<div className="px-0.5">
							<h3 className="font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary">
								{vertical.label}
							</h3>
						</div>
						<div className="flex flex-wrap gap-2">
							{items.map((c) => {
								const on = selected.includes(c.id);
								// At the cap, unselected chips go inert rather than
								// silently doing nothing when tapped.
								const locked = atCap && !on;
								return (
									<motion.button
										key={c.id}
										type="button"
										onClick={() => !locked && onToggle(c.id)}
										aria-pressed={on}
										disabled={locked}
										{...press}
										className={clsx(
											// Figma chip: hairline wash pill; chosen = solid ink.
											"inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-pill font-sans text-[calc(13px*var(--ws-fs))] font-medium ring-1 ring-inset transition-colors",
											on
												? "bg-primary text-page ring-transparent"
												: "bg-primary/5 text-primary/85 ring-hairline hover:bg-primary/10 hover:text-primary",
											locked && "opacity-40 cursor-not-allowed",
											!locked && "cursor-pointer",
										)}
									>
										{/* Their pick, so the tick lands. */}
										{on && (
											<motion.span {...pop} className="flex shrink-0">
												<Check size={12} weight="bold" />
											</motion.span>
										)}
										{c.label}
									</motion.button>
								);
							})}
						</div>
					</motion.section>
				))}

				{groups.length === 0 && (
					<p className="text-muted text-[calc(14px*var(--ws-fs))] font-sans py-6 text-center">
						No topics match “{query}”.
					</p>
				)}
			</motion.div>
		</div>
	);
}
