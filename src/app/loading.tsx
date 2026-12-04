import { FeedSkeleton } from "@/components/feed/FeedSkeleton";

/**
 * Root loading state — the home page's own await lives inside a Suspense
 * boundary, so this mostly covers the first document paint. It draws the
 * Web App Shell's proportions (the 276px sidebar, the 660px feed column
 * and the 380px discovery rail, one centred 1316px block, TYPE-SPEC round 3)
 * as placeholders, so the page
 * does not arrive as a blank wall and then jump into shape.
 */
export default function RootLoading() {
	return (
		// The same centred row as MainShell (owner 2026-12-04): the sidebar
		// at its real width (88 folded below 1280px, 276 from xl), the column
		// flexing up to 660 and the rail at 380, slack on the outer edges only.
		<main className="mx-auto flex min-h-dvh w-full max-w-[1316px] justify-center bg-page text-primary">
			{/* sidebar stand-in */}
			<div className="hidden w-[88px] shrink-0 flex-col overflow-hidden px-5 pt-[18px] pb-4 md:flex xl:w-[276px] xl:pr-[18px] xl:pl-3">
				<div className="skeleton mt-1 mb-[18px] h-8 w-12 rounded-pill xl:mx-[14px] xl:w-36" />
				{Array.from({ length: 7 }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: static placeholder list
					<div key={i} className="skeleton h-11 w-full rounded-[14px]" />
				))}
			</div>
			<div className="min-w-0 max-w-[var(--ws-feed-width)] flex-1 pt-2 md:max-w-[660px] md:border-x md:border-hairline">
				<div className="flex gap-2 px-4 py-3">
					<div className="skeleton h-9 w-16 rounded-pill" />
					<div className="skeleton h-9 w-28 rounded-pill" />
					<div className="skeleton h-9 w-14 rounded-pill" />
				</div>
				<FeedSkeleton count={4} />
			</div>
			{/* discovery rail stand-in */}
			<div className="hidden w-[380px] shrink-0 flex-col gap-[18px] pt-4 pr-1 pb-7 pl-[30px] lg:flex">
				<div className="skeleton h-40 w-full rounded-2xl" />
				<div className="skeleton h-56 w-full rounded-2xl" />
			</div>
		</main>
	);
}
