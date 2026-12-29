"use client";

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { userAtom } from "@/store/user.atom";
import { useClerk } from "@clerk/nextjs";
import { useAppPathname } from "@/i18n/useAppPathname";
import { useCallback, useState, useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { AnimatePresence, motion } from "framer-motion";
import {
	staggerItem,
	staggerParentFast,
	swap,
} from "@/lib/motion-presets";
import {
	ArrowRight,
	Moon,
	SignOut,
	Sun,
	X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { sidebarList, type SidebarItem } from "@/data/sidebar";
import clsx from "clsx";
import { BadgedIcon } from "@/components/ui/Badge";
import { handleSignOut } from "@/lib/utils";
import { withThemeTransition } from "@/lib/theme-transition";
import { LanguageMenu } from "@/components/ui/LanguageMenu";
import { useT } from "@/i18n/client";

import { ProductSwitcher, WorldStreetTile } from "@/components/layout/ProductSwitcher";
import { SidebarWallet } from "@/components/layout/SidebarWallet";
import {
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { unreadMessagesCountAtom } from "@/store/messageCache";
import {
	badgeForNavKey,
	unreadBmCountAtom,
	unreadNotificationsCountAtom,
} from "@/store/ui.atom";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
	mobileDrawerOpenAtom,
	mobileHeaderClaimsAtom,
	mobileHeaderBackAtom,
	mobileHeaderSlotsAtom,
} from "@/store/mobileHeader.atom";
import { PhoneLeft, SubscribeButton } from "@/components/layout/MobileHeader";

/** The DS icon button: a 40px circle on a hairline ring. */
const CIRCLE =
	"flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-page/40 text-primary ring-1 ring-inset ring-hairline transition-colors active:bg-primary/10";

/** The drawer's rows, in order. Products is the capsule at the foot. */
const DRAWER_ORDER = [
	"nav.profile",
	"nav.vivid",
	"nav.videos",
	"nav.communities",
	"nav.bookmarks",
	"nav.voice",
	"nav.bm",
	"nav.studio",
	"nav.settings",
];

/**
 * `bar={false}` mounts the drawer alone, for the shells that draw their own
 * phone bar (Messages, Business, Studio) with `PhoneBar`, whose avatar
 * opens this same drawer through `mobileDrawerOpenAtom`.
 */
export function MobileNavigation({ bar = true }: { bar?: boolean } = {}) {
	const t = useT();
	const user = useAtomValue(userAtom);
	const unreadCount = useAtomValue(unreadMessagesCountAtom);
	const unreadNotifications = useAtomValue(unreadNotificationsCountAtom);
	const unreadBm = useAtomValue(unreadBmCountAtom);
	const { signOut } = useClerk();
	const { resolvedTheme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);
	const pathname = useAppPathname();
	const [isOpen, setIsOpen] = useAtom(mobileDrawerOpenAtom);
	const claims = useAtomValue(mobileHeaderClaimsAtom);
	const back = useAtomValue(mobileHeaderBackAtom);
	const setSlots = useSetAtom(mobileHeaderSlotsAtom);
	// The page-owned slots (see MobileHeader). Callback refs so a page that
	// mounted first still finds them the moment the bar exists.
	const centerRef = useCallback(
		(el: HTMLDivElement | null) => setSlots((s) => ({ ...s, center: el })),
		[setSlots],
	);
	const rightRef = useCallback(
		(el: HTMLDivElement | null) => setSlots((s) => ({ ...s, right: el })),
		[setSlots],
	);
	const [langOpen, setLangOpen] = useState(false);
	const [productsOpen, setProductsOpen] = useState(false);
	// The Products row: where the wheel's blur spreads from.
	const productsRow = useRef<HTMLButtonElement>(null);
	const closeProducts = useCallback(() => setProductsOpen(false), []);
	useEffect(() => setMounted(true), []);
	const isLight = mounted && resolvedTheme === "light";

	// Close sidebar on route change
	useEffect(() => {
		setIsOpen(false);
	}, [pathname, setIsOpen]);

	// Escape and the body scroll lock are the overlay grammar's job now; the
	// scrim catches the outside tap. The hand-rolled overflow effect that used
	// to live here did half of that and left Escape unhandled.
	const closeDrawer = useCallback(() => setIsOpen(false), [setIsOpen]);
	useOverlayDismiss(isOpen, closeDrawer);

	if (!user) return null;

	const fullName =
		user.firstName && user.lastName
			? `${user.firstName} ${user.lastName}`
			: user.username;
	const profileHref = user.username ? `/profile/${user.username}` : "/profile";

	// The drawer holds what the bottom bar can't (owner 2026-09-03: no
	// repetition): the bar carries Home, Explore, Vivid, Notifications and
	// Messages (owner 2026-12-05, X's bar). Profile and The Space left the
	// bar, so they lead here, as on X's drawer.
	const drawerItems = DRAWER_ORDER.map((key) =>
		sidebarList.find((item) => item.labelKey === key),
	)
		.filter((item): item is SidebarItem => Boolean(item))
		// Studio is creator-only; mirror the desktop rail's gate.
		.filter((item) => item.labelKey !== "nav.studio" || user?.role === "creator")
		// The registry's Profile link is the bare route; the drawer knows whose.
		.map((item) =>
			item.labelKey === "nav.profile" ? { ...item, link: profileHref } : item,
		);

	return (
		<>
			{/* Frosted, no rule under it (owner 2026-10-16): the bar, the stories
			    and the tabs read as one glass top, cleanly. */}
			{bar && (
			<header data-ws-float="" className="fixed top-0 left-0 right-0 pt-safe bg-page/80 backdrop-blur-xl backdrop-saturate-150 z-sticky md:hidden">
				{/* X's phone header (owner 2026-12-05): your picture on the left
				    never changes and opens the drawer; the centre and the right
				    are the page's (`<MobileHeader>` portals into the two slots).
				    Nothing claimed = Home: the WorldSpace helmet centred and
				    Subscribe on the right, where The Space used to sit ("remove
				    the Space live logo on the top-right, replace it with the
				    Subscribe button"); The Space stays in the drawer. 56px. */}
				<div className="relative flex h-[53px] items-center gap-3 px-4">
					<PhoneLeft back={back} />
					<div ref={centerRef} className="flex min-w-0 flex-1 items-center">
						{claims === 0 && (
							<Link
								href="/"
								aria-label="WorldSpace home"
								className="absolute left-1/2 top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-pill transition-colors active:bg-primary/10"
							>
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img src="/images/worldspace-mark.png" alt="" width={30} height={30} className="size-[30px] rounded-[8px] object-cover" />
							</Link>
						)}
					</div>
					<div ref={rightRef} className="flex shrink-0 items-center gap-1">
						{claims === 0 && <SubscribeButton />}
					</div>
				</div>
			</header>
			)}

			{/* The navigation drawer, on the standard overlay grammar. It used to
			    be an always-mounted left drawer with its own scrim, its own CSS
			    slide and `inert` to keep the closed panel out of the tab order;
			    it now mounts on open as the grammar's `sheet` — the variant for a
			    flow that wants the width — so unmounting does the `inert` job and
			    OverlayScrim/useOverlayDismiss own the tap-out, Escape and the
			    scroll lock. */}
			<AnimatePresence>
				{isOpen && (
					// The drawer is a phones-only surface; the wrapper carries the
					// `md:hidden` the old backdrop had, since OverlayScrim is
					// deliberately class-free.
					<div key="nav-scrim" className="md:hidden">
						<OverlayScrim
							onClose={closeDrawer}
							label="Close navigation menu"
						/>
					</div>
				)}
				{isOpen && (
					<motion.aside
						key="nav-panel"
						role="dialog"
						aria-modal="true"
						aria-label="Navigation menu"
						initial={{ x: "-100%" }}
						animate={{ x: 0 }}
						exit={{ x: "-100%" }}
						transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
						// The Figma side drawer: a SIDE sheet from the left on the
						// page ground, its open edge rounded, the person first, the
						// places in big confident type, the ecosystem at the foot.
						className="fixed inset-y-0 left-0 z-modal flex w-[86%] max-w-[360px] flex-col overflow-hidden rounded-r-3xl border-r border-hairline bg-page shadow-sheet md:hidden"
					>
						{/* Whose menu this is leads the sheet. */}
						<div className="pt-safe shrink-0">
							<div className="flex items-start justify-between gap-3 px-6 pt-6">
								<Link
									href={profileHref}
									onClick={closeDrawer}
									aria-label={`${fullName}, @${user.username}`}
									className="relative h-14 w-14 shrink-0 overflow-hidden rounded-pill ring-1 ring-hairline"
								>
									<SafeAvatar src={user.avatar} className="object-cover" alt="" />
								</Link>
								<motion.button
									type="button"
									onClick={closeDrawer}
									aria-label="Close navigation menu"
									whileTap={{ scale: 0.92 }}
									className={CIRCLE}
								>
									<X size={18} />
								</motion.button>
							</div>
							<Link
								href={profileHref}
								onClick={closeDrawer}
								className="mt-3 flex min-w-0 flex-col gap-0.5 px-6 pb-4"
							>
								{/* Phone type scale (TYPE-SPEC "Phones", owner 2026-12-04): the
								    account block is 15px 600 over 13px. */}
								<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-tight text-primary">
									@{user.username}
								</span>
								<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									{fullName}
								</span>
							</Link>
						</div>

						{/* One scroll column owns everything between the identity
						    and the footer, so on a short screen nothing below it is
						    unreachable. */}
						<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
							{/* Wallet card — same component as the desktop right rail;
							    renders nothing when the wallet is unreachable. */}
							<div className="pb-3 empty:hidden">
								<SidebarWallet />
							</div>

							{/* Mounts with the drawer, so the rows cascade once per
							    open and never on a badge re-render. */}
							<motion.nav
								variants={staggerParentFast}
								initial="hidden"
								animate="show"
								className="flex flex-col"
							>
								{drawerItems.map((item) => {
									const isActive = pathname === item.link;
									const badgeCount = badgeForNavKey(
										item.labelKey,
										unreadNotifications,
										unreadCount,
										unreadBm,
									);
									return (
										<motion.div key={item.labelKey} variants={staggerItem}>
											<Link
												href={item.link}
												className={clsx(
													"relative flex h-11 items-center gap-3.5 rounded-xl px-2 font-sans text-[calc(15px*var(--ws-fs))] text-primary transition-colors active:bg-primary/10",
													isActive ? "font-semibold" : "font-medium",
												)}
												onClick={closeDrawer}
											>
												<BadgedIcon count={badgeCount} label={t(item.labelKey)}>
													<item.icon isActive={isActive} />
												</BadgedIcon>
												<span className="truncate">{t(item.labelKey)}</span>
											</Link>
										</motion.div>
									);
								})}
							</motion.nav>

							{/* Theme, language and the way out: quieter rows. */}
							<div className="mt-4 flex flex-col border-t border-hairline pt-3">
								<button
									type="button"
									onClick={(e) =>
										withThemeTransition(() => setTheme(isLight ? "dark" : "light"), e)
									}
									className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary active:bg-primary/10"
								>
									<AnimatePresence mode="wait" initial={false}>
										<motion.span
											key={mounted && isLight ? "to-dark" : "to-light"}
											{...swap}
											className="flex items-center gap-3"
										>
											{mounted && isLight ? <Moon size={20} /> : <Sun size={20} />}
											{mounted && isLight ? t("nav.darkMode") : t("nav.lightMode")}
										</motion.span>
									</AnimatePresence>
								</button>
								<LanguageMenu
									drawer
									expanded={langOpen}
									onToggle={() => setLangOpen((v) => !v)}
								/>
								<button
									type="button"
									onClick={() => handleSignOut(signOut)}
									className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-danger transition-colors active:bg-primary/10"
								>
									<SignOut size={20} />
									{t("nav.logout")}
								</button>
							</div>
						</div>

						{/* The WorldStreet capsule: the products menu (it used to be
						    the Products row and its wheel), now the Product
						    Switcher, which rises as a sheet on a phone. */}
						<div className="shrink-0 px-4 pt-2 pb-[calc(16px+var(--ws-safe-bottom))]">
							<button
								ref={productsRow}
								type="button"
								onClick={() => setProductsOpen(true)}
								aria-haspopup="dialog"
								aria-expanded={productsOpen}
								className="flex w-full cursor-pointer items-center gap-3 rounded-[20px] border border-hairline bg-primary/5 p-2.5 text-left transition-colors active:bg-primary/10"
							>
								<WorldStreetTile size={44} />
								<span className="flex min-w-0 flex-1 flex-col">
									<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-tight text-primary">
										WorldStreet
									</span>
									<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
										{t("nav.products")}
									</span>
								</span>
								<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-primary/10 text-primary">
									<ArrowRight size={18} />
								</span>
							</button>
						</div>
					</motion.aside>
				)}
			</AnimatePresence>
			<ProductSwitcher anchor={productsRow} open={productsOpen} onClose={closeProducts} />
		</>
	);
}
