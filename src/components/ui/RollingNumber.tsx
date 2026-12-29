"use client";

import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useRef } from "react";
import { roll } from "@/lib/motion-presets";

/**
 * A count that rolls when it changes (owner 2026-12-03, prototype port,
 * PROTOTYPE-NOTES 3.6). Old and new share ONE clipped grid cell and move
 * together: up when the number grows (the new one rises from below), down
 * when it shrinks. Keyed by the formatted LABEL, so 1,204 to 1,205 behind the
 * same "1.2k" stays still.
 *
 * Still on first paint and on a remount (a list bringing a row back): only a
 * change while mounted rolls. Reduced motion swaps the text in place.
 */
export function RollingNumber({
	value,
	format = (n: number) => String(n),
	className,
}: {
	value: number;
	format?: (n: number) => string;
	className?: string;
}) {
	const reduced = useReducedMotionConfig();
	const label = format(value);
	// Direction of the last change, worked out during render so the entering
	// and the leaving copy agree. Stored, so a re-render without a change (or
	// StrictMode's second render) keeps the same direction.
	const last = useRef({ value, dir: 1 });
	if (value !== last.current.value) {
		last.current = { value, dir: value > last.current.value ? 1 : -1 };
	}
	const dir = last.current.dir;

	if (reduced) {
		return <span className={clsx("tabular-nums", className)}>{label}</span>;
	}
	return (
		<span
			className={clsx(
				"relative inline-grid overflow-hidden align-bottom tabular-nums",
				className,
			)}
		>
			<AnimatePresence initial={false} custom={dir}>
				<motion.span
					key={label}
					custom={dir}
					variants={roll}
					initial="initial"
					animate="animate"
					exit="exit"
					className="inline-block [grid-area:1/1]"
				>
					{label}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}
