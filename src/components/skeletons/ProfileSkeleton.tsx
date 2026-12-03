/**
 * The profile's shape while it loads. It mirrors ProfileHeader + ProfileAbout
 * + ProfileActions measure for measure (56px bar, 3:1 cover capped at 170px,
 * the avatar hanging 40/48px off its bottom-left corner with the actions on
 * the right of that band, the left-aligned identity, one meta line, the
 * counts on one row, pill tabs) so the real header lands where the
 * placeholders were. Compact since the prototype port (owner 2026-12-03).
 */
export const ProfileSkeleton = () => {
	return (
		<div className="flex w-full flex-col">
			{/* Sticky bar: back button, name and post count. */}
			<div className="flex h-14 items-center gap-3 border-b border-hairline px-3 sm:px-4">
				<div className="h-10 w-10 shrink-0 skeleton rounded-pill" />
				<div className="flex flex-col gap-1.5">
					<div className="h-4 w-32 skeleton rounded-pill" />
					<div className="h-3 w-16 skeleton rounded-pill" />
				</div>
			</div>

			{/* Cover with the avatar over its bottom-left corner. */}
			<div className="relative">
				<div className="aspect-[3/1] max-h-[170px] w-full skeleton" />
				<div className="absolute -bottom-[40px] left-4 rounded-pill border-4 border-page bg-page sm:-bottom-[48px]">
					<div className="h-[80px] w-[80px] skeleton rounded-pill sm:h-[96px] sm:w-[96px]" />
				</div>
			</div>
			{/* The avatar's band, with the action row on its right. */}
			<div className="flex min-h-[44px] items-start justify-end gap-2 pl-[108px] pr-4 pt-3 sm:min-h-[52px] sm:pl-[124px]">
				<div className="h-10 w-28 skeleton rounded-pill" />
				<div className="h-10 w-10 shrink-0 skeleton rounded-pill" />
			</div>

			{/* Identity: name, handle, bio, one meta line, the counts. */}
			<div className="mt-2 flex flex-col items-start gap-3 px-4">
				<div className="flex flex-col gap-1.5">
					<div className="h-6 w-44 skeleton rounded-pill" />
					<div className="h-4 w-24 skeleton rounded-pill" />
				</div>
				<div className="flex w-full flex-col gap-2">
					<div className="h-4 w-full max-w-[420px] skeleton rounded-pill" />
					<div className="h-4 w-3/4 max-w-[320px] skeleton rounded-pill" />
				</div>
				<div className="flex gap-4">
					<div className="h-3.5 w-24 skeleton rounded-pill" />
					<div className="h-3.5 w-28 skeleton rounded-pill" />
				</div>
				<div className="flex h-10 items-center gap-5">
					<div className="h-4 w-20 skeleton rounded-pill" />
					<div className="h-4 w-20 skeleton rounded-pill" />
				</div>
			</div>

			{/* Tabs: the pill row. */}
			<div className="mt-3 flex gap-1.5 px-4 pb-2">
				<div className="h-10 w-24 skeleton rounded-pill" />
				<div className="h-10 w-20 skeleton rounded-pill" />
				<div className="h-10 w-24 skeleton rounded-pill" />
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
