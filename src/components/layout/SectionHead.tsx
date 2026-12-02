"use client";

import { AnimatePresence, motion } from "framer-motion";
import { pop } from "@/lib/motion-presets";

/* Section header for the right rail's cards: a 15px title (weight from
   size, never bold), an optional live dot and an optional trailing link.
   Shared by every right-rail section so the headers stay identical. */
export function SectionHead({
	label,
	live,
	icon,
	trailing,
}: {
	label: string;
	live?: boolean;
	/** A small Phosphor glyph before the label, same ink as the eyebrow. */
	icon?: React.ReactNode;
	trailing?: React.ReactNode;
}) {
	return (
		<div className="flex min-h-7 items-center gap-2 px-3 pb-2">
			{icon && (
				<span className="flex shrink-0 items-center text-muted">{icon}</span>
			)}
			{/* initial={false}: a section that is live on load just is; one
			    that goes live while you watch lands. */}
			<AnimatePresence initial={false}>
				{live && (
					<motion.span key="live" {...pop} className="relative flex h-2 w-2">
						<span className="absolute inline-flex h-full w-full rounded-pill bg-danger opacity-60 animate-ping" />
						<span className="relative inline-flex h-2 w-2 rounded-pill bg-danger" />
					</motion.span>
				)}
			</AnimatePresence>
			<h3 className="font-sans font-semibold text-[calc(15px*var(--ws-fs))] tracking-[-0.01em] text-primary flex-1">
				{label}
			</h3>
			{trailing}
		</div>
	);
}
