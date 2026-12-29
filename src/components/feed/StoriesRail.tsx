"use client";

import { usePreferences } from "@/components/providers/PreferencesProvider";

import { UserBadges } from "@/components/ui/UserBadges";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAtom, useAtomValue } from "jotai";
import { storyRailAtom, storyStudioSignalAtom } from "@/store/ui.atom";
import { type StoryUpload, storyUploadAtom } from "@/store/storyUpload.atom";
import { HaloPopover, HaloRow } from "@/components/ui/Halo";
import { ArrowClockwise, X } from "@phosphor-icons/react";
import clsx from "clsx";
import { motion } from "framer-motion";
import { Plus } from "@/components/ui/icons";

import { useT } from "@/i18n/client";
import { useLiveEvents } from "@/hooks/useLiveNow";
import { useFeedEvents } from "@/hooks/useUserEvents";
import { getStoriesAction } from "@/lib/stories.actions";
import { userAtom } from "@/store/user.atom";
import { StoryViewer, type RailEntry } from "@/components/feed/StoryViewer";
import StoryCreateSheet, {
	type StoryKind,
} from "@/components/story/StoryCreateSheet";
// Loaded on first open, not on page load: the editors are the heaviest
// client code in the app and they render only when someone opens one. The
// host renders them conditionally, so next/dynamic defers the chunk until
// that first render.
const StoryStudio = dynamic(
	() => import("@/components/story/StoryStudio"),
	{ ssr: false },
);
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { usePostLayerOpen } from "@/components/feed/PostLayer";
import { displayName } from "@/components/ui/PersonName";
import { press, staggerItem, staggerParentFast } from "@/lib/motion-presets";

/* The rail now mounts twice — RightSidebar (lg+) and the feed column
   (below lg) — so a create signal fired before the visible instance mounted
   (the FAB navigating home from another route) must survive until a rail can
   act on it. Module scope outlives the mounts. */
let consumedStorySignal: number | null = null;
/** One initial rail load per page load, shared by both mounted instances. */
let railLoadStarted = false;
/** The rings cascade the first time they arrive in a session. The rail
 *  remounts on every visit home and refetches on live and story events;
 *  none of those may replay it. */
let railIntroPlayed = false;
/** Only the rings a rail can show at once take part. */
const CASCADE_RINGS = 8;

/** Sustained downward travel before the rail gets out of the way. */
const COLLAPSE_AFTER_DOWN_PX = 120;
/**
 * Sustained UPWARD travel before the rail comes back. Deliberately large and
 * deliberately not symmetric with the collapse distance: reappearing pushes
 * the whole column down under the reader's eyes, so it must be something they
 * clearly meant. A flick, a rubber-band bounce or a trackpad tremor used to
 * clear the old 12px threshold and the rail would pop in mid-sentence. This is
 * several deliberate swipes back up — the rail is not urgent, and reaching the
 * top brings it back regardless.
 */
const REVEAL_AFTER_UP_PX = 280;
/** Below this the rail is simply part of the top of the page. */
const NEAR_TOP_PX = 64;
/** Ignore sub-pixel and jitter deltas, small enough that real travel still accumulates. */
const NOISE_FLOOR_PX = 4;

/**
 * Collapse the rail while the reader moves down the column, and bring it back
 * only after they have deliberately travelled back up — or when they reach the
 * top, where it is just part of the page.
 *
 * The asymmetry is the whole point. Distance ACCUMULATES in one direction and
 * resets the moment the direction flips, so a jiggle never crosses either
 * threshold; only sustained travel does.
 *
 * Reads the shared `#ws-main-scroll` container rather than the window: the
 * column scrolls inside itself, so window scroll never moves.
 */
