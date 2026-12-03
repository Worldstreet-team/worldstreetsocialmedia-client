"use client";

import { PromoBanners } from "@/components/feed/PromoBanners";
import { SidebarWallet } from "@/components/layout/SidebarWallet";
import { SectionHead } from "@/components/layout/SectionHead";
import { SpacesRail } from "@/components/layout/SpacesRail";
import { WeeklyVoteCard } from "@/components/votes/WeeklyVoteCard";

/**
 * The right rail, the calm version (owner 2026-12-03, prototype port).
 *
 * Exactly four things, in this order: your wallet, WorldStreet's banners,
 * ONE Space Voice card, the Weekly vote. Each is a DS card with room around
 * it (20px between cards, 20px inside), because the owner asked for
 * "reasonable breathing space and reasonable content per screen".
 *
 * Live now, Happening now (trends) and Suggested for you used to stack
 * below these. They moved to Explore, which is the discovery page and
 * already reads the same atoms and endpoints: Live now is Explore's
 * LiveStrip, Happening now is its TrendingList (category chips and Show
 * more included), Suggested for you is its PeopleStrip. The rail no longer
 * fetches trends or suggestions at all, so it costs no requests for
 * content it does not show.
 */
export function RightSidebar() {
	return (
		// Below the Web Top Bar, inside a shell that does not scroll: the rail
		// takes the row's height and scrolls on its own.
		<aside className="hidden h-full w-[350px] shrink-0 flex-col gap-5 overflow-y-auto no-scrollbar py-5 pl-4 pr-4 lg:flex">
			{/* Search moved to the Web Top Bar (Figma: "search here replaces
			    the mobile header search"); Vivid is a row in the sidebar. */}

			{/* The third rail's room slot (owner 2026-10-12): a Space Voice room
			    you minimise docks here, rendered by VoiceRoomHost through a
			    portal so its audio and presence never remount. Empty and
			    collapsed when you're not in a room. */}
			<div id="ws-rail-room" className="shrink-0 empty:hidden" />

			{/* Balance first: it is the one number on this rail that is about
			    you rather than about other people. */}
			<section
				className="shrink-0 animate-rise empty:hidden"
				style={{ animationDelay: "90ms" }}
			>
				<SidebarWallet />
			</section>

			{/* WorldStreet's products: the one moving part of the column,
			    and the only place promos live (Concept A, 2026-10-15). */}
			<section
				className="ws-card shrink-0 animate-rise px-2 py-4"
				style={{ animationDelay: "130ms" }}
			>
				<SectionHead label="WorldStreet" />
				<div className="px-3 pt-1">
					<PromoBanners />
				</div>
			</section>

			{/* One Space Voice card: the top live room, else the next one
			    booked, else nothing. */}
			<SpacesRail delay={170} />

			{/* The Weekly Vote, Concept B (owner pick 2026-10-16): the leader's
			    post, where yours sits, and one button to vote. */}
			<div className="shrink-0 animate-rise" style={{ animationDelay: "210ms" }}>
				<WeeklyVoteCard />
			</div>

			<footer className="mt-auto px-4 pt-2 pb-2">
				<p className="font-sans text-[calc(12px*var(--ws-fs))] text-muted">
					© 2026 WorldStreet Group
				</p>
			</footer>
		</aside>
	);
}
