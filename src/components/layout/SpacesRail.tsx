"use client";

import { formatCompact } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { swap } from "@/lib/motion-presets";
import Link from "next/link";
import { useAtomValue } from "jotai";
import { PersonName } from "@/components/ui/PersonName";
import { Waveform } from "@phosphor-icons/react";
import { SectionHead } from "@/components/layout/SectionHead";
import {
	EqBars,
	SpaceArt,
	spaceGoingCount,
	spaceListenerCount,
	spaceStage,
	type SpaceRow,
} from "@/components/voice/SpaceCard";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useAppPathname } from "@/i18n/useAppPathname";
import { useT } from "@/i18n/client";
import { spacesLiveAtom, spacesUpcomingAtom } from "@/store/spaces.atom";

/** How many stage faces the card shows before "+N". */
const MAX_FACES = 3;

/** "in 12m" / "in 3h" / "Tue" — short enough for the card's corner. */
function startsIn(iso?: string): string | null {
	if (!iso) return null;
	const ms = new Date(iso).getTime() - Date.now();
	if (!Number.isFinite(ms)) return null;
	if (ms <= 0) return "now";
	const mins = Math.round(ms / 60000);
	if (mins < 60) return `in ${mins}m`;
	const hours = Math.round(mins / 60);
	if (hours < 24) return `in ${hours}h`;
	return new Date(iso).toLocaleDateString(undefined, { weekday: "short" });
}

/**
 * Space Voice in the right rail: ONE card (owner 2026-12-03, prototype
 * port, "Live in Space Voice"). It replaced a carousel of up to five rooms
 * with paging arrows: the calm rail shows the single room most worth your
 * attention and leaves the directory to /voice and Explore.
 *
 * The top live room, with its stage faces, the listener count, the host
 * and Join. Nothing live: the next booked room, with when it starts and
 * how many are going. Nothing at all: no card, because an empty section is
 * worse than no section.
 *
 * The listing does not say who is talking right now (that lives in the
 * LiveKit room, not the gateway's list), so the card names the host
 * rather than guessing a speaker.
 *
 * The rail is a pure reader of the shared spaces cache: SpacesLiveSync
 * (root layout) is the one fetcher, wired to the `spaces` channel and the
 * refresh tick. Same atoms as before; only the presentation changed.
 */
export function SpacesRail({ delay = 210 }: { delay?: number }) {
	const t = useT();
	const live = useAtomValue(spacesLiveAtom) as SpaceRow[];
	const upcoming = useAtomValue(spacesUpcomingAtom) as SpaceRow[];
	const onVoice = useAppPathname().startsWith("/voice");

	const space = live[0] ?? upcoming[0];
	if (!space) return null;
	const isLive = live.length > 0;

	return (
		<section
			className="ws-card shrink-0 animate-rise px-2 py-4"
			style={{ animationDelay: `${delay}ms` }}
		>
			<SectionHead
				icon={<Waveform size={15} weight="duotone" />}
				label={isLive ? t("rail.spaces.liveIn") : t("rail.spaces.upNext")}
				live={isLive}
				trailing={
					// A link to where you already are is a dead end dressed as a
					// way out, so it is absent on /voice.
					!onVoice && (
						<Link
							href="/voice"
							className="shrink-0 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
						>
							{t("rail.seeAll")}
						</Link>
					)
				}
			/>
			<div className="px-3 pt-1">
				{/* A different room taking the top slot swaps in place; a
				    listener count ticking does not (same key). */}
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.div key={space.id} {...swap}>
						<SpaceCardBody space={space} live={isLive} />
					</motion.div>
				</AnimatePresence>
			</div>
		</section>
	);
}

function SpaceCardBody({ space, live }: { space: SpaceRow; live: boolean }) {
	const t = useT();
	const { faces, extra } = spaceStage(space, MAX_FACES);
	const count = live ? spaceListenerCount(space) : spaceGoingCount(space);
	const when = live ? null : startsIn(space.scheduledFor);

	return (
		<Link
			href="/voice"
			className="group relative flex flex-col gap-4 overflow-hidden rounded-xl p-4 transition-opacity hover:opacity-95"
		>
			{/* The room's art under a veil of the theme's surface (owner
			    2026-10-14). The ink follows the theme, because the house
			    picture does. */}
			<SpaceArt row={space} />

			<span className="relative flex items-start gap-3">
				<span className="line-clamp-2 min-w-0 flex-1 font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary">
					{space.title}
				</span>
				{live ? (
					<EqBars className="mt-1 shrink-0 text-danger" />
				) : (
					when && (
						<span
							// "in 12m" is counted from a different moment on the
							// server, and the weekday is in another timezone.
							suppressHydrationWarning
							className="shrink-0 rounded-pill bg-primary/10 px-2.5 py-0.5 font-sans text-[calc(12px*var(--ws-fs))] font-medium tabular-nums text-primary"
						>
							{when}
						</span>
					)
				)}
			</span>

			{/* One quiet meta line: the host, then the count. Only the name
			    may truncate; the count never wraps. */}
			<span className="relative -mt-2 flex min-w-0 items-center gap-1.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
				<PersonName
					person={space.host as any}
					size={12}
					className="min-w-0 truncate font-medium text-primary"
				/>
				<span aria-hidden className="shrink-0">·</span>
				<span className="shrink-0 whitespace-nowrap tabular-nums">
					{formatCompact(count)}{" "}
					{live ? t("rail.spaces.listening") : t("rail.spaces.going")}
				</span>
			</span>

			{/* Faces on the left (stage, or the host alone when booked), Join
			    on the right. */}
			<span className="relative flex items-center justify-between gap-3">
				<span className="flex shrink-0 items-center">
					{(live ? faces : faces.slice(0, 1)).map((face, i) => (
						<span
							key={face.id}
							title={`@${face.username}`}
							className="relative -ml-2.5 h-8 w-8 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-surface first:ml-0"
							// Intra-card stacking only: earlier faces sit on top.
							style={{ zIndex: MAX_FACES - i }}
						>
							<SafeAvatar src={face.avatar} />
						</span>
					))}
					{live && extra > 0 && (
						<span className="relative -ml-2.5 flex h-8 min-w-8 shrink-0 items-center justify-center rounded-pill bg-raised px-1.5 font-sans text-[calc(12px*var(--ws-fs))] font-medium tabular-nums text-muted ring-2 ring-surface">
							+{extra}
						</span>
					)}
				</span>
				{live && (
					// Neutral, not gold: the feed's one gold CTA is the composer.
					<span className="flex h-9 shrink-0 items-center rounded-pill bg-primary px-4 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-page transition-colors group-hover:bg-primary/90">
						{t("voice.join")}
					</span>
				)}
			</span>
		</Link>
	);
}
