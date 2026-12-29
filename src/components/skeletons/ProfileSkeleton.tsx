/**
 * The profile's shape while it loads. It mirrors ProfileHeader + ProfileAbout
 * + ProfileActions measure for measure (the prototype's sizes, owner
 * 2026-12-03 round 3: a 56px bar with a 38px back button, a fixed 170px
 * cover, the 96px avatar hanging 48px off its bottom-left corner with the
 * 36px actions on the floor of that band, the left-aligned identity, one
 * meta line, the counts on one row, the 50px segmented tab strip) so the
 * real header lands where the placeholders were. That is md and up; phones
 * keep the Figma measures (mobile first, owner 2026-12-04).
 */
export const ProfileSkeleton = () => {
	return (
		<div className="flex w-full flex-col">
			{/* Sticky bar: back, name and post count. md and up, like
			    ProfileHeader's (X's 53px bar, a bare ←); a phone has them in
			    the global bar. */}
			<div className="hidden h-[53px] items-center gap-3 border-b border-hairline px-4 md:flex">
				<div className="-ml-1.5 flex size-9 shrink-0 items-center justify-center"><div className="size-5 skeleton rounded-pill" /></div>
				<div className="flex flex-col gap-1.5">
					<div className="h-4 w-32 skeleton rounded-pill" />
					<div className="h-3 w-16 skeleton rounded-pill" />
				</div>
			</div>

			{/* Cover with the avatar over its bottom-left corner. */}
			<div className="relative">
				<div className="aspect-[3/1] max-h-[170px] w-full skeleton md:aspect-auto md:h-[170px] md:max-h-none" />
				<div className="absolute -bottom-[40px] left-4 rounded-pill border-4 border-page bg-page sm:-bottom-[48px]">
					<div className="h-[80px] w-[80px] skeleton rounded-pill sm:h-[96px] sm:w-[96px] md:h-[88px] md:w-[88px]" />
				</div>
			</div>
			{/* The avatar's band, with the action row on its floor. */}
			<div className="flex min-h-[44px] items-start justify-end gap-2 pl-[108px] pr-4 pt-3 sm:min-h-[52px] sm:pl-[124px] md:min-h-12 md:items-end md:pt-0">
				<div className="h-10 w-28 skeleton rounded-pill md:h-9" />
				<div className="h-10 w-10 shrink-0 skeleton rounded-pill md:h-9 md:w-9" />
			</div>

			{/* Identity: name, handle, bio, one meta line, the counts. */}
			<div className="mt-2 flex flex-col items-start gap-3 px-4 md:mt-0 md:gap-2.5 md:pb-3 md:pt-2.5">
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
				<div className="flex h-10 items-center gap-5 md:gap-[22px]">
					<div className="h-4 w-20 skeleton rounded-pill" />
					<div className="h-4 w-20 skeleton rounded-pill" />
				</div>
			</div>

			{/* Tabs. Phones: the Figma pill row. md and up: the segmented strip. */}
			<div className="mt-3 flex gap-1.5 px-4 pb-2 md:hidden">
				<div className="h-10 w-24 skeleton rounded-pill" />
				<div className="h-10 w-20 skeleton rounded-pill" />
				<div className="h-10 w-24 skeleton rounded-pill" />
			</div>
			<div className="hidden h-[50px] items-center justify-around border-b border-hairline md:flex">
				<div className="h-4 w-14 skeleton rounded-pill" />
				<div className="h-4 w-12 skeleton rounded-pill" />
				<div className="h-4 w-14 skeleton rounded-pill" />
				<div className="h-4 w-12 skeleton rounded-pill" />
				<div className="h-4 w-12 skeleton rounded-pill" />
			</div>

			{/* Posts: cards, as PostCard draws them at every width (its round-3
			    flat list was reverted). */}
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
