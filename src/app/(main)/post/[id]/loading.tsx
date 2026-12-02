import { PostSkeleton } from "@/components/feed/PostSkeleton";

/**
 * Only for a post reached by its URL; a post opened from a card never
 * waits on the route (see PostLayer). Same frame as the page, so nothing
 * moves when it lands.
 */
export default function PostLoading() {
	return (
		<div className="absolute inset-0 flex flex-col bg-page">
			<div className="h-14 shrink-0" />
			<div className="pt-1">
				<PostSkeleton />
			</div>
		</div>
	);
}
