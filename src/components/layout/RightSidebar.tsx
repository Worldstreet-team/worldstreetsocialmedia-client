"use client";

import { PromoBanners } from "@/components/feed/PromoBanners";
import { RailPeople } from "@/components/layout/RailPeople";
import { RailSearch } from "@/components/layout/RailSearch";
import { SidebarWallet } from "@/components/layout/SidebarWallet";
import { SpacesRail } from "@/components/layout/SpacesRail";
import { WeeklyVoteCard } from "@/components/votes/WeeklyVoteCard";

/**
 * The right rail, the prototype's (owner 2026-12-03, prototype port,
 * Round 2: "EXACTLY like the prototype"). In order: search, your wallet,
 * WorldStreet's banners (bare, with their own "WorldStreet  1 / 4"
 * header), Live in Space Voice, the Weekly Vote, People to align with, and
 * the footer. 18px apart, 380px wide and padded like the prototype's
 * `.rail`: 16 / 4 / 28 / 30 (owner 2026-12-03, round 3, TYPE-SPEC).
 *
 * Every card is the quiet `RailCard`: one step off the page, a hairline,
 * radius 20, 16px inside, no corner-lit edge. Trends and Live now stay on
 * Explore (2026-12-03, first round); People to align with came back as a
 * short card, reading the same who-to-follow atom Explore's People section
 * fills, so whichever loads first warms the other.
 */
export function RightSidebar() {
	return (
		// Inside a shell that does not scroll: the rail is a viewport tall
		// and scrolls on its own. It is a direct child of the shell's
		// centred row (owner 2026-12-04), so it sizes itself.
		<aside
			aria-label="Sidebar"
			className="hidden h-dvh w-[380px] shrink-0 flex-col gap-[18px] overflow-y-auto no-scrollbar pt-4 pr-1 pb-7 pl-[30px] lg:flex"
		>
			{/* Search lives here now that the Web Top Bar is gone (Round 2). */}
			<div className="shrink-0 animate-rise" style={{ animationDelay: "60ms" }}>
				<RailSearch />
			</div>

			{/* The third rail's room slot (owner 2026-10-12): a Space Voice room
			    you minimise docks here, rendered by VoiceRoomHost through a
			    portal so its audio and presence never remount. Empty and
			    collapsed when you're not in a room. */}
			<div id="ws-rail-room" className="shrink-0 empty:hidden" />

			{/* Balance first: it is the one number on this rail that is about
			    you rather than about other people. */}
			<div
				className="shrink-0 animate-rise empty:hidden"
				style={{ animationDelay: "90ms" }}
			>
				<SidebarWallet />
			</div>

			{/* WorldStreet's products, bare: no card around them, their own
			    header and dots (the prototype's `.bnr`). */}
			<section
				aria-label="WorldStreet"
				className="shrink-0 animate-rise"
				style={{ animationDelay: "130ms" }}
			>
				<PromoBanners header="WorldStreet" />
			</section>

			{/* The top live room, else the next one booked, else nothing. */}
			<SpacesRail delay={170} />

			<WeeklyVoteCard delay={210} />

			<RailPeople delay={250} />

			{/* No shortcuts hint: the app has no shortcuts sheet to point at. */}
			<footer className="shrink-0 px-1.5">
				<p className="m-0 font-sans text-[calc(12.5px*var(--ws-fs))] leading-[1.8] text-muted">
					© 2026 WorldStreet Group
				</p>
			</footer>
		</aside>
	);
}
