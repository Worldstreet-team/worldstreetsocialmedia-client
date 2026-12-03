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
import { AnimatePresence, motion } from "framer-motion";
import { pop, press as pressTap, staggerParent, staggerPop } from "@/lib/motion-presets";
import { BadgedIcon } from "@/components/ui/Badge";
import { getVoteLeaders } from "@/lib/votes";
import { usePressPrefetch } from "@/hooks/usePressPrefetch";
import { VoteBox } from "@/components/votes/VoteBox";
import { useCallback, useEffect, useRef, useState } from "react";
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
/** The mobile tab destinations, plus the places you go every day. */
const PRIMARY = ["nav.home", "nav.explore", "nav.videos", "nav.voice", "nav.messages", "nav.vivid"];
/** "Your WorldSpace": the mobile drawer's destinations. */
const YOURS_BEFORE_VOTES = ["nav.communities", "nav.bookmarks"];
const YOURS_AFTER_VOTES = ["nav.profile", "nav.bm", "nav.studio"];

/** Row text: 15px, the DS label weight on the active row. */
const LABEL = "truncate font-sans text-[calc(15px*var(--ws-fs))]";

/**
 * The WorldSpace web sidebar (Figma NAVIGATION / "WordlSpace / Web Sidebar").
 *
 * 264px, 16px padding, a hairline on its right edge, on the page ground.
 * Header: the product switcher (WorldSpace + chevron, opening the
 * WorldStreet grid) and the collapse control. Then Create post as the one
 * full-width gold button, the everyday destinations, "Your WorldSpace", and
 * at the foot Settings and the capsule back to the Hub.
 *
 * Collapsed, it is the 72px icon rail: every label becomes a tooltip and
 * stays the accessible name. On The Space (/live) the page frames the rail in
 * a fixed 264px column, so it never collapses there.
 *
 * Notifications and the account (view profile, theme, language, log out)
 * live in the Web Top Bar on the (main) shell and Messages. Business and
 * The Space have no top bar, so on those routes the rail carries a Notifications
 * row and the account row itself, and nothing becomes unreachable.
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
	// The routes whose layout has no Web Top Bar.
	// Messages wears the Web Top Bar since 2026-12-03, so it is not here.
	const noTopBar = onSpace || under("/bm");

	const [collapsedPref, setCollapsed] = useSidebarCollapsed();
	const collapsed = collapsedPref && !onSpace;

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

	/** One row's shell: a 44px pill expanded, a 40px tile on the rail. */
	const rowClass = (active: boolean) =>
		clsx(
			"group relative flex items-center rounded-xl text-primary transition-colors animate-rise",
			collapsed ? "h-10 w-10 justify-center" : "h-11 gap-3 px-3",
			// Active = the raised pill (Figma), the filled glyph, label weight.
			active ? "bg-primary/10 font-medium" : "font-normal hover:bg-primary/5",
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
				<BadgedIcon count={badgeCount} label={label} size={20}>
					<item.icon isActive={isActive} />
				</BadgedIcon>
				{!collapsed && <span className={LABEL}>{label}</span>}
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
								className={clsx(
									"flex h-2 w-2 shrink-0",
									collapsed ? "absolute right-1.5 top-1.5" : "relative ml-auto",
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

	const primary = [...PRIMARY, ...(noTopBar ? ["nav.notifications"] : [])]
		.map((k) => ALL[k])
		.filter(Boolean);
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
			className={clsx(
				"sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-hairline bg-page p-4 md:flex",
				collapsed ? "w-[72px] items-center" : "w-[264px]",
			)}
		>
			{/* Header: the product switcher + the collapse control. */}
			<div
				className={clsx(
					"flex shrink-0 animate-rise items-center",
					collapsed ? "flex-col gap-3" : "h-10 justify-between gap-2",
				)}
			>
				<button
					ref={productsRef}
					type="button"
					onClick={() => setProductsOpen((v) => !v)}
					aria-haspopup="dialog"
					aria-expanded={productsOpen}
					aria-label={collapsed ? t("nav.switchProductLabel") : undefined}
					title={collapsed ? t("nav.switchProduct") : undefined}
					className={clsx(
						"flex min-w-0 cursor-pointer items-center rounded-xl transition-colors hover:bg-primary/5",
						collapsed ? "h-10 w-10 justify-center" : "h-10 gap-2 pl-1 pr-2",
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
					{!collapsed && (
						<>
							<BrandRitual wordSize={17} className="min-w-0" />
							<span className="sr-only">, switch product</span>
							<CaretDown
								size={14}
								weight="bold"
								aria-hidden
								className={clsx(
									"shrink-0 text-muted transition-transform",
									productsOpen && "rotate-180",
								)}
							/>
						</>
					)}
				</button>
				{!collapsed && !onSpace && (
					<button
						type="button"
						onClick={() => setCollapsed(true)}
						aria-label={t("nav.collapseSidebar")}
						title={t("nav.collapseSidebar")}
						className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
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

			{/* The one gold CTA: the compose WINDOW, from any route (owner
			    ruling 2026-09-03). */}
			<motion.button
				type="button"
				{...pressTap}
				onClick={() => setComposeOpen(true)}
				aria-label={collapsed ? t("composer.post") : undefined}
				title={collapsed ? t("composer.post") : undefined}
				style={{ animationDelay: "40ms" }}
				className={clsx(
					"mt-6 flex shrink-0 animate-rise cursor-pointer items-center justify-center bg-brand font-sans font-semibold text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta",
					collapsed
						? "h-10 w-10 rounded-pill"
						: "h-11 w-full rounded-pill text-[calc(15px*var(--ws-fs))]",
				)}
			>
				{collapsed ? <Plus size={20} weight="bold" /> : t("composer.post")}
			</motion.button>

			<nav
				aria-label={t("nav.main")}
				className={clsx(
					"mt-4 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto no-scrollbar",
					collapsed && "items-center",
				)}
			>
				{primary.map((item, i) => renderItem(item, i, 60))}

				{collapsed ? (
					<div aria-hidden className="my-2 h-px w-6 shrink-0 bg-hairline" />
				) : (
					<p className="px-3 pb-1 pt-4 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted select-none">
						{t("nav.yourWorldSpace")}
					</p>
				)}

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
					<span className="relative inline-flex h-5 w-5 items-center justify-center">
						<VoteBox open={votesActive} size={20} />
					</span>
					{!collapsed && (
						<>
							<span className={LABEL}>Votes</span>
							<span className="relative ml-auto flex items-center gap-1.5">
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
						</>
					)}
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
					className={clsx(rowClass(false), "cursor-pointer text-left", !collapsed && "w-full")}
				>
					<span className="inline-flex h-5 w-5 items-center justify-center">
						<VerifiedIcon size={{ width: "20", height: "20" }} />
					</span>
					{!collapsed && <span className={LABEL}>{t("nav.premium")}</span>}
				</button>
			</nav>

			{/* Foot: expand (rail only), Settings, the account where there is
			    no top bar, and the capsule back to the Hub. */}
			<div
				className={clsx(
					"mt-3 flex shrink-0 animate-rise flex-col gap-1",
					collapsed && "items-center",
				)}
				style={{ animationDelay: "450ms" }}
			>
				{collapsed && (
					<button
						type="button"
						onClick={() => setCollapsed(false)}
						aria-label={t("nav.expandSidebar")}
						title={t("nav.expandSidebar")}
						className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/5"
					>
						<List size={20} />
					</button>
				)}
				{settings && renderItem(settings, 0, 450)}
				{noTopBar && user && (
					<AccountMenu variant={collapsed ? "rail" : "row"} />
				)}
				{collapsed ? (
					<a
						href={HUB_URL}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={t("nav.backToHubLabel")}
						title={t("nav.backToHub")}
						className="mt-2 flex h-10 w-10 items-center justify-center rounded-xl"
					>
						<WorldStreetTile size={40} />
					</a>
				) : (
					<a
						href={HUB_URL}
						target="_blank"
						rel="noopener noreferrer"
						className="group mt-2 flex items-center gap-3 rounded-2xl border border-hairline bg-primary/5 p-2.5 transition-colors hover:bg-primary/10"
					>
						<WorldStreetTile size={40} />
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
					</a>
				)}
			</div>
		</header>
	);
}
