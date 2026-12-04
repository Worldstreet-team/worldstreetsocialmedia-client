"use client";

import Link from "next/link";
import Image from "next/image";
import { useAppPathname } from "@/i18n/useAppPathname";
import {
	ArrowRight,
	CaretDown,
	Flame,
	List,
} from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import {
	collapse as collapseRegion,
	navSlide,
	pop,
	staggerParent,
	staggerPop,
} from "@/lib/motion-presets";
import { Badge, BadgedIcon } from "@/components/ui/Badge";
import { getVoteLeaders } from "@/lib/votes";
import { usePressPrefetch } from "@/hooks/usePressPrefetch";
import { VoteBox } from "@/components/votes/VoteBox";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { mainNav, youNav, type SidebarItem } from "@/data/sidebar";
import { useAtomValue, useSetAtom } from "jotai";
import { userAtom } from "@/store/user.atom";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { liveSpacesCountAtom } from "@/store/voice.atom";
import {
	badgeForNavKey,
	premiumOpenAtom,
	unreadBmCountAtom,
	unreadNotificationsCountAtom,
} from "@/store/ui.atom";
import VerifiedIcon from "@/assets/icons/VerifiedIcon";
import { BrandRitual } from "@/components/layout/BrandRitual";
import { AccountMenu } from "@/components/layout/AccountMenu";
import {
	HUB_URL,
	ProductSwitcher,
	WorldStreetTile,
} from "@/components/layout/ProductSwitcher";
import { useSidebarCollapsed } from "@/components/layout/sidebar-collapse";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";

/* The rows, picked from the shared nav data by their stable i18n key. */
const ALL: Record<string, SidebarItem> = Object.fromEntries(
	[...mainNav, ...youNav].map((item) => [item.labelKey, item]),
);
/** The mobile tab destinations, plus the places you go every day.
 *  Notifications sits among them on every route, before Messages like the
 *  prototype (owner 2026-12-03, prototype port: the bell left with the Web
 *  Top Bar). */
const PRIMARY = [
	"nav.home",
	"nav.explore",
	"nav.videos",
	"nav.voice",
	"nav.notifications",
	"nav.messages",
	"nav.vivid",
];
/** "Your WorldSpace": the mobile drawer's destinations. */
const YOURS_BEFORE_VOTES = ["nav.communities", "nav.bookmarks"];
const YOURS_AFTER_VOTES = ["nav.profile", "nav.bm", "nav.studio"];

/** Row text: 16.5px (TYPE-SPEC, the prototype's `.ni`). Clipped, never
 *  ellipsised: while the rail folds the text is cut by the row's edge and
 *  fades, it never re-lays out letter by letter. */
const LABEL = "min-w-0 overflow-hidden whitespace-nowrap font-sans text-[calc(16.5px*var(--ws-fs))]";

/** Routes with their own second column: the rail folds there by itself
 *  (prototype port, owner 2026-12-03, `body.collapse` on messages and
 *  settings), so the two panes get the room. */
const AUTO_FOLD = ["/messages", "/settings"] as const;

/* What a fold does to text: it fades in place (quick out, a beat to come
   back) while the width animates and the row's edge clips it. Durations
   are the house tokens; the global reduced-motion flatten zeroes them. */
const SHOWN = "opacity-100 transition-opacity duration-[var(--ws-motion-base)]";
const HIDDEN = "pointer-events-none opacity-0 transition-opacity duration-[var(--ws-motion-fast)]";

/**
 * The WorldSpace web sidebar (Figma NAVIGATION / "WordlSpace / Web Sidebar").
 *
 * 276px (88px folded), padded 18 / 18 / 16 / 12 like the prototype's
 * `.side` (owner 2026-12-03, prototype port, round 3: TYPE-SPEC), on the
 * page ground. A hairline on its right edge, except in the (main) shell,
 * whose column draws its own (`edge={false}`).
 * Header: the product switcher (WorldSpace + chevron, opening the
 * WorldStreet grid) and the collapse control. Then the everyday
 * destinations (Notifications among them, with its unread badge), "Your
 * WorldSpace", and at the foot Settings, the capsule back to the Hub and
 * the account row, in the prototype's order (owner 2026-12-03, prototype
 * port, Round 2). There is no Post button any more (owner 2026-12-03,
 * round 3): the gold plus in the corner (`CreateFab`) appears once the
 * feed composer has scrolled away, and on every page without one.
 *
 * Collapsed, it is the 88px icon rail: every label becomes a tooltip and
 * stays the accessible name. On The Space (/live) the page frames the rail in
 * a fixed column, so it never collapses there. On Messages and Settings
 * it folds by itself (prototype port, owner 2026-12-03) without touching the
 * saved preference; expanding it there lasts until you leave that route.
 *
 * Nothing is re-laid out by a fold: icons sit 14px into a row in both
 * states and only the rail's side padding eases (12 to 20, so the folded
 * glyphs centre in 88px), alongside the width on the DS curve; labels stay
 * mounted, clipped by the row and faded. The unread badge sits at the
 * row's right end open (the prototype's `.ni .badge`) and on the glyph's
 * corner folded. The active row wears
 * ONE wash that slides from row to row (`layoutId`, `navSlide`), the
 * prototype's liquid indicator.
 *
 * There is no Web Top Bar any more (owner 2026-12-03, prototype port,
 * Round 2), so the rail carries what it had on EVERY route: the
 * Notifications row (the notification island points at it) and, at the
 * bottom, the account row (avatar, name, handle) that opens the account
 * menu (view profile, theme, language, log out). Search moved to the top
 * of the right rail; `/` still opens it from anywhere.
 */