function useCollapseOnScrollDown(anchor: React.RefObject<HTMLElement | null>) {
	const [collapsed, setCollapsed] = useState(false);
	const collapsedRef = useRef(false);

	useEffect(() => {
		// The column in THIS rail's shell. getElementById returned the first
		// #ws-main-scroll in the document, which can be the hidden copy Next
		// keeps of the shell (zero height, never scrolls), so the rail never
		// heard the feed move and never folded away (owner 2026-10-07: "the
		// scroll wasn't closing the status bar properly", reproduced on
		// production: two scrollers, the first 0px tall).
		const scroller =
			anchor.current?.closest("main")?.querySelector<HTMLElement>("#ws-main-scroll") ??
			null;
		if (!scroller) return;

		let last = scroller.scrollTop;
		let downTravel = 0;
		let upTravel = 0;
		// Toggling RESIZES this scroller — the rail is a sibling above it, so
		// collapsing hands the column ~100px of height back. That reflow can
		// clamp scrollTop and emit a scroll event of its own, which reads as
		// travel in the opposite direction and toggles the rail straight back:
		// the rail then oscillates for as long as the feedback loop runs.
		// Ignoring events until the height transition has settled breaks it.
		let settleUntil = 0;

		const apply = (next: boolean) => {
			if (next === collapsedRef.current) return;
			collapsedRef.current = next;
			downTravel = 0;
			upTravel = 0;
			// Must outlast the motion-slow beat the wrapper animates on, or the
			// reflow it causes is read as reader travel and toggles us back.
			settleUntil = performance.now() + 460;
			setCollapsed(next);
		};

		const onScroll = () => {
			const y = scroller.scrollTop;
			if (performance.now() < settleUntil) {
				// Re-anchor, so the reflow's own delta is never attributed to
				// the reader once the window reopens.
				last = y;
				return;
			}
			const dy = y - last;
			if (Math.abs(dy) < NOISE_FLOOR_PX) return;
			last = y;

			// A change of direction is a new gesture: forget the old one.
			if (dy > 0) {
				downTravel += dy;
				upTravel = 0;
			} else {
				upTravel += -dy;
				downTravel = 0;
			}

			// At the top the rail always belongs on screen.
			if (y <= NEAR_TOP_PX) {
				apply(false);
				return;
			}
			if (!collapsedRef.current && downTravel >= COLLAPSE_AFTER_DOWN_PX) {
				apply(true);
			} else if (collapsedRef.current && upTravel >= REVEAL_AFTER_UP_PX) {
				apply(false);
			}
		};

		scroller.addEventListener("scroll", onScroll, { passive: true });
		return () => scroller.removeEventListener("scroll", onScroll);
	}, []);

	return collapsed;
}

/**
 * The stories rail doubles as live discovery: a going-live auto-story gets a
 * danger-red ring and jumps the queue (self → live → unseen → affinity, the
 * order the gateway returns). Tapping a live ring goes straight to the
 * stream; everything else opens the viewer.
 */
