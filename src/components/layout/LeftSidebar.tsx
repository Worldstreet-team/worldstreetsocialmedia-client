"use client";

import Link from "next/link";
import Image from "next/image";
import { useAppPathname } from "@/i18n/useAppPathname";
import {
	ArrowRight,
	CaretDown,
	Flame,
	List,
	Plus,
} from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import {
	collapse as collapseRegion,
	navSlide,
	pop,
	press as pressTap,
	staggerParent,
	staggerPop,
} from "@/lib/motion-presets";
import { BadgedIcon } from "@/components/ui/Badge";
import { getVoteLeaders } from "@/lib/votes";
import { usePressPrefetch } from "@/hooks/usePressPrefetch";
import { VoteBox } from "@/components/votes/VoteBox";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { mainNav, youNav, type SidebarItem } from "@/data/sidebar";
import { useAtomValue, useSetAtom } from "jotai";
import { userAtom } from "@/store/user.atom";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import { liveSpacesCountAtom } from "@/store/voice.atom";
import {
	badgeForNavKey,
	composeOpenAtom,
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

/** Row text: 15px, the DS label weight on the active row. Clipped, never
 *  ellipsised: while the rail folds the text is cut by the row's edge and
 *  fades, it never re-lays out letter by letter. */
const LABEL = "min-w-0 overflow-hidden whitespace-nowrap font-sans text-[calc(15px*var(--ws-fs))]";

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
 * 264px, 16px padding, a hairline on its right edge, on the page ground.
 * Header: the product switcher (WorldSpace + chevron, opening the
 * WorldStreet grid) and the collapse control. Then the everyday
 * destinations (Notifications among them, with its unread badge), "Your
 * WorldSpace", and at the foot Settings, the capsule back to the Hub, the
 * one full-width gold Post button and the account row, in the prototype's
 * order (owner 2026-12-03, prototype port, Round 2).
 *
 * Collapsed, it is the 72px icon rail: every label becomes a tooltip and
 * stays the accessible name. On The Space (/live) the page frames the rail in
 * a fixed 264px column, so it never collapses there. On Messages and Settings
 * it folds by itself (prototype port, owner 2026-12-03) without touching the
 * saved preference; expanding it there lasts until you leave that route.
 *
 * Nothing is re-laid out by a fold: icons sit 10px into a row in both
 * states, so they stay put while the width animates on the DS curve, and
 * labels stay mounted, clipped by the row and faded. The active row wears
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
export function LeftSidebar() {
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
	const setComposeOpen = useSetAtom(composeOpenAtom);

	const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
	const onSpace = under("/live");

	const [collapsedPref, setCollapsed] = useSidebarCollapsed();
	// Auto-fold: the route's own key, so moving between the two fold routes
	// folds again. `expandedOn` is the person's "open it here anyway"; it is
	// route-local and resets the moment the route changes (state adjusted
	// during render, React's documented pattern), and it never writes
	// `prefs.advanced.sidebarCollapsed`.
	const foldRoute = AUTO_FOLD.find((r) => under(r)) ?? null;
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
			className="absolute inset-0 -z-10 rounded-xl bg-primary/10"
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

	/** One row's shell: 44px tall, stretched to the column (a 40px-wide
	 *  tile on the rail). The icon sits 10px in either way, which is the
	 *  rail's centre, so it never moves while the rail folds. `isolate`
	 *  keeps the sliding wash (z -10) above the row's own hover fill. */
	const rowClass = (active: boolean) =>
		clsx(
			"group relative isolate flex h-11 w-full items-center gap-3 rounded-xl px-2.5 text-primary transition-colors animate-rise",
			// Active = the sliding wash (prototype port), the filled glyph,
			// label weight.
			active ? "font-medium" : "font-normal hover:bg-primary/5",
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
				<BadgedIcon count={badgeCount} label={label} size={20} className="shrink-0">
					<item.icon isActive={isActive} />
				</BadgedIcon>
				<span className={clsx(LABEL, fade)}>{label}</span>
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
				"sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-hairline bg-page p-4 transition-[width] duration-[var(--ws-motion-base)] ease-[var(--ws-ease)] md:flex",
				collapsed ? "w-[72px]" : "w-[264px]",
			)}
		>
			{/* Header: the product switcher + the collapse control. The mark
			    sits 4px in either way (the rail's centre), the rest fades. */}
			<div className="relative flex h-10 shrink-0 animate-rise items-center">
				<button
					ref={productsRef}
					type="button"
					onClick={() => setProductsOpen((v) => !v)}
					aria-haspopup="dialog"
					aria-expanded={productsOpen}
					aria-label={collapsed ? t("nav.switchProductLabel") : undefined}
					title={collapsed ? t("nav.switchProduct") : undefined}
					className={clsx(
						"flex h-10 min-w-0 max-w-full cursor-pointer items-center gap-2 overflow-hidden rounded-xl pl-1 pr-2 transition-colors hover:bg-primary/5",
						!collapsed && "mr-12",
					)}
				>
					{/* WorldSpace's own mark, the space helmet (owner 2026-10-15). */}
					<Image
						src="/images/worldspace-mark.png"
						alt=""
						width={32}
						height={32}
						aria-hidden
						className="h-8 w-8 shrink-0 rounded-[9px] object-cover"
					/>
					<span
						aria-hidden={collapsed || undefined}
						className={clsx("flex shrink-0 items-center gap-2 whitespace-nowrap", fade)}
					>
						<BrandRitual wordSize={17} className="min-w-0" />
						{!collapsed && <span className="sr-only">, switch product</span>}
						<CaretDown
							size={14}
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
							"absolute right-0 top-0 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary",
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
				className="mt-6 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden no-scrollbar"
			>
				{primary.map((item, i) => renderItem(item, i, 60))}

				{/* The section label and the rail's hairline share one slot of
				    fixed height, so the rows below never move on a fold. */}
				<div className="relative h-[38px] w-full shrink-0">
					<p
						aria-hidden={collapsed || undefined}
						className={clsx(
							"absolute bottom-1 left-2.5 whitespace-nowrap font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted select-none",
							fade,
						)}
					>
						{t("nav.yourWorldSpace")}
					</p>
					<div
						aria-hidden
						className={clsx(
							"absolute left-2 top-1/2 h-px w-6 bg-hairline",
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
						className={clsx("flex min-w-0 flex-1 items-center self-stretch gap-3 overflow-hidden", fade)}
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
			    Hub, the Post button and the account row at the very bottom
			    (owner 2026-12-03, prototype port). */}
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
								className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/5"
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
							? "rounded-xl border-transparent bg-transparent p-0"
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
				{/* The one gold CTA: the compose WINDOW, from any route (owner
				    ruling 2026-09-03). Above the account row, like the
				    prototype's post button (owner 2026-12-03, prototype port). */}
				<motion.button
					type="button"
					{...pressTap}
					onClick={() => setComposeOpen(true)}
					aria-label={collapsed ? t("composer.post") : undefined}
					title={collapsed ? t("composer.post") : undefined}
					style={{ animationDelay: "480ms" }}
					// Stretched to the column: a 44px pill expanded, a 40px disc on
					// the rail; the word and the plus cross-fade in place.
					className={clsx(
						"relative mt-3 flex w-full shrink-0 animate-rise cursor-pointer items-center justify-center overflow-hidden rounded-pill bg-brand font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-brand-on transition-[background-color,box-shadow,height] duration-[var(--ws-motion-base)] hover:bg-brand-active hover:glow-cta",
						collapsed ? "h-10" : "h-11",
					)}
				>
					<span aria-hidden={collapsed || undefined} className={clsx("whitespace-nowrap", fade)}>
						{t("composer.post")}
					</span>
					<Plus
						size={20}
						weight="bold"
						aria-hidden
						className={clsx("absolute", collapsed ? SHOWN : HIDDEN)}
					/>
				</motion.button>
				{user && (
					<div className="mt-1.5 shrink-0">
						<AccountMenu variant={collapsed ? "rail" : "row"} />
					</div>
				)}
			</div>
		</header>
	);
}
