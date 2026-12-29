import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { PostPhoneBar } from "./PostPageScreen";

/**
 * Only for a post reached by its URL; a post opened from a card never
 * waits on the route (see PostLayer). Same frame as the page, so nothing
 * moves when it lands.
 */
export default function PostLoading() {
	return (
		<div className="absolute inset-0 flex flex-col bg-page">
			{/* The phone bar is X's ← "Post" from the first frame; md and up
			    keeps the room of the page's 53px header. */}
			<PostPhoneBar />
			<div className="hidden h-[53px] shrink-0 md:block" />
			<div className="pt-1">
				<PostSkeleton />
			</div>
		</div>
	);
}
