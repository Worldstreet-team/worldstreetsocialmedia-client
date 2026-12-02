/**
 * The profile's shape while it loads. It mirrors ProfileHeader + ProfileAbout
 * + ProfileActions measure for measure (64px bar, 3:1 cover, centred avatar
 * hanging 52/60px under it, centred identity, the action row, pill tabs) so
 * the real header lands exactly where the placeholders were.
 */
export const ProfileSkeleton = () => {
	return (
		<div className="flex w-full flex-col">
			{/* Sticky bar: round back button, name and post count. */}
			<div className="flex h-16 items-center gap-3 border-b border-hairline px-3 sm:px-4">
				<div className="h-10 w-10 shrink-0 skeleton rounded-pill" />
				<div className="flex flex-col gap-1.5">
					<div className="h-4 w-32 skeleton rounded-pill" />
					<div className="h-3 w-16 skeleton rounded-pill" />
				</div>
			</div>

			{/* Cover with the avatar centred over its bottom edge. */}
			<div className="relative">
				<div className="aspect-[3/1] max-h-[220px] w-full skeleton" />
				<div className="absolute -bottom-[52px] left-1/2 -translate-x-1/2 rounded-pill border-4 border-page bg-page sm:-bottom-[60px]">
					<div className="h-[104px] w-[104px] skeleton rounded-pill sm:h-[120px] sm:w-[120px]" />
				</div>
			</div>
			<div aria-hidden className="h-[52px] sm:h-[60px]" />

			{/* Identity: name, handle, counts, bio, meta, then the actions. */}
			<div className="mt-4 flex flex-col items-center gap-4 px-4">
				<div className="flex flex-col items-center gap-2">
					<div className="h-8 w-52 skeleton rounded-pill" />
					<div className="h-4 w-28 skeleton rounded-pill" />
				</div>
				<div className="flex gap-10">
					{[0, 1].map((i) => (
						<div key={i} className="flex flex-col items-center gap-1.5">
							<div className="h-6 w-12 skeleton rounded-pill" />
							<div className="h-3.5 w-16 skeleton rounded-pill" />
						</div>
					))}
				</div>
				<div className="flex w-full flex-col items-center gap-2">
					<div className="h-4 w-full max-w-[420px] skeleton rounded-pill" />
					<div className="h-4 w-3/4 max-w-[320px] skeleton rounded-pill" />
				</div>
				<div className="flex gap-4">
					<div className="h-3.5 w-24 skeleton rounded-pill" />
					<div className="h-3.5 w-28 skeleton rounded-pill" />
				</div>
				<div className="mx-auto flex w-full max-w-[460px] items-center gap-3 py-2">
					<div className="h-12 min-w-0 flex-1 skeleton rounded-pill" />
					<div className="h-12 w-12 shrink-0 skeleton rounded-pill" />
					<div className="h-12 w-12 shrink-0 skeleton rounded-pill" />
				</div>
			</div>

			{/* Tabs: the pill row. */}
			<div className="mt-4 flex gap-1.5 px-4 pb-2">
				<div className="h-9 w-24 skeleton rounded-pill" />
				<div className="h-9 w-20 skeleton rounded-pill" />
				<div className="h-9 w-24 skeleton rounded-pill" />
			</div>

			<div className="flex flex-col gap-2 p-2">
				{[1, 2, 3].map((i) => (
					<div key={i} className="ws-card space-y-4 p-4">
						<div className="flex gap-4">
							<div className="h-12 w-12 skeleton rounded-full" />
							<div className="flex-1 space-y-2">
								<div className="h-4 w-32 skeleton rounded-pill" />
								<div className="h-3 w-24 skeleton rounded-pill" />
							</div>
						</div>
						<div className="h-24 w-full skeleton rounded-xl" />
					</div>
				))}
			</div>
		</div>
	);
};
