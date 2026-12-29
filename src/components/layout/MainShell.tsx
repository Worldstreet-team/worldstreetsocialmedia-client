"use client";

import { LeftSidebar } from "@/components/layout/LeftSidebar";
import { MobileNavigation } from "@/components/layout/MobileNavigation";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { StoriesRail } from "@/components/feed/StoriesRail";
import { PostLayer, PostLayerContext } from "@/components/feed/PostLayer";
import { useAppPathname } from "@/i18n/useAppPathname";
import clsx from "clsx";
import { useRef } from "react";
import { useRouteTransition } from "@/components/layout/useRouteTransition";

/**
 * The (main) three-column shell, made route-aware.
 *
 * Every route in the group is the 276px sidebar + a 660px feed column
 * (hairlines on both sides) + the 380px discovery rail, one centred 1316px
 * block (owner 2026-12-03, prototype port, round 3: `design-ref/TYPE-SPEC.md`,
 * the prototype's `.app` grid). The widths are local values, not the vendored
 * `--ws-feed-width` token (620), which other surfaces still read. The stories rail sits on top of the column on Home only
 * (owner 2026-12-03, prototype port: "Stories only on Home"); every other
 * page starts with its own header. Two surfaces want the whole canvas, so
 * on them the shell hands over the width the discovery rail would have
 * taken:
 *
 * - Settings runs its own two-pane (a section list beside the open section),
 *   and a settings screen is not a place you browse stories from.
 * - Space Voice (owner 2026-10-14, "let the space voice take over the entire
 *   rails but the right as well") splits into Now and Later side by side:
 *   what you can join this minute, and a timeline of what starts next. The
 *   Later column sits where the discovery rail was, and that rail would only
 *   have repeated the same rooms in its Spaces carousel.
 *
 * Those wide pages get the column up to 1040px (276 + 1040, the same 1316
 * block), the prototype's `body.wide`.
 *
 * Only Settings turns the post layer off; a post opened from a room's share
 * on /voice still opens over the column like anywhere else.
 *
 * It lives in a client component only to read the path; the sidebars were
 * already client, so nothing new hydrates.
 */
export function MainShell({ children }: { children: React.ReactNode }) {
	const pathname = useAppPathname();
	const onSettings = pathname.startsWith("/settings");
	const onVoice = pathname === "/voice" || pathname.startsWith("/voice/");
	// The Vivid window takes the rail's space too and centres itself in it.
	const onVivid = pathname === "/vivid" || pathname.startsWith("/vivid/");
	const fullCanvas = onSettings || onVoice || onVivid;
	// Stories only on Home (owner 2026-12-03, prototype port). This also
	// covers the older carve-outs (Settings, Space Voice, Vivid and
	// Communities v2, owner 2026-10-15), which never showed them.
	const showStories = pathname === "/";
	// Page transitions (owner 2026-12-03, prototype port): only the scroll
	// column's content moves on a route change; the shell around it, the
	// stories rail and the post layer stay still. No remount, see the hook.
	const scrollRef = useRef<HTMLDivElement>(null);
	useRouteTransition(scrollRef);

	return (
		<PostLayerContext.Provider value={!onSettings}>
		{/* The Web App Shell: the sidebar on the left edge and the content
		    beside it, starting at the top of the viewport. There is no Web
		    Top Bar (owner 2026-12-03, prototype port, Round 2): its bell and
		    account moved into the sidebar, its search to the top of the
		    right rail (`/` still opens it from anywhere). The WebTopBar file
		    is kept, unrendered.
		    The whole shell is one centred block (owner 2026-12-03: "it was
		    supposed to have a max width, and everything was supposed to sit
		    in the middle"): sidebar 276 + feed 660 + rail 380, never a sidebar
		    pinned to the far edge with an empty strip before the column.
		    The column carries its own left hairline, so the sidebar drops its
		    edge here (`edge={false}`); a folded sidebar then leaves no stray
		    line beside the centred column. */}
		{/* One row, centred as a unit: [sidebar | column | rail] (owner
		    2026-12-04, "it leaves this space on the right side of the
		    sidebar"). The column and the rail used to sit in a fixed 1040px
		    box centred in whatever the sidebar left, so a folded sidebar
		    (88 instead of 276) or a hidden rail (below lg) opened an empty
		    band between the sidebar and the column. Now every piece is a
		    direct child of the row: the sidebar takes its real width, the
		    column flexes up to its max, the rail is 380, and
		    `justify-center` puts all the slack on the OUTER edges. The fold
		    animates the sidebar's width, so the group re-centres smoothly
		    with it. Below 1316px the column gives way first (the rail and
		    the sidebar never shrink). */}
		<div className="mx-auto flex min-h-dvh w-full max-w-[1316px] justify-center">
			<MobileNavigation />
			<LeftSidebar edge={false} />
			<main
				id="main-content"
				className={clsx(
					"flex h-dvh min-w-0 flex-1 flex-col pt-topbar md:pt-0",
					// The prototype's `main`: a hairline on both sides.
					"md:border-x md:border-hairline",
					// Settings, Space Voice and Vivid fill the canvas the
					// discovery rail leaves behind, up to 1040 (660 + 380);
					// every other route keeps the feed width so the column
					// never jumps between routes. A phone 620-767px wide keeps
					// the token width (mobile first, owner 2026-12-04).
					fullCanvas
						? "max-w-[1040px]"
						: "max-w-[var(--ws-feed-width)] md:max-w-[660px]",
				)}
			>
				{showStories && (
					<div className="shrink-0">
						<StoriesRail />
					</div>
				)}
				{/* The column and the post layer share one box: a post opens
				    OVER the column, which stays mounted beneath it (see
				    PostLayer). Absolute, so neither depends on a percentage
				    height resolving inside a flex item. */}
				<div className="relative min-h-0 flex-1">
					<div
						ref={scrollRef}
						id="ws-main-scroll"
						className="absolute inset-0 overflow-y-auto overscroll-y-contain"
					>
						{children}
					</div>
					{!onSettings && <PostLayer />}
				</div>
			</main>
			{!fullCanvas && <RightSidebar />}
		</div>
		</PostLayerContext.Provider>
	);
}