const NARROW_QUERY = "(min-width: 768px) and (max-width: 1279px)";
function subscribeNarrow(cb: () => void) {
	const mq = window.matchMedia(NARROW_QUERY);
	mq.addEventListener("change", cb);
	return () => mq.removeEventListener("change", cb);
}
function isNarrow() {
	return window.matchMedia(NARROW_QUERY).matches;
}

export function LeftSidebar({
	edge = true,
}: {
	/** The hairline on the right edge. The (main) shell turns it off: its
	 *  column carries the line on both sides (the prototype's `main`). */
	edge?: boolean;
} = {}) {
	const t = useT();
	const pathname = useAppPathname();
	const press = usePressPrefetch();
	const user = useAtomValue(userAtom);
	const unreadCount = useAtomValue(unreadMessagesCountAtom);
	const unreadNotifications = useAtomValue(unreadNotificationsCountAtom);
	const unreadBm = useAtomValue(unreadBmCountAtom);
	// Live rooms are not unread items, so they get a pulse rather than a
	// number — see the render below.
	const liveSpaces = useAtomValue(liveSpacesCountAtom);
	const setPremiumOpen = useSetAtom(premiumOpenAtom);

	const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
	const onSpace = under("/live");

	const [collapsedPref, setCollapsed] = useSidebarCollapsed();
	// Auto-fold: the route's own key, so moving between the two fold routes
	// folds again. `expandedOn` is the person's "open it here anyway"; it is
	// route-local and resets the moment the route changes (state adjusted
	// during render, React's documented pattern), and it never writes
	// `prefs.advanced.sidebarCollapsed`.
	// Also folds on a narrow desktop (owner 2026-12-04, the prototype's
	// ≤1260px rule): below 1280px the 276px sidebar + 660px column + 380px
	// rail don't fit, and keeping the sidebar wide crushed the feed.
	const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
	const foldRoute =
		AUTO_FOLD.find((r) => under(r)) ?? (narrow ? "narrow-window" : null);
	const [expandedOn, setExpandedOn] = useState<string | null>(null);
	if (expandedOn !== null && expandedOn !== foldRoute) setExpandedOn(null);
	const expandedHere = foldRoute !== null && expandedOn === foldRoute;
	const collapsed =
		!onSpace && (collapsedPref || foldRoute !== null) && !expandedHere;
	const fade = collapsed ? HIDDEN : SHOWN;

	const collapseRail = () => {
		// Expanded only for this visit: fold back, the saved choice untouched.
		if (expandedHere) setExpandedOn(null);
		else setCollapsed(true);
	};
	const expandRail = () => {
		if (foldRoute !== null) setExpandedOn(foldRoute);
		else setCollapsed(false);
	};

	// One wash per sidebar instance: the document can hold a second, hidden
	// copy of the shell, and two washes sharing a layoutId would fly between
	// them.
	const washId = `ws-nav-wash-${useId()}`;
	const reduced = useReducedMotionConfig();
	/** The active row's wash. A plain element call, never an inner component
	 *  (a component defined in render remounts every render). */
	const wash = () => (
		<motion.span
			layoutId={washId}
			aria-hidden
			initial={false}
			transition={reduced ? { duration: 0 } : navSlide}
			className="absolute inset-0 -z-10 rounded-[14px] bg-primary/10"
		/>
	);

	const [productsOpen, setProductsOpen] = useState(false);
	const productsRef = useRef<HTMLButtonElement>(null);
	const closeProducts = useCallback(() => setProductsOpen(false), []);

	const [voteLeaders, setVoteLeaders] = useState<
		{ avatar?: string; username?: string }[]
	>([]);
	useEffect(() => {
		let alive = true;
		void getVoteLeaders().then((l) => {
			if (alive) setVoteLeaders(l);
		});
		return () => {
			alive = false;
		};
	}, []);

	/** One row's shell, the prototype's `.ni` (TYPE-SPEC): 44px tall,
	 *  radius 14, 14px in, 14px between glyph and label, stretched to the
	 *  column (a 48px tile on the rail, the glyph at its centre). Secondary
	 *  ink at rest, primary on hover; `isolate` keeps the sliding wash
	 *  (z -10) above the row. */
	const rowClass = (active: boolean) =>
		clsx(
			"group relative isolate flex h-11 w-full items-center gap-[14px] rounded-[14px] px-[14px] transition-colors animate-rise",
			// Active = the sliding wash (prototype port), the filled glyph,
			// primary ink at 600.
			active ? "font-semibold text-primary" : "font-normal text-primary/80 hover:text-primary",
		);

	const renderItem = (item: SidebarItem, index: number, offset: number) => {
		const href =
			item.labelKey === "nav.profile" && user?.username
				? `/profile/${user.username}`
				: item.link;
		const isActive =
			item.link === "/" ? pathname === "/" : pathname.startsWith(item.link);
		// Keyed on labelKey, not the display title: labelKey is the stable i18n
		// identifier, so renaming the visible label can't silently drop a badge.
		const badgeCount = badgeForNavKey(
			item.labelKey,
			unreadNotifications,
			unreadCount,
			unreadBm,
		);
		const label = t(item.labelKey);
		const voice = item.labelKey === "nav.voice";

		return (
			<Link
				key={item.labelKey}
				href={href}
				{...press(href)}
				aria-label={collapsed ? label : undefined}
				title={collapsed ? label : undefined}
				aria-current={isActive ? "page" : undefined}
				// The notification island points its notch at this row.
				data-notif-anchor={item.link === "/notifications" ? "" : undefined}
				style={{ animationDelay: `${offset + index * 30}ms` }}
				className={rowClass(isActive)}
			>
				{isActive && wash()}
				<BadgedIcon count={collapsed ? badgeCount : 0} label={label} size={20} className="shrink-0">
					<item.icon isActive={isActive} />
				</BadgedIcon>
				<span className={clsx(LABEL, fade)}>{label}</span>
				{!collapsed && (
					// The prototype's `.badge`: 19px, radius 10, 11px 700, at the
					// row's right end.
					<Badge
						count={badgeCount}
						label={label}
						ring={false}
						className="ml-auto shrink-0 !h-[19px] !min-w-[19px] !rounded-[10px] !text-[calc(11px*var(--ws-fs))] !font-bold"
					/>
				)}
				{voice && (
					// initial={false}: a dot that is there on load just is; one
					// that arrives while you watch lands.
					<AnimatePresence initial={false}>
						{liveSpaces > 0 && (
							// A broadcast dot, not a count: rooms are happening now, they
							// aren't a backlog. The title carries the actual number.
							<motion.span
								key="live-dot"
								{...pop}
								// Always absolute, so it travels with the fold
								// (row centre at the right, the tile's corner on
								// the rail) instead of jumping between layouts.
								className={clsx(
									"absolute flex h-2 w-2 shrink-0 transition-[top,right] duration-[var(--ws-motion-base)]",
									collapsed ? "right-1.5 top-1.5" : "right-3 top-[18px]",
								)}
								title={`${liveSpaces} ${t("voice.liveNow")}`}
							>
								<span className="absolute inline-flex h-full w-full animate-ping rounded-pill bg-danger opacity-75" />
								<span className="relative inline-flex h-2 w-2 rounded-pill bg-danger" />
								<span className="sr-only">{t("voice.liveNow")}</span>
							</motion.span>
						)}
					</AnimatePresence>
				)}
			</Link>
		);
	};

	const primary = PRIMARY.map((k) => ALL[k]).filter(Boolean);
	const yoursBefore = YOURS_BEFORE_VOTES.map((k) => ALL[k]).filter(Boolean);
	const yoursAfter = YOURS_AFTER_VOTES.map((k) => ALL[k])
		.filter(Boolean)
		// The Studio is a creator tool; for everyone else the nav entry is an
		// ad for a door they can't open. The route stays reachable (deep links
		// get the become-a-creator pitch), only the nav hides.
		.filter((item) => item.labelKey !== "nav.studio" || user?.role === "creator");
	const settings = ALL["nav.settings"];
	const votesActive = pathname.startsWith("/votes");

	return (
		<header
			data-ws-rail=""
			// The width animates on the DS curve; everything inside is laid out
			// the same in both states, so only clipping and fades change.
			className={clsx(
				"sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden bg-page pt-[18px] pb-4 transition-[width,padding] duration-[var(--ws-motion-base)] ease-[var(--ws-ease)] md:flex",
				edge && "border-r border-hairline",
				collapsed ? "w-[88px] px-5" : "w-[276px] pr-[18px] pl-3",
			)}
		>
			{/* Header: the product switcher + the collapse control. The mark
			    centres on the glyph column in either state, the rest fades.
			    The prototype's `.logo`: the word at 22px, 4px above, 18px
			    below (TYPE-SPEC). */}
			<div className="relative mt-1 flex h-10 shrink-0 animate-rise items-center">
				<button
					ref={productsRef}
					type="button"
					onClick={() => setProductsOpen((v) => !v)}
					aria-haspopup="dialog"
					aria-expanded={productsOpen}
					aria-label={collapsed ? t("nav.switchProductLabel") : undefined}
					title={collapsed ? t("nav.switchProduct") : undefined}
					className={clsx(
						// Sized so the 22px word, the mark and the caret fit
						// beside the 36px collapse control in the 246px the
						// padding leaves; the mark centres on the glyph column.
						"flex h-10 min-w-0 max-w-full cursor-pointer items-center gap-1 overflow-hidden rounded-[14px] pl-2.5 pr-1.5 transition-colors hover:bg-primary/5",
						!collapsed && "mr-9",
					)}
				>
					{/* WorldSpace's own mark, the space helmet (owner 2026-10-15). */}
					<Image
						src="/images/worldspace-mark.png"
						alt=""
						width={28}
						height={28}
						aria-hidden
						className="h-7 w-7 shrink-0 rounded-[8px] object-cover"
					/>
					<span
						aria-hidden={collapsed || undefined}
						className={clsx("flex shrink-0 items-center gap-1 whitespace-nowrap", fade)}
					>
						<BrandRitual wordSize={22} className="min-w-0" />
						{!collapsed && <span className="sr-only">, switch product</span>}
						<CaretDown
							size={12}
							weight="bold"
							aria-hidden
							className={clsx(
								"shrink-0 text-muted transition-transform",
								productsOpen && "rotate-180",
							)}
						/>
					</span>
				</button>
				{/* Absolute, so it never takes width from the mark while the
				    rail folds; it leaves the moment it is pressed. */}
				{!collapsed && !onSpace && (
					<button
						type="button"
						onClick={collapseRail}
						aria-label={t("nav.collapseSidebar")}
						title={t("nav.collapseSidebar")}
						className={clsx(
							"absolute right-0 top-0.5 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary",
							fade,
						)}
					>
						<List size={20} />
					</button>
				)}
				<ProductSwitcher
					anchor={productsRef}
					open={productsOpen}
					onClose={closeProducts}
				/>
			</div>

			<nav
				aria-label={t("nav.main")}
				className="mt-[18px] flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden no-scrollbar"
			>
				{primary.map((item, i) => renderItem(item, i, 60))}

				{/* The section label and the rail's hairline share one slot of
				    fixed height, so the rows below never move on a fold. */}
				{/* The prototype's `.nav-sec`: 12px 600 muted, 14px above and
				    to the side, 6px below (sentence case). */}
				<div className="relative h-[37px] w-full shrink-0">
					<p
						aria-hidden={collapsed || undefined}
						className={clsx(
							"absolute bottom-1.5 left-[14px] whitespace-nowrap font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-muted select-none",
							fade,
						)}
					>
						{t("nav.yourWorldSpace")}
					</p>
					<div
						aria-hidden
						className={clsx(
							"absolute left-2.5 top-1/2 h-px w-7 bg-hairline",
							collapsed ? SHOWN : HIDDEN,
						)}
					/>
				</div>

				{yoursBefore.map((item, i) => renderItem(item, i, 240))}

				{/* The Weekly Vote: the ballot box leads like any nav glyph; the
				    flame burns over the top-three faces, the race glanceable
				    without leaving the rail. */}
				<Link
					href="/votes"
					{...press("/votes")}
					aria-label={collapsed ? "Votes" : undefined}
					title={collapsed ? "Votes" : undefined}
					aria-current={votesActive ? "page" : undefined}
					style={{ animationDelay: "300ms" }}
					className={rowClass(votesActive)}
				>
					{votesActive && wash()}
					<span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
						<VoteBox open={votesActive} size={20} />
					</span>
					<span
						aria-hidden={collapsed || undefined}
						className={clsx("flex min-w-0 flex-1 items-center self-stretch gap-[14px] overflow-hidden", fade)}
					>
						<span className={LABEL}>Votes</span>
						<span className="relative ml-auto flex shrink-0 items-center gap-1.5">
							<Flame size={16} weight="fill" className="animate-flicker text-gold" />
							{voteLeaders.length > 0 && (
								// Mounts once, when the one fetch lands: the faces
								// arrive in order instead of snapping in together.
								<motion.span
									variants={staggerParent}
									initial="hidden"
									animate="show"
									className="flex -space-x-2"
									title={
										voteLeaders[0]?.username
											? `@${voteLeaders[0].username} is leading`
											: "This week's leaders"
									}
								>
									{voteLeaders.map((l, i) => (
										<motion.span
											key={l.username ?? i}
											variants={staggerPop}
											className="relative block h-6 w-6 shrink-0 overflow-hidden rounded-pill ring-2 ring-page"
											style={{ zIndex: 3 - i }}
										>
											<SafeAvatar src={l.avatar} />
										</motion.span>
									))}
								</motion.span>
							)}
						</span>
					</span>
				</Link>

				{yoursAfter.map((item, i) => renderItem(item, i, 330))}

				{/* Premium opens the subscription sheet rather than navigating.
				    Gold seal at rest: the row advertises the tick by wearing it. */}
				<button
					type="button"
					onClick={() => setPremiumOpen(true)}
					aria-label={collapsed ? t("nav.premium") : undefined}
					title={collapsed ? t("nav.premium") : undefined}
					style={{ animationDelay: "420ms" }}
					className={clsx(rowClass(false), "cursor-pointer text-left")}
				>
					<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
						<VerifiedIcon size={{ width: "20", height: "20" }} />
					</span>
					<span className={clsx(LABEL, fade)}>{t("nav.premium")}</span>
				</button>
			</nav>

			{/* Foot: expand (rail only), Settings, the capsule back to the
			    Hub and the account row at the very bottom (owner 2026-12-03,
			    prototype port). The Post button left in round 3. */}
			<div
				className="mt-3 flex shrink-0 animate-rise flex-col gap-1"
				style={{ animationDelay: "450ms" }}
			>
				{/* The expand control opens its own height rather than
				    appearing, so Settings above the Hub glides, never hops. */}
				<AnimatePresence initial={false}>
					{collapsed && (
						<motion.div
							key="expand"
							// Height is not a transform, so MotionConfig would
							// still play it: reduced motion cuts instead.
							{...(reduced ? {} : collapseRegion)}
							className="shrink-0 overflow-hidden"
						>
							<button
								type="button"
								onClick={expandRail}
								aria-label={t("nav.expandSidebar")}
								title={t("nav.expandSidebar")}
								className="flex h-11 w-12 cursor-pointer items-center justify-center rounded-[14px] text-primary transition-colors hover:bg-primary/5"
							>
								<List size={20} />
							</button>
						</motion.div>
					)}
				</AnimatePresence>
				{settings && renderItem(settings, 0, 450)}
				{/* One capsule in both states: on the rail its padding, border
				    and wash ease away and it settles to the bare tile. */}
				<a
					href={HUB_URL}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={collapsed ? t("nav.backToHubLabel") : undefined}
					title={collapsed ? t("nav.backToHub") : undefined}
					className={clsx(
						"group mt-2 flex items-center gap-3 overflow-hidden border transition-[padding,background-color,border-color,border-radius] duration-[var(--ws-motion-base)]",
						collapsed
							? "rounded-xl border-transparent bg-transparent px-1 py-0"
							: "rounded-2xl border-hairline bg-primary/5 p-2.5 hover:bg-primary/10",
					)}
				>
					<span className="shrink-0">
						<WorldStreetTile size={40} />
					</span>
					<span
						aria-hidden={collapsed || undefined}
						className={clsx("flex min-w-0 flex-1 items-center gap-3 whitespace-nowrap", fade)}
					>
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="truncate font-sans text-[calc(14.5px*var(--ws-fs))] font-semibold leading-tight text-primary">
								WorldStreet
							</span>
							<span className="truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
								{t("nav.backToHub")}
							</span>
						</span>
						<ArrowRight
							size={18}
							aria-hidden
							className="shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
						/>
					</span>
				</a>
				{user && (
					<div className={clsx("mt-1.5 shrink-0", collapsed && "px-1")}>
						<AccountMenu variant={collapsed ? "rail" : "row"} />
					</div>
				)}
			</div>
		</header>
	);
}
