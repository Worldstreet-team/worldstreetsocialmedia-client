"use client";

import { formatCompact } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { pop, swap } from "@/lib/motion-presets";
import Link from "next/link";
import { useAtomValue } from "jotai";
import { PersonName } from "@/components/ui/PersonName";
import { RailCard, RailCardTitle } from "@/components/layout/RailCard";
import { RollingNumber } from "@/components/ui/RollingNumber";
import {
	EqBars,
	spaceGoingCount,
	spaceListenerCount,
	spaceStage,
	type SpaceRow,
} from "@/components/voice/SpaceCard";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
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
 * Space Voice in the right rail: ONE card, the prototype's "Live in Space
 * Voice" (owner 2026-12-03, prototype port, Round 2). A live dot and the
 * title (16px 700), the room's name at 17px 700 (TYPE-SPEC round 3), the stage faces with "N listening", then
 * the eq bars, the host line and Join. It wears the rail's quiet card; the
 * room art and the See all link it carried before are gone (the whole card
 * already goes to /voice).
 *
 * Nothing live: the next booked room, with when it starts and how many are
 * going. Nothing at all: no card, because an empty section is worse than
 * no section.
 *
 * The listing does not say who is talking right now (that lives in the
 * LiveKit room, not the gateway's list), so the line under the faces names
 * the host rather than guessing a speaker.
 *
 * The rail is a pure reader of the shared spaces cache: SpacesLiveSync
 * (root layout) is the one fetcher, wired to the `spaces` channel and the
 * refresh tick. Same atoms as before; only the presentation changed.
 */
export function SpacesRail({ delay = 210 }: { delay?: number }) {
	const t = useT();
	const live = useAtomValue(spacesLiveAtom) as SpaceRow[];
	const upcoming = useAtomValue(spacesUpcomingAtom) as SpaceRow[];

	const space = live[0] ?? upcoming[0];
	if (!space) return null;
	const isLive = live.length > 0;
	const when = isLive ? null : startsIn(space.scheduledFor);

	return (
		<RailCard delay={delay} aria-label={isLive ? t("rail.spaces.liveIn") : t("rail.spaces.upNext")}>
			<RailCardTitle
				lead={
					// A still dot: the eq bars below already say the room is
					// moving, so the dot does not ping (no endless decoration).
					<AnimatePresence initial={false}>
						{isLive && (
							<motion.span
								key="live"
								{...pop}
								aria-hidden
								className="size-2 shrink-0 rounded-pill bg-danger"
							/>
						)}
					</AnimatePresence>
				}
				trailing={
					when && (
						<span
							// "in 12m" is counted from a different moment on the
							// server, and the weekday is in another timezone.
							suppressHydrationWarning
							className="font-sans text-[calc(12.5px*var(--ws-fs))] font-medium tabular-nums text-muted"
						>
							{when}
						</span>
					)
				}
			>
				{isLive ? t("rail.spaces.liveIn") : t("rail.spaces.upNext")}
			</RailCardTitle>
			{/* A different room taking the slot swaps in place; a listener
			    count ticking does not (same key). */}
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.div key={space.id} {...swap}>
					<SpaceCardBody space={space} live={isLive} />
				</motion.div>
			</AnimatePresence>
		</RailCard>
	);
}

function SpaceCardBody({ space, live }: { space: SpaceRow; live: boolean }) {
	const t = useT();
	const { faces, extra } = spaceStage(space, MAX_FACES);
	const count = live ? spaceListenerCount(space) : spaceGoingCount(space);
	const shownFaces = live ? faces : faces.slice(0, 1);

	return (
		<Link href="/voice" className="group block no-underline!">
			<span className="mt-2.5 mb-1.5 block line-clamp-2 font-sans text-[calc(17px*var(--ws-fs))] font-bold leading-snug text-primary">
				{space.title}
			</span>

			<span className="flex min-w-0 items-center gap-2 font-sans text-[calc(13px*var(--ws-fs))] text-primary/80">
				<span className="flex shrink-0 items-center">
					{shownFaces.map((face, i) => (
						<span
							key={face.id}
							title={`@${face.username}`}
							className="relative -ml-2 size-6 shrink-0 overflow-hidden rounded-pill bg-raised ring-2 ring-sunken first:ml-0"
							// Intra-card stacking only: earlier faces sit on top.
							style={{ zIndex: MAX_FACES - i }}
						>
							<SafeAvatar src={face.avatar} />
						</span>
					))}
					{live && extra > 0 && (
						<span className="relative -ml-2 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-pill bg-raised px-1 font-sans text-[calc(11px*var(--ws-fs))] font-medium tabular-nums text-muted ring-2 ring-sunken">
							+{extra}
						</span>
					)}
				</span>
				<span className="shrink-0 whitespace-nowrap">
					<RollingNumber value={count} format={formatCompact} />{" "}
					{live ? t("rail.spaces.listening") : t("rail.spaces.going")}
				</span>
			</span>

			<span className="mt-3 flex min-w-0 items-center gap-2.5">
				{live && <EqBars className="shrink-0 text-danger" />}
				<span className="flex min-w-0 flex-1 items-center gap-1 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
					<span className="shrink-0">{t("rail.spaces.hostedBy")}</span>
					<PersonName
						person={space.host as any}
						size={12}
						className="min-w-0 truncate font-medium text-primary"
					/>
				</span>
				{live && (
					// Neutral, not gold: the rail's one gold CTA is Top up.
					<span className="flex h-[34px] shrink-0 items-center rounded-pill bg-primary px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-page transition-colors group-hover:bg-primary/90">
						{t("voice.join")}
					</span>
				)}
			</span>
		</Link>
	);
}
