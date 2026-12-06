"use client";

import { pickSide, useDropFollow } from "@/lib/dropdown-place";
import Image from "next/image";
import { effectiveFollowing } from "@/lib/engagementStore";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSetAtom } from "jotai";

import {
	getProfileByUsernameAction,
} from "@/lib/user.actions";
import { UserBadges } from "@/components/ui/UserBadges";
import { followingIdsAtom } from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { formatCompact } from "@/lib/utils";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { overlayPanelClass } from "@/components/ui/Overlay";
import { menu, press, swap } from "@/lib/motion-presets";

/**
 * Glass profile preview on hovering an @handle.
 *
 * Wears the overlay grammar's panel — `overlayPanelClass`, so it is the same
 * theme-following frost at the same radius as every other floating surface —
 * but deliberately takes NOTHING else from it. A hover card is not a modal:
 * a dismissing scrim would swallow the pointer the instant the card appeared,
 * and a body scroll lock would freeze the page under a preview you never
 * asked to open. `useOverlayDismiss` and `OverlayScrim` are therefore absent
 * on purpose; the hover-intent timers below are the whole dismissal story.
 *
 * Ink and fills come from theme tokens rather than the fixed-white `glass-*`
 * family: `glass-frost` follows the theme, so white ink vanishes on the light
 * panel. The only fixed-white left is the banner scrim, which sits on artwork.
 *
 * Wraps its children (the mention chip); after a short hover intent delay it
 * fetches the profile once (module cache — every later hover anywhere in the
 * session is instant) and floats a card near the chip: banner, avatar, name +
 * badges, bio, follower counts, Follow. Fixed-position portal so it can never
 * be clipped by a card's overflow, flipping above the chip when the viewport
 * bottom is close. Hover-only by nature — touch devices never fire it, and
 * tapping the chip still navigates.
 */

interface HoverProfile {
	_id: string;
	userId: string;
	username: string;
	firstName?: string;
	lastName?: string;
	avatar?: string;
	banner?: string;
	bio?: string;
	isVerified?: boolean;
	verification?: { tier?: "bronze" | "silver" | "gold" } | null;
	badges?: { type: "wolf"; tier?: string }[];
	followersCount: number;
	followingCount: number;
	isFollowing?: boolean;
}

const cache = new Map<string, Promise<HoverProfile | null>>();

/**
 * Correct the session cache in place after an action changed the truth.
 *
 * The cache is what makes the second hover instant; it is also what made an
 * align look like it had failed, because it kept handing back the profile as
 * it was BEFORE you aligned.
 */
function patchCachedProfile(username: string, patch: Partial<HoverProfile>) {
	const key = username.toLowerCase();
	const entry = cache.get(key);
	if (!entry) return;
	cache.set(
		key,
		entry.then((p) => (p ? { ...p, ...patch } : p)),
	);
}

function fetchProfile(username: string): Promise<HoverProfile | null> {
	const key = username.toLowerCase();
	const hit = cache.get(key);
	if (hit) return hit;
	const pending = getProfileByUsernameAction(username)
		.then((res) => (res.success ? (res.data as HoverProfile) : null))
		.catch(() => null);
	cache.set(key, pending);
	return pending;
}

const OPEN_DELAY = 420;
const CLOSE_DELAY = 200;
const CARD_W = 300;
const CARD_EST_H = 260;

