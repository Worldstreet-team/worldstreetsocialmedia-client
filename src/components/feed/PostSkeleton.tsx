interface PostSkeletonProps {
	hasMedia?: boolean;
}

/**
 * Loading placeholder for a post.
 *
 * The `skeleton` utility (globals.css) carries the fill + sweep and goes
 * static under reduced motion.
 *
 * Geometry mirrors PostCard exactly (WorldStreet DS card, 2026-12-02): the
 * same 8px padded slot, a rounded 20 card on the sunken step, a 48px avatar
 * beside two identity lines, the body at full width, then the wash pills
 * of the action row with the round more button at the far right — so
 * nothing shifts when the real post swaps in.
 */
export const PostSkeleton = ({ hasMedia = false }: PostSkeletonProps) => {
	return (
		<div className="px-3 py-1">
			<div className="rounded-2xl bg-sunken px-4 pt-5 pb-4">
				<div className="mb-3 flex items-center gap-3">
					<div className="skeleton size-12 shrink-0 rounded-pill" />
					<div className="min-w-0 flex-1">
						{/* name, then handle + time */}
						<div className="skeleton mb-2 h-3.5 w-[38%] rounded-sm" />
						<div className="skeleton h-3 w-[26%] rounded-sm" />
					</div>
				</div>

				{/* body lines */}
				<div className="mb-2 space-y-2">
					<div className="skeleton h-3 w-[90%] rounded-sm" />
					<div className="skeleton h-3 w-[62%] rounded-sm" />
				</div>

				{hasMedia && (
					<div className="skeleton mt-3 mb-1 aspect-video w-full rounded-lg" />
				)}

				{/* action row: three pills, then the round more button */}
				<div className="mt-3 flex items-center justify-between">
					<div className="flex items-center gap-1.5 sm:gap-2">
						<div className="skeleton h-9 w-16 rounded-pill" />
						<div className="skeleton h-9 w-14 rounded-pill" />
						<div className="skeleton h-9 w-14 rounded-pill" />
					</div>
					<div className="skeleton size-9 rounded-pill" />
				</div>
			</div>
		</div>
	);
};

// Varied widths so a stack of placeholders reads as different replies, not
// one bar repeated.
const REPLY_WIDTHS = [
	["w-[26%]", "w-[84%]", "w-[52%]"],
	["w-[20%]", "w-[68%]", "w-[40%]"],
	["w-[32%]", "w-[90%]", "w-[58%]"],
	["w-[24%]", "w-[74%]", ""],
] as const;

/**
 * Loading placeholder for one reply on a post page. Geometry mirrors
 * PostCard's "reply" variant: the same padded slot and rounded card, a
 * 36px avatar beside the name and time, the text under it at full width,
 * then the smaller pills, so the real replies land exactly where their
 * placeholders were.
 */
export const ReplySkeleton = ({ i = 0 }: { i?: number }) => {
	const [name, line1, line2] = REPLY_WIDTHS[i % REPLY_WIDTHS.length];
	return (
		<div aria-hidden className="px-3 py-1">
			<div className="rounded-2xl bg-sunken px-3.5 pt-3.5 pb-3">
				<div className="mb-2 flex items-center gap-2.5">
					<div className="skeleton size-9 shrink-0 rounded-pill" />
					<div className="min-w-0 flex-1">
						<div className={`skeleton mb-1.5 h-3 ${name} rounded-sm`} />
						<div className="skeleton h-2.5 w-[10%] rounded-sm" />
					</div>
				</div>
				<div className={`skeleton h-3 ${line1} rounded-sm`} />
				{line2 && <div className={`skeleton mt-2 h-3 ${line2} rounded-sm`} />}
				<div className="mt-2.5 flex items-center justify-between">
					<div className="flex items-center gap-1.5">
						<div className="skeleton h-8 w-14 rounded-pill" />
						<div className="skeleton h-8 w-12 rounded-pill" />
						<div className="skeleton h-8 w-12 rounded-pill" />
					</div>
					<div className="skeleton size-8 rounded-pill" />
				</div>
			</div>
		</div>
	);
};
