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
		<main className="mx-auto flex min-h-dvh w-full max-w-[1316px] bg-page text-primary">
			{/* sidebar stand-in */}
			<div className="hidden w-[276px] shrink-0 flex-col pt-[18px] pr-[18px] pb-4 pl-3 md:flex">
				<div className="skeleton mx-[14px] mt-1 mb-[18px] h-8 w-36 rounded-pill" />
				{Array.from({ length: 7 }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: static placeholder list
					<div key={i} className="skeleton h-11 w-full rounded-[14px]" />
				))}
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="mx-auto flex w-full max-w-[1040px] flex-1 justify-center">
					<div className="w-full max-w-[var(--ws-feed-width)] pt-2 md:max-w-[660px] md:border-x md:border-hairline">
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
				</div>
			</div>
		</main>
	);
}
