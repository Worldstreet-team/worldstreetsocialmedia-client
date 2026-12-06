import { FeedSkeleton } from "@/components/feed/FeedSkeleton";

/**
 * Route-loading state for the whole (main) group.
 *
 * The group layout (rails, sidebars, story strip) stays mounted while a page
 * inside it resolves, so this only stands in for the feed-width column — a
 * navigation paints the app shell instantly and skeletons where the content
 * will land, instead of freezing on the old page until the new one is ready.
 * The pill row stands where a page's tabs sit; the cards are the feed's.
 */
export default function MainLoading() {
	return (
		<div className="animate-rise pt-2">
			<div className="flex gap-2 px-4 py-3">
				<div className="skeleton h-9 w-16 rounded-pill" />
				<div className="skeleton h-9 w-28 rounded-pill" />
				<div className="skeleton h-9 w-14 rounded-pill" />
			</div>
			<FeedSkeleton count={4} />
		</div>
	);
}
