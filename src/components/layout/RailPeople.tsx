"use client";

import Link from "next/link";
import clsx from "clsx";
import { useAtom } from "jotai";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Check } from "@phosphor-icons/react";
import { RailCard, RailCardTitle } from "@/components/layout/RailCard";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges, type ProfileBadge } from "@/components/ui/UserBadges";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useT } from "@/i18n/client";
import { cacheKeys, fetchCached } from "@/lib/cache";
import { effectiveFollowing } from "@/lib/engagementStore";
import { motionReduced } from "@/lib/motion";
import { ALIGN_MORPH, cssEase } from "@/lib/motion-presets";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { getWhoToFollowAction } from "@/lib/user.actions";
import { useFollowVersion } from "@/hooks/useFollowState";
import {
	suggestionsAtom,
	suggestionsLoadedAtom,
	type UserSuggestion,
} from "@/store/suggestions.atom";
import { followingIdsAtom } from "@/store/ui.atom";

/** The people the card shows (the prototype's three). */
const ROWS = 3;
/** Same window as Explore's read of the same endpoint. */
const WHO_TTL = 5 * 60_000;

type Person = UserSuggestion & {
	isVerified?: boolean;
	badges?: ProfileBadge[];
	verification?: any;
};

/**
 * "People to align with" on the right rail (owner 2026-12-03, prototype
 * port, Round 2). Three suggestions from the same who-to-follow read and
 * atom Explore's People section uses (`suggestionsAtom`, cached under
 * `cacheKeys.whoToFollow()`), with the same follow call. Explore keeps its
 * own section.
 *
 * Unlike Explore, a row you align with stays put and reads "Aligned" (the
 * prototype's grammar), so the card never reshuffles under the pointer;
 * the three are picked once, from people you did not already follow. A
 * second tap unaligns. Neutral pills, never gold.
 */
export function RailPeople({ delay }: { delay?: number }) {
	const t = useT();
	const { toast } = useToast();
	const [people, setPeople] = useAtom(suggestionsAtom);
	const [loaded, setLoaded] = useAtom(suggestionsLoadedAtom);
	const [followedIds, setFollowedIds] = useAtom(followingIdsAtom);
	useFollowVersion();

	useEffect(() => {
		if (loaded) return;
		// The rail is hidden below lg: no request for a card nobody sees.
		if (!window.matchMedia("(min-width: 1024px)").matches) return;
		let alive = true;
		void fetchCached(cacheKeys.whoToFollow(), getWhoToFollowAction, WHO_TTL).then(
			(res: any) => {
				if (!alive || !res?.success) return;
				setPeople(res.data ?? []);
				setLoaded(true);
			},
		);
		return () => {
			alive = false;
		};
	}, [loaded, setPeople, setLoaded]);

	// Picked once per suggestion list (worked out in render so the rows are
	// there on the same frame the list lands), so aligning never swaps a row
	// out. A follow does not re-pick; a new list does.
	const picked = useRef<{ src: unknown; ids: string[] } | null>(null);
	if (loaded && picked.current?.src !== people) {
		picked.current = {
			src: people,
			ids: (people as Person[])
				.filter((u) => !followedIds.includes(u._id) && !effectiveFollowing(u._id, false))
				.slice(0, ROWS)
				.map((u) => u._id),
		};
	}

	const rows = (picked.current?.ids ?? [])
		.map((id) => (people as Person[]).find((u) => u._id === id))
		.filter(Boolean) as Person[];

	if (loaded && rows.length === 0) return null;
	if (!loaded) {
		// First load: skeleton rows shaped like the real ones.
		return (
			<RailCard delay={delay} aria-busy>
				<RailCardTitle>{t("rail.align.title")}</RailCardTitle>
				<div className="mt-1.5">
					{Array.from({ length: ROWS }, (_, i) => (
						<div key={i} className="flex items-center gap-2.5 py-2">
							<span className="skeleton size-8 shrink-0 rounded-pill" />
							<span className="flex flex-1 flex-col gap-1.5">
								<span className="skeleton h-3 w-24 rounded-sm" />
								<span className="skeleton h-2.5 w-16 rounded-sm" />
							</span>
							<span className="skeleton h-[34px] w-[72px] rounded-pill" />
						</div>
					))}
				</div>
			</RailCard>
		);
	}

	const toggle = async (id: string, on: boolean) => {
		if (on) {
			setFollowedIds((prev) => [...prev, id]);
			const res = await followUserDirect(id);
			if (!res.success) {
				setFollowedIds((prev) => prev.filter((x) => x !== id));
				toast(t("rail.followFailed"), { type: "error" });
			}
		} else {
			setFollowedIds((prev) => prev.filter((x) => x !== id));
			const res = await unfollowUserDirect(id);
			if (!res.success) setFollowedIds((prev) => [...prev, id]);
		}
	};

	return (
		<RailCard delay={delay}>
			<RailCardTitle>{t("rail.align.title")}</RailCardTitle>
			<div className="mt-1.5">
				{rows.map((u) => {
					const name =
						u.firstName || u.lastName
							? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim()
							: u.username;
					const on = followedIds.includes(u._id) || effectiveFollowing(u._id, false);
					return (
						<div key={u._id} className="flex items-center gap-2.5 py-2">
							<Link
								href={`/profile/${u.username}`}
								className="relative size-8 shrink-0 overflow-hidden rounded-pill bg-raised"
							>
								<SafeAvatar src={u.avatar} />
							</Link>
							<Link href={`/profile/${u.username}`} className="min-w-0 flex-1 no-underline!">
								<span className="flex min-w-0 items-center gap-1">
									<span className="truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">
										{name}
									</span>
									<UserBadges
										isVerified={u.isVerified}
										verification={u.verification}
										badges={u.badges}
										size={13}
									/>
								</span>
								<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									@{u.username}
								</span>
							</Link>
							<AlignPill on={on} onToggle={() => void toggle(u._id, !on)} />
						</div>
					);
				})}
			</div>
		</RailCard>
	);
}