export function ProfileHoverCard({
	username,
	children,
}: {
	username: string;
	children: React.ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const [profile, setProfile] = useState<HoverProfile | null>(null);
	const [pos, setPos] = useState<{
		top: number | "auto";
		bottom: number | "auto";
		left: number;
		above: boolean;
	} | null>(null);
	const t = useT();
	const [following, setFollowing] = useState(false);
	const setFollowedIds = useSetAtom(followingIdsAtom);
	const [busy, setBusy] = useState(false);
	const anchorRef = useRef<HTMLSpanElement>(null);
	const timers = useRef<{ open?: number; close?: number }>({});

	const place = () => {
		const rect = anchorRef.current?.getBoundingClientRect();
		if (!rect) return;
		const left = Math.min(
			Math.max(8, rect.left),
			window.innerWidth - CARD_W - 8,
		);
		// The shared rule (owner 2026-12-05, lib/dropdown-place): under the
		// chip unless the card does not fit there and there is more room
		// above. Anchored by its BOTTOM edge when above, so a card taller or
		// shorter than the estimate still touches the chip.
		// Sticky while it is showing: a scroll flips it only when its side
		// stops fitting.
		const above =
			pickSide(rect, CARD_EST_H, 8, "below", {
				current: open && pos ? (pos.above ? "above" : "below") : null,
				span: { left, right: left + CARD_W },
			}) === "above";
		// `above` is kept so the card can unfold from the corner that
		// touches the chip, whichever side it landed on.
		setPos({
			top: above ? "auto" : rect.bottom + 8,
			bottom: above ? window.innerHeight - rect.top + 8 : "auto",
			left,
			above,
		});
	};

	const scheduleOpen = () => {
		window.clearTimeout(timers.current.close);
		timers.current.open = window.setTimeout(async () => {
			const data = await fetchProfile(username);
			if (!data) return;
			setProfile(data);
			setFollowing(effectiveFollowing(String((data as any)._id ?? ""), data.isFollowing));
			place();
			setOpen(true);
		}, OPEN_DELAY);
	};

	// Follows its chip through a scroll; the chip scrolled away closes it.
	useDropFollow(open, {
		trigger: () => anchorRef.current,
		onMove: place,
		onGone: () => setOpen(false),
	});

	const scheduleClose = () => {
		window.clearTimeout(timers.current.open);
		timers.current.close = window.setTimeout(() => setOpen(false), CLOSE_DELAY);
	};

	useEffect(
		() => () => {
			window.clearTimeout(timers.current.open);
			window.clearTimeout(timers.current.close);
		},
		[],
	);

	const handleFollow = async (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		if (!profile || busy) return;
		setBusy(true);
		// The card could only ever follow; tapping "Aligned" now unaligns.
		if (following) {
			setFollowing(false);
			const res = await unfollowUserDirect(profile._id);
			if (res.success) {
				patchCachedProfile(profile.username, { isFollowing: false });
				setFollowedIds((prev: string[]) =>
					prev.filter((id) => id !== profile._id),
				);
			} else {
				setFollowing(true);
			}
			setBusy(false);
			return;
		}
		setFollowing(true);
		const res = await followUserDirect(profile._id);
		if (res.success) {
			// The profile fetch is module-cached for the whole session, so
			// without this the NEXT hover re-read a stale `isFollowing:false`
			// and the button flipped back to "Align" — the align looked like
			// it had failed when it had not. Patch the cache we just made
			// wrong, and remember it in the shared atom the rest of the app
			// reads.
			patchCachedProfile(profile.username, { isFollowing: true });
			setFollowedIds((prev: string[]) =>
				prev.includes(profile._id) ? prev : [...prev, profile._id],
			);
		} else {
			setFollowing(false);
		}
		setBusy(false);
	};

	const name = profile
		? [profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
			`@${profile.username}`
		: "";
	const cardMotion = menu(pos?.above ? "bottom-left" : "top-left");

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: hover-intent wrapper around a real link; it adds a pointer-only preview and removes no keyboard or screen-reader path
		<span
			ref={anchorRef}
			onMouseEnter={scheduleOpen}
			onMouseLeave={scheduleClose}
			className="inline-flex"
		>
			{children}
			{/* The portal exists once a card has been fetched and placed, and the
			    presence inside it decides whether the card is there: it used to
			    wear `animate-rise`, which is switched off after the intro, so it
			    appeared and vanished with no motion at all. Only chips that
			    have been hovered ever mount this. */}
			{profile &&
				pos &&
				createPortal(
					<AnimatePresence>
						{open && (
							// biome-ignore lint/a11y/noStaticElementInteractions: hover grace zone for a pointer-only affordance; all actions inside are real buttons/links
							<motion.div
								key="hover-card"
								onMouseEnter={() => window.clearTimeout(timers.current.close)}
								onMouseLeave={scheduleClose}
								{...cardMotion}
								style={{
									...cardMotion.style,
									top: pos.top,
									bottom: pos.bottom,
									left: pos.left,
									width: CARD_W,
								}}
								/* z-dropdown, not z-modal: nothing dismisses this, so it must
								   never outrank a real overlay that does. */
								className={`${overlayPanelClass} fixed z-dropdown rounded-2xl`}
							>
								{/* Banner well. Without a banner this is a gold wash rather
								    than dead space: a brand moment, never a gold fill. */}
								<div className="relative h-16 w-full overflow-hidden">
									{profile.banner ? (
										<>
											<Image
												src={profile.banner}
												alt=""
												fill
												className="object-cover opacity-80"
											/>
											<span className="absolute inset-0 bg-gradient-to-b from-transparent to-black/45" />
										</>
									) : (
										<span className="absolute inset-0 bg-gradient-to-br from-brand/25 via-brand/[0.06] to-transparent" />
									)}
								</div>

								<div className="px-4 pb-4">
									<div className="-mt-8 flex items-end justify-between">
										<Link
											href={`/profile/${profile.username}`}
											className="relative block h-16 w-16 overflow-hidden rounded-pill bg-raised ring-[3px] ring-surface"
										>
											<SafeAvatar src={profile.avatar} className="object-cover" />
										</Link>
										{/* Button and chip trade places instead of blinking.
										    The swap rides a wrapper so the button keeps its
										    own opacity for `disabled:`; anchored right, since
										    that is the edge the row pins them to. */}
										<span className="relative flex shrink-0">
											<AnimatePresence
												mode="popLayout"
												initial={false}
												anchorX="right"
											>
												{!following ? (
													<motion.span key="follow" {...swap} className="flex">
														<motion.button
															type="button"
															onClick={handleFollow}
															disabled={busy}
															{...press}
															/* Follow is a REPEATED action, so it takes the
															   bg-primary/text-page pattern the rest of the app
															   uses for it. Gold stays reserved for the one
															   primary CTA on a surface. */
															className="h-9 shrink-0 cursor-pointer rounded-pill bg-primary px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-page transition-colors hover:bg-primary/85 disabled:opacity-60"
														>
															{t("profile.follow")}
														</motion.button>
													</motion.span>
												) : (
													<motion.span
														key="following"
														{...swap}
														className="h-9 shrink-0 whitespace-nowrap rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium leading-9 text-primary ring-1 ring-inset ring-hairline"
													>
														{t("profile.followingState")}
													</motion.span>
												)}
											</AnimatePresence>
										</span>
									</div>

									<Link
										href={`/profile/${profile.username}`}
										className="mt-2.5 block min-w-0"
									>
										<span className="flex min-w-0 items-center gap-1">
											<span className="truncate font-sans text-[calc(16px*var(--ws-fs))] font-semibold text-primary hover:underline">
												{name}
											</span>
											<UserBadges
												isVerified={profile.isVerified}
												verification={profile.verification}
												badges={profile.badges as never}
												size={14}
											/>
										</span>
										<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
											@{profile.username}
										</span>
									</Link>

									{profile.bio && (
										<p className="mt-2 line-clamp-2 font-sans text-[calc(14px*var(--ws-fs))] leading-snug text-primary/85">
											{profile.bio}
										</p>
									)}

									<div className="mt-3 flex gap-4 border-t border-hairline pt-2.5 font-sans text-[calc(13px*var(--ws-fs))]">
										<span className="tabular-nums text-muted">
											<strong className="font-medium text-primary">
												{formatCompact(profile.followersCount ?? 0)}
											</strong>{" "}
											{t("profile.followers")}
										</span>
										<span className="tabular-nums text-muted">
											<strong className="font-medium text-primary">
												{formatCompact(profile.followingCount ?? 0)}
											</strong>{" "}
											{t("profile.following")}
										</span>
									</div>
								</div>
							</motion.div>
						)}
					</AnimatePresence>,
					document.body,
				)}
		</span>
	);
}
