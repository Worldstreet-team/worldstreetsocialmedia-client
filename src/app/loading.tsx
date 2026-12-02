import { FeedSkeleton } from "@/components/feed/FeedSkeleton";

/**
 * Root loading state — the home page's own await lives inside a Suspense
 * boundary, so this mostly covers the first document paint. It draws the
 * Web App Shell's proportions (the 264px sidebar, the 64px top bar, the feed
 * column of DS cards and the discovery rail) as placeholders, so the page
 * does not arrive as a blank wall and then jump into shape.
 */
export default function RootLoading() {
	return (
		<main className="flex min-h-dvh bg-page text-primary">
			{/* sidebar stand-in */}
			<div className="hidden w-[264px] shrink-0 flex-col gap-2 border-r border-hairline p-4 md:flex">
				<div className="skeleton mb-4 h-10 w-36 rounded-pill" />
				{Array.from({ length: 7 }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: static placeholder list
					<div key={i} className="skeleton h-11 w-full rounded-lg" />
				))}
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				{/* top bar stand-in */}
				<div className="hidden h-16 shrink-0 items-center justify-between gap-4 border-b border-hairline pl-8 pr-6 md:flex">
					<div className="skeleton h-11 w-full max-w-[420px] rounded-pill" />
					<div className="flex gap-2">
						<div className="skeleton size-10 rounded-pill" />
						<div className="skeleton size-10 rounded-pill" />
						<div className="skeleton size-10 rounded-pill" />
					</div>
				</div>
				<div className="mx-auto flex w-full max-w-[calc(var(--ws-feed-width)+350px)] flex-1 justify-center">
					<div className="w-full max-w-[var(--ws-feed-width)] pt-2 lg:border-r lg:border-hairline">
						<div className="flex gap-2 px-4 py-3">
							<div className="skeleton h-9 w-16 rounded-pill" />
							<div className="skeleton h-9 w-28 rounded-pill" />
							<div className="skeleton h-9 w-14 rounded-pill" />
						</div>
						<FeedSkeleton count={4} />
					</div>
					{/* discovery rail stand-in */}
					<div className="hidden w-[350px] shrink-0 flex-col gap-4 px-6 py-6 lg:flex">
						<div className="skeleton h-40 w-full rounded-2xl" />
						<div className="skeleton h-56 w-full rounded-2xl" />
					</div>
				</div>
			</div>
		</main>
	);
}