/**
 * The prototype's `.align`: a solid neutral pill that reads Align, and once
 * aligned an outlined one with a check. On a toggle the width springs from
 * one label's size to the other's and the new label rises in.
 */
function AlignPill({ on, onToggle }: { on: boolean; onToggle: () => void }) {
	const t = useT();
	const ref = useRef<HTMLButtonElement>(null);
	const label = useRef<HTMLSpanElement>(null);
	const width = useRef<number | null>(null);

	// The width is measured on the tap (before the label changes) and the
	// pill springs from it to its new width before paint. A change from
	// elsewhere (a failed follow putting it back) just lands.
	useLayoutEffect(() => {
		const el = ref.current;
		const from = width.current;
		width.current = null;
		if (!el || from === null || motionReduced()) return;
		const to = el.offsetWidth;
		if (from !== to) {
			el.animate([{ width: `${from}px` }, { width: `${to}px` }], {
				duration: ALIGN_MORPH.width.ms,
				easing: cssEase(ALIGN_MORPH.width.ease),
			});
		}
		label.current?.animate(
			[
				{ opacity: 0, transform: `translateY(${ALIGN_MORPH.label.rise}px)` },
				{ opacity: 1, transform: "none" },
			],
			{ duration: ALIGN_MORPH.label.ms, easing: cssEase(ALIGN_MORPH.label.ease) },
		);
	}, [on]);

	return (
		<button
			ref={ref}
			type="button"
			aria-pressed={on}
			onClick={() => {
				width.current = ref.current?.offsetWidth ?? null;
				onToggle();
			}}
			className={clsx(
				"relative h-[34px] shrink-0 cursor-pointer overflow-hidden whitespace-nowrap rounded-pill px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold transition-[background-color,color,box-shadow] duration-200",
				on
					? "bg-transparent text-primary shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:text-danger hover:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-danger)_40%,transparent)]"
					: "bg-primary text-page hover:bg-primary/90",
			)}
		>
			<span ref={label} className="inline-flex items-center gap-[5px]">
				{on && <Check size={13} weight="bold" aria-hidden />}
				{on ? t("rail.following") : t("rail.follow")}
			</span>
		</button>
	);
}
