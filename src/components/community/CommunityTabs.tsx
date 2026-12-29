"use client";

import clsx from "clsx";
import { motion } from "framer-motion";
import { useId } from "react";
import { thumbSpring } from "@/lib/motion-presets";

/**
 * X's tab strip (owner 2026-12-06, "copy X exactly", measured on x.com at
 * 390px): directly under the bar, full width, equal tabs, 15px words, the
 * active one bold in ink, the rest muted, and a 4px rounded brand underline
 * as wide as the active word. No pills. Hairline under the strip. Used by
 * the Communities list (Home / Explore) and a community (Posts / Members).
 */
export function CommunityTabs<K extends string>({
	items,
	value,
	onChange,
	ariaLabel,
	className,
}: {
	items: { key: K; label: string }[];
	value: K;
	onChange: (key: K) => void;
	ariaLabel: string;
	className?: string;
}) {
	// Per instance: two strips on one page must never trade the underline.
	const thumbId = useId();
	return (
		<div
			role="tablist"
			aria-label={ariaLabel}
			className={clsx("flex border-b border-hairline bg-page", className)}
		>
			{items.map(({ key, label }) => {
				const active = key === value;
				return (
					<button
						key={key}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => {
							if (!active) onChange(key);
						}}
						className={clsx(
							"flex h-[53px] min-w-0 flex-1 items-stretch justify-center px-4 font-sans text-[calc(15px*var(--ws-fs))] transition-colors hover:bg-primary/5",
							active ? "font-bold text-primary" : "cursor-pointer font-medium text-muted",
						)}
					>
						<span className="relative flex min-w-[56px] items-center justify-center truncate">
							{label}
							{active && (
								<motion.span
									aria-hidden
									layoutId={thumbId}
									transition={thumbSpring}
									className="absolute inset-x-0 bottom-0 h-1 rounded-pill bg-brand"
								/>
							)}
						</span>
					</button>
				);
			})}
		</div>
	);
}