export function StoriesRail({ compact }: { compact?: boolean | "thumbs" } = {}) {
	// Spaces and Messages are destinations in their own right; the tall
	// story tiles pushed their actual content below the fold. The rail
	// decides for itself so every mount point gets it right — the (main)
	// layout is a server component and cannot read the route.
	// Not the same thing as `collapsed` below — that one is the scroll-away
	// behaviour on the feed. This is "wear the small circle shape".
	//
	// No route opts into it any more. Spaces and Messages both did for a day
	// and the owner vetoed both: the rail should read the SAME everywhere,
	// and the tall cover cards are that shape. Kept as a prop so a future
	// cramped surface can ask for it explicitly, rather than a route being
	// silently special-cased from in here.
	// `true` is the bare circle (no name); "thumbs" is the phone layout at
	// every width: a ringed 64px circle with the first name beneath, no
	// hairline under the row. The inbox column asks for it (owner
	// 2026-09-16, reversing the earlier veto for that one surface: a
	// 152px cover card in a 372px column crowded the chats below it).
	const circlesOnly = compact === true;
	const thumbs = compact === "thumbs";
	// Circles at every width (owner 2026-10-11: "let the story across be
	// circle instead"). The tall cover card is retired; its sm: classes
	// below are inert while this is false.
	const card = false;
	// The feed's own rail wears the prototype's sizes (owner 2026-12-03,
	// round 3, TYPE-SPEC): 66px items 18px apart, a 62px ring of 2.5px with
	// a 2.5px page gap round a 52px face, 12px names. The inbox thumbs and
	// the bare circles keep their own. From md up only: a phone keeps the
	// Figma rail (64px rings, 68px items; mobile first, owner 2026-12-04).
	const spec = !thumbs && !circlesOnly;
	const t = useT();
	const [rail, setRail] = useAtom(storyRailAtom) as [
		RailEntry[],
		(v: RailEntry[]) => void,
	];
	const router = useRouter();
	const [open, setOpen] = useState<RailEntry | null>(null);
	// The ring a story was opened from: the viewer grows out of it and
	// shrinks back into it (owner 2026-12-03, prototype port).
	const [openRing, setOpenRing] = useState<Element | null>(null);
	const ringOf = (e: { currentTarget: Element }) =>
		e.currentTarget.querySelector("[data-story-ring]") ?? e.currentTarget;
	// Posting now runs through the Story Studio (crop/filters/text/stickers/
	// draw), which owns its own picker, preview and posting state. The plus
	// first opens the frosted create sheet, which picks the studio's lane
	// (photo/video, text, or voice).
	const [createOpen, setCreateOpen] = useState(false);
	const [studioKind, setStudioKind] = useState<StoryKind>("media");
	const [studioOpen, setStudioOpen] = useState(false);

	// Only the instance the user can see may react to signals or fetch —
	// the other one sits inside a display:none subtree.
	const rootRef = useRef<HTMLDivElement>(null);
	const isVisible = () =>
		!!rootRef.current && rootRef.current.getClientRects().length > 0;

	// The create FAB can't reach this component's state, so it bumps a counter
	// and the visible rail opens its own create sheet (keeping the
	// reload-after-post wiring). Comparing against the module-level mark (not
	// a per-instance ref) lets a signal fired mid-navigation still open the
	// sheet once the rail mounts on the home feed.
	const storySignal = useAtomValue(storyStudioSignalAtom);
	useEffect(() => {
		if (!isVisible()) return;
		if (consumedStorySignal === null) consumedStorySignal = 0;
		if (storySignal !== consumedStorySignal) {
			consumedStorySignal = storySignal;
			setCreateOpen(true);
		}
	}, [storySignal]);

	// Three things call this — the mount effect, a live-presence event and a
	// feed "story" event — so several loads can be in flight at once and they
	// do NOT resolve in the order they were sent. Whichever answered last used
	// to win, so a slower, older (or momentarily empty) response would land on
	// top of a newer full one and the rail would blank out, then come back on
	// the next event. `[]` is truthy, so the success check never caught it.
	// Only the most recent request may write.
	const loadSeq = useRef(0);
	const load = async () => {
		const seq = ++loadSeq.current;
		const res = await getStoriesAction();
		if (seq !== loadSeq.current) return;
		if (res.success && res.data?.rail) setRail(res.data.rail);
	};

	useEffect(() => {
		// Visibility gates the EVENT-driven refreshes below, but it must not
		// gate the first load. `getClientRects()` inside the first effect can
		// legitimately measure zero on both copies (neither laid out yet), and
		// when that happened the rail never fetched at all. The module flag
		// keeps this to a single request no matter how many copies mount.
		if (railLoadStarted) return;
		railLoadStarted = true;
		void load();
	}, []);

	// Live rings are presence: they must appear and disappear with the
	// broadcast, not with a page refresh.
	useLiveEvents(() => {
		if (isVisible()) void load();
	});

	// A story posted anywhere shows up as a ring here immediately.
	useFeedEvents((event) => {
		if (event === "story" && isVisible()) void load();
	});

	// A story in flight fills the Your story circle (owner pick 2026-10-11).
	const upload = useAtomValue(storyUploadAtom);
	const uploadPct = upload ? Math.round(upload.pct * 100) : 0;
	const selfRef = useRef<HTMLButtonElement>(null);
	const [uploadMenu, setUploadMenu] = useState(false);
	useEffect(() => {
		if (!upload || upload.status === "done") setUploadMenu(false);
	}, [upload]);

	const me = useAtomValue(userAtom);
	const self = rail.find((r) => r.isSelf);
	/**
	 * Your face on the ring even with NO story posted. `self` only exists once
	 * the rail has a story from you, so before your first one this fell through
	 * to an empty grey circle — the one ring that is definitely you was the
	 * only one with nobody in it.
	 */
	const selfAvatar = self?.author.avatar ?? me?.avatar;
	const selfCover =
		(self?.stories.find((s) => !s.seen) ?? self?.stories[0])?.media;
	const others = rail.filter((r) => !r.isSelf);
	const wrapRef = useRef<HTMLDivElement>(null);
	const collapsedByScroll = useCollapseOnScrollDown(wrapRef);
	// Owner setting: the whole rail can be put away. It must COLLAPSE, never
	// unmount - the ref'd element below is how the composer's story action
	// finds it, and an early return makes that silently do nothing.
	const { prefs: wsPrefs } = usePreferences();
	const collapsed = collapsedByScroll || !wsPrefs.content.showStories;
	// A post open in the layer folds the rail at every width (mobile audit
	// 2026-12-05 on phones; owner 2026-12-05 on desktop: "if I click on a
	// post and I'm on the post page I should not still be seeing the
	// stories"). The rail sits above the layer's box, so it read as part
	// of the post page. Same fold as the scroll collapse, still mounted.
	const layerOpen = usePostLayerOpen();
	const folded = collapsed || layerOpen;

	useEffect(() => {
		if (others.length > 0) railIntroPlayed = true;
	}, [others.length]);

	return (
		<>
		{/* grid-rows 1fr -> 0fr is the height transition: it animates to the
		    content's own height, so nothing has to know how tall the rail is
		    (and the two shapes are different heights). The border and padding
		    live inside, so a collapsed rail leaves no stray hairline behind. */}
		{/* motion-slow, not the 120ms default: this moves the whole column
		    under the reader, which at the fast tier reads as a snap. It is a
		    page section revealing, which is exactly what the slow tier is for. */}
		<div
			ref={wrapRef}
			className={clsx(
				"grid transition-[grid-template-rows,opacity] duration-[var(--ws-motion-slow)]",
				folded ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
			)}
			aria-hidden={folded}
			inert={folded || undefined}
		>
			<div className="min-h-0 overflow-hidden">
				<div className={clsx(thumbs ? "py-1" : spec ? "py-2 md:py-0" : "py-2")}>
					<div
						ref={rootRef}
						className={clsx(
							"flex overflow-x-auto [scrollbar-width:none]",
							thumbs ? "gap-1 px-1 py-1.5" : spec ? "gap-3 px-3 py-1.5 md:gap-[18px] md:px-[22px] md:pb-3 md:pt-[18px]" : "gap-3 px-3 py-1.5",
						)}
					>
			{/* self / add.
			    Two shapes, one markup: a ringed circle with the name beneath it
			    below sm, the tall cover card from sm up. The pieces that only
			    belong to one shape carry the breakpoint. */}
			<motion.button
				ref={selfRef}
				{...press}
				type="button"
				onClick={(e) => {
					if (upload && upload.status !== "done") setUploadMenu((v) => !v);
					else if (self && self.stories.length > 0) {
						setOpenRing(ringOf(e));
						setOpen(self);
					} else setCreateOpen(true);
				}}
				className={clsx(
						"flex shrink-0 cursor-pointer flex-col items-center",
						// With no name beneath it, the column is just the circle —
						// the 68px width and the gap were both reserving room for
						// a label that is no longer rendered.
						circlesOnly ? "w-16 gap-0" : thumbs ? "w-[72px] gap-1.5" : "w-[68px] gap-1.5 md:w-[66px]",
						card && "sm:w-[100px] sm:gap-0",
					)}
				aria-label={t("story.add")}
			>
				<span
					data-story-ring
					className={clsx(
						"relative block rounded-pill",
						spec ? "h-16 w-16 p-[3px] md:h-[62px] md:w-[62px] md:p-[5px]" : "h-16 w-16 p-[3px]",
							card &&
								"sm:h-[152px] sm:w-[100px] sm:rounded-xl sm:p-0",
						upload
							? ""
							: spec
								? self?.hasUnseen
									? "ring-2 ring-brand md:bg-brand md:ring-0"
									: "ring-1 ring-hairline md:bg-hairline md:ring-0"
								: self?.hasUnseen
									? "ring-2 ring-brand"
									: "ring-1 ring-hairline",
					)}
				>
					{upload && <UploadRing upload={upload} />}
					<span className={clsx("relative block h-full w-full overflow-hidden rounded-pill bg-sunken", spec && !upload && "md:ring-[2.5px] md:ring-page", card && "sm:rounded-xl")}>
						{upload?.thumb ? (
							// eslint-disable-next-line @next/next/no-img-element
							<img
								src={upload.thumb}
								alt=""
								className="absolute inset-0 h-full w-full object-cover"
								draggable={false}
							/>
						) : selfCover?.type === "video" ? (
							// eslint-disable-next-line jsx-a11y/media-has-caption
							<video
								src={`${selfCover.url}#t=0.1`}
								className="absolute inset-0 h-full w-full object-cover"
								muted
								playsInline
								preload="metadata"
							/>
						) : selfCover?.url ? (
							// eslint-disable-next-line @next/next/no-img-element
							<img
								src={selfCover.url}
								alt=""
								className="absolute inset-0 h-full w-full object-cover"
								draggable={false}
							/>
						) : (
							// No story yet: your own avatar. Dimmed only on the card,
							// where an avatar-as-cover would otherwise read as a story.
							<SafeAvatar src={selfAvatar} className={clsx("object-cover", card && "sm:opacity-40")} alt={t("story.yours")} />
						)}

						{/* Card-only: veils so the white ink below holds on any cover. */}
						<span className={clsx("absolute inset-0 hidden bg-[#0c0a09]/30", card && "sm:block")} />
						<span className={clsx("absolute inset-x-0 bottom-0 hidden h-14 bg-[#0c0a09]/55", card && "sm:block")} />

						{/* Card-only: avatar top left. */}
						<span className={clsx("absolute left-2 top-2 hidden h-9 w-9 overflow-hidden rounded-pill ring-2 ring-white/90", card && "sm:block")}>
							<SafeAvatar src={selfAvatar} className="object-cover" />
						</span>

						{/* Card-only: name over the cover. */}
						<span className={clsx("absolute inset-x-2 bottom-2 hidden truncate text-left font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-white", card && "sm:block")}>
							{t("story.yours")}
						</span>
					</span>

					{/* Always opens the create sheet, even when the tile itself
					    opens the viewer for existing stories. */}
					<span
						role="button"
						tabIndex={-1}
						aria-hidden="true"
						onClick={(e) => {
							e.stopPropagation();
							setCreateOpen(true);
						}}
						className={clsx("absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-pill border-2 border-page bg-brand text-brand-on", card && "sm:bottom-auto sm:right-auto sm:left-[26px] sm:top-[26px] sm:h-[18px] sm:w-[18px]")}
					>
						<Plus className="h-2.5 w-2.5" strokeWidth={3} />
					</span>
				</span>

				{/* Circle-only: name beneath. */}
				<span
					className={clsx(
						"w-full truncate text-center font-sans text-[calc(12px*var(--ws-fs))] tabular-nums",
						spec ? "font-medium md:font-normal" : "font-medium",
						upload?.status === "failed" ? "text-danger" : upload ? "text-primary" : spec ? "text-muted md:text-primary/80" : "text-muted",
						card && "sm:hidden",
						circlesOnly ? "hidden" : "block",
					)}
				>
					{!upload || upload.status === "done"
						? t("story.yours")
						: upload.status === "failed"
							? t("story.notPosted")
							: upload.total > 1
								? `${upload.slide}/${upload.total} · ${uploadPct}%`
								: `${uploadPct}%`}
				</span>
			</motion.button>

			{/* `contents`: the wrapper only carries the cascade, the rings stay
			    direct children of the scroller. Mounted once there ARE rings,
			    or the parent would finish before its children exist. */}
			{others.length > 0 && (
			<motion.div
				variants={staggerParentFast}
				initial={railIntroPlayed ? false : "hidden"}
				animate="show"
				className="contents"
			>
			{others.map((entry, i) => {
				const name = displayName(entry.author);
				const liveStory = entry.stories.find((s) => s.origin === "live");
				// The card wears the story it is offering. First unseen if there
				// is one, so the cover matches what tapping actually opens.
				const cover =
					(entry.stories.find((s) => !s.seen) ?? entry.stories[0])?.media;
				return (
					<motion.button
						key={entry.author._id}
						variants={i < CASCADE_RINGS ? staggerItem : undefined}
						{...press}
						type="button"
						onClick={(e) => {
							if (entry.isLive && liveStory?.streamRef) {
								// Client navigation. location.assign was a full
								// document load: every cache and socket died,
								// and the back from the stream reloaded home
								// from scratch — the single worst "back always
								// loads" trigger in the app.
								router.push(
									`/live?tab=live&s=${liveStory.streamRef}`,
								);
								return;
							}
							setOpenRing(ringOf(e));
							setOpen(entry);
						}}
						className={clsx(
						"flex shrink-0 cursor-pointer flex-col items-center",
						// With no name beneath it, the column is just the circle —
						// the 68px width and the gap were both reserving room for
						// a label that is no longer rendered.
						circlesOnly ? "w-16 gap-0" : thumbs ? "w-[72px] gap-1.5" : "w-[68px] gap-1.5 md:w-[66px]",
						card && "sm:w-[100px] sm:gap-0",
					)}
						aria-label={name}
					>
						<span
							data-story-ring
							className={clsx(
								"relative block rounded-pill",
								spec ? "h-16 w-16 md:h-[62px] md:w-[62px]" : "h-16 w-16",
							card &&
								"sm:h-[152px] sm:w-[100px] sm:rounded-xl sm:p-0",
								// The ring is the unseen state; live outranks it.
								// Live wears the gradient band (Figma story
								// avatar): gold into danger, a page-coloured
								// gap inside it.
								entry.isLive
									? clsx("bg-[linear-gradient(135deg,var(--color-brand),var(--color-danger))]", spec ? "p-1 md:p-[5px]" : "p-1")
									: spec
										? clsx("p-[3px] md:p-[5px]", entry.hasUnseen ? "ring-2 ring-brand md:bg-brand md:ring-0" : "ring-1 ring-hairline md:bg-hairline md:ring-0")
										: entry.hasUnseen
											? "p-[3px] ring-2 ring-brand"
											: "p-[3px] ring-1 ring-hairline",
							)}
						>
							<span className={clsx("relative block h-full w-full overflow-hidden bg-sunken", "rounded-pill", spec ? clsx(entry.isLive && "ring-2 ring-page", "md:ring-[2.5px] md:ring-page") : entry.isLive && "ring-2 ring-page", card && "sm:rounded-xl")}>
								{cover?.type === "video" ? (
									// eslint-disable-next-line jsx-a11y/media-has-caption
									<video
										src={`${cover.url}#t=0.1`}
										className="absolute inset-0 h-full w-full object-cover"
										muted
										playsInline
										preload="metadata"
									/>
								) : (
									// Falls back to the avatar: a circle wearing a blank
									// cover is indistinguishable from a broken image.
									<SafeAvatar src={cover?.url || entry.author.avatar} className="object-cover" alt={name} />
								)}

								{/* Card-only: veils so the white ink below holds. */}
								<span className={clsx("absolute inset-0 hidden bg-[#0c0a09]/30", card && "sm:block")} />
								<span className={clsx("absolute inset-x-0 bottom-0 hidden h-14 bg-[#0c0a09]/55", card && "sm:block")} />

								{/* Card-only: avatar top left. */}
								<span className={clsx("absolute left-2 top-2 hidden h-9 w-9 overflow-hidden rounded-pill ring-2 ring-white/90", card && "sm:block")}>
									<SafeAvatar src={entry.author.avatar} className="object-cover" />
								</span>

								{/* Card-only: name over the cover. */}
								<span className={clsx("absolute inset-x-2 bottom-2 hidden items-center gap-1 text-left font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-white", card && "sm:flex")}>
									<span className="min-w-0 truncate">@{name}</span>
									<UserBadges
										isVerified={entry.author.isVerified}
										verification={entry.author.verification}
										badges={entry.author.badges as any}
										size={11}
									/>
								</span>
							</span>

							{entry.isLive && (
								<span className={clsx("absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-pill bg-danger px-2 py-px font-sans text-[calc(10px*var(--ws-fs))] font-semibold tracking-wide text-white ring-2 ring-page", card && "sm:bottom-auto sm:left-auto sm:right-2 sm:top-2 sm:translate-x-0")}>
									{t("live.badge")}
								</span>
							)}
						</span>

						{/* Circle-only: name beneath. */}
						<span className={clsx("w-full truncate text-center font-sans text-[calc(12px*var(--ws-fs))]", spec ? "font-medium text-muted md:font-normal md:text-primary/80" : "font-medium", card && "sm:hidden", circlesOnly ? "hidden" : "block", thumbs ? "text-primary" : !spec && "text-muted")}>
							{/* Thumbs: the first name, whole, in the ink the chat rows
							    use; a truncated @handle under a face read as broken. */}
							{thumbs ? name.split(" ")[0] : `@${name}`}
						</span>
					</motion.button>
				);
			})}
			</motion.div>
			)}
					</div>
				</div>
			</div>
		</div>

			{/* Portaled to body: these are fixed inset-0 overlays, and
			    position:fixed cannot escape a display:none ancestor — rendered
			    in place they were invisible whenever THIS rail instance was the
			    hidden one (the original below-lg "FAB → Story does nothing" bug).
			    They sit outside the collapsing wrapper so a collapsed rail never
			    puts an open viewer inside an aria-hidden subtree. */}
			{upload && (
				<HaloPopover
					anchor={selfRef}
					open={uploadMenu}
					onClose={() => setUploadMenu(false)}
					align="start"
					width={260}
					label={t("story.posting")}
				>
					<div className="flex items-center gap-3 pb-3">
						<span className="relative block h-11 w-11 shrink-0 rounded-pill p-[3px]">
							<UploadRing upload={upload} />
							<span className="relative block h-full w-full overflow-hidden rounded-pill bg-sunken">
								{upload.thumb ? (
									// eslint-disable-next-line @next/next/no-img-element
									<img src={upload.thumb} alt="" className="absolute inset-0 h-full w-full object-cover" />
								) : (
									<SafeAvatar src={selfAvatar} className="object-cover" />
								)}
							</span>
						</span>
						<span className="min-w-0">
							<span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">
								{upload.status === "failed" ? t("story.notPosted") : t("story.posting")}
							</span>
							<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted tabular-nums">
								{upload.status === "failed"
									? upload.message
									: upload.total > 1
										? `${t("story.slideOf")
												.replace("{i}", String(upload.slide))
												.replace("{n}", String(upload.total))} · ${uploadPct}%`
										: `${uploadPct}%`}
							</span>
						</span>
					</div>
					<div className="flex flex-col gap-2">
						{upload.status === "failed" && upload.retry && (
							<HaloRow
								icon={<ArrowClockwise size={16} weight="bold" />}
								label={t("rail.retry")}
								onClick={() => {
									setUploadMenu(false);
									upload.retry?.();
								}}
							/>
						)}
						<HaloRow
							danger
							icon={<X size={15} weight="bold" />}
							label={upload.status === "failed" ? t("story.discard") : t("story.cancelUpload")}
							onClick={() => {
								setUploadMenu(false);
								upload.cancel?.();
							}}
						/>
					</div>
				</HaloPopover>
			)}

			{open &&
				createPortal(
					<StoryViewer
						entry={open}
						origin={openRing}
						onClose={() => setOpen(null)}
					/>,
					document.body,
				)}
			{createOpen &&
				createPortal(
					<StoryCreateSheet
						onClose={() => setCreateOpen(false)}
						onPick={(picked) => {
							setCreateOpen(false);
							setStudioKind(picked);
							setStudioOpen(true);
						}}
					/>,
					document.body,
				)}
			{studioOpen &&
				createPortal(
					<StoryStudio
						key={studioKind}
						initialKind={studioKind}
						onClose={() => setStudioOpen(false)}
						onPosted={() => void load()}
					/>,
					document.body,
				)}
		</>
	);
}

/**
 * The Your story circle while a story posts: a brand arc that fills with the
 * upload, solid brand when it lands, danger red if it failed. Drawn as an
 * SVG over the 64px tile, so it replaces the ring classes rather than
 * stacking on them.
 */
function UploadRing({ upload }: { upload: StoryUpload }) {
	const done = upload.status === "done";
	const failed = upload.status === "failed";
	// Stories are circles (owner 2026-12-03), so the ring is a circle;
	// pathLength 1 lets the dash run as a plain fraction.
	return (
		<svg
			aria-hidden="true"
			role="presentation"
			viewBox="0 0 64 64"
			className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
		>
			<circle cx="32" cy="32" r="30" fill="none" strokeWidth="3" className="stroke-hairline" />
			<circle
				cx="32"
				cy="32"
				r="30"
				fill="none"
				strokeWidth="3"
				strokeLinecap="round"
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={failed || done ? 0 : 1 - upload.pct}
				className={clsx(
					"transition-[stroke-dashoffset] duration-300 ease-out",
					failed ? "stroke-danger" : "stroke-brand",
				)}
			/>
		</svg>
	);
}
