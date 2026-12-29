"use client";

import { PhoneBar } from "@/components/layout/MobileHeader";
import { useBackWithFallback } from "@/lib/nav";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import {
	ArrowLeft,
	Broadcast,
	ChartLineUp,
	Faders,
	Megaphone,
	Note,
} from "@phosphor-icons/react";
import { userAtom } from "@/store/user.atom";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { reveal, swap, thumbSpring } from "@/lib/motion-presets";
import { LABEL } from "./studio-ui";

const GROUPS = [
	{
		labelKey: "studio.group.analytics",
		items: [
			{ href: "/studio", key: "studio.nav.overview", Icon: ChartLineUp },
			{ href: "/studio/posts", key: "studio.nav.posts", Icon: Note },
		],
	},
	{
		labelKey: "studio.group.growth",
		items: [
			{
				href: "/studio/promotions",
				key: "studio.nav.promotions",
				Icon: Megaphone,
				// Campaigns exist end-to-end but aren't launched yet; the badge
				// is the honest signal rather than a working-looking page.
				badgeKey: "studio.soon",
			},
			{ href: "/studio/live", key: "studio.nav.live", Icon: Broadcast },
		],
	},
];

/**
 * The Creator Studio shell — flat professional dark (owner review
 * 2026-08-26: no gradients, no ambient decoration, no borders).
 *
 * The rail carries its own fill (the sunken step) with nothing drawn around
 * it: grouped items under sentence-case labels, the active row on the raised
 * wash like the app sidebar (WorldStreet DS, 2026-12-02), identity card at
 * the bottom.
 * Separation everywhere comes from fill contrast and spacing, never lines.
 */
export function StudioShell({ children }: { children: React.ReactNode }) {
	const t = useT();
	const goBack = useBackWithFallback();
	const pathname = usePathname();
	const user = useAtomValue(userAtom);
	// The user atom hydrates client-side, so the identity card renders after
	// mount only — otherwise the server (no avatar) and client (avatar)
	// disagree and React throws the whole shell away on hydration.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);

	const isActive = (href: string) =>
		href === "/studio" ? pathname === "/studio" : pathname.startsWith(href);

	const allItems = GROUPS.flatMap((g) => g.items);
	const current = allItems.find((i) => isActive(i.href)) ?? allItems[0];
	// A post's stats page (/studio/posts/<id>) is one level below Posts.
	const isDetail = /^\/studio\/posts\/[^/]+/.test(pathname);
	const backHref = isDetail ? "/studio/posts" : "/";
	const sectionTitle = (
		<AnimatePresence mode="wait" initial={false}>
			<motion.span key={current.key} {...swap} className="block truncate">
				{t(current.key)}
			</motion.span>
		</AnimatePresence>
	);

	return (
		// ws-chrome maps the studio's ink classes onto the theme tokens, so the
		// whole hub follows dark and light like the rest of the app (it was
		// hard-coded warm stone before, owner 2026-10-16: "clean these up at
		// code level").
		<div className="ws-chrome min-h-dvh bg-page text-primary">
			<div className="flex min-h-dvh">
				{/* ── rail ─────────────────────────────────────────────────── */}
				{/* layoutRoot: the rail is sticky, so the sliding pill is measured
				    against the rail and not against a page that may have scrolled. */}
				<motion.aside
					layoutRoot
					className="sticky top-0 hidden h-dvh w-[264px] shrink-0 flex-col bg-sunken px-4 pb-4 pt-5 md:flex"
				>
					<Link
						href="/"
						onClick={(e) => { e.preventDefault(); goBack("/"); }}
						className="flex h-10 w-fit items-center gap-2 rounded-pill border border-hairline pl-3 pr-4 text-muted transition-colors hover:bg-primary/5 hover:text-primary"
					>
						<ArrowLeft size={16} />
						<span className="font-sans text-[calc(13.5px*var(--ws-fs))] font-medium">
							{t("studio.backShort")}
						</span>
					</Link>

					<div className="mt-6 flex items-center gap-3 px-3">
						<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-primary/5 text-gold">
							<Faders size={20} />
						</span>
						<span className="font-display text-[calc(20px*var(--ws-fs))] font-semibold">
							{t("studio.title")}
						</span>
					</div>

					<nav className="no-scrollbar mt-7 flex-1 overflow-y-auto">
						{GROUPS.map((group) => (
							<div key={group.labelKey} className="mb-5">
								<p className={clsx(LABEL, "select-none px-3 pb-2")}>
									{t(group.labelKey)}
								</p>
								<div className="flex flex-col gap-0.5">
									{group.items.map((item) => {
										const { href, key, Icon } = item;
										const badgeKey = (item as { badgeKey?: string })
											.badgeKey;
										const active = isActive(href);
										return (
											<Link
												key={href}
												href={href}
												className={clsx(
													"relative flex h-11 items-center gap-3 rounded-xl px-3 font-sans text-[calc(15px*var(--ws-fs))] text-primary transition-colors",
													active
														? "font-medium"
														: "font-normal hover:bg-primary/5",
												)}
											>
												{/* The one filled pill on screen: a page singleton,
												    so it slides between sections. */}
												{active && (
													<motion.span
														layoutId="studio-rail-thumb"
														transition={thumbSpring}
														className="absolute inset-0 rounded-xl bg-primary/10"
													/>
												)}
												<Icon
													size={20}
													weight={active ? "fill" : "regular"}
													className="relative shrink-0"
												/>
												<span className="relative truncate">{t(key)}</span>
												{badgeKey && (
													<span
														className={clsx(
															"relative ml-auto shrink-0 rounded-pill px-2 py-0.5 font-sans text-[calc(10.5px*var(--ws-fs))] font-semibold uppercase tracking-[0.04em]",
															active
																? "bg-primary/10 glass-ink-dim"
																: "bg-primary/5 glass-ink-dim",
														)}
													>
														{t(badgeKey)}
													</span>
												)}
											</Link>
										);
									})}
								</div>
							</div>
						))}
					</nav>

					{/* identity */}
					{mounted && user && (
					<motion.div {...reveal()} className="rounded-2xl bg-surface p-3">
						<div className="flex items-center gap-2.5">
							{/* No guard: SafeAvatar owns the missing-picture case, and
							    hiding the circle left the name floating alone. */}
							<span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-pill bg-raised">
								<SafeAvatar src={user.avatar} className="object-cover" eager />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] font-medium glass-ink">
									{[user?.firstName, user?.lastName]
										.filter(Boolean)
										.join(" ") ||
										(user?.username ? `@${user.username}` : "")}
								</span>
								<span className="mt-1 inline-flex rounded-pill bg-primary/5 px-2 py-px font-sans text-[calc(10.5px*var(--ws-fs))] font-semibold uppercase tracking-[0.04em] text-gold">
									{t("studio.creatorBadge")}
								</span>
							</span>
						</div>
					</motion.div>
					)}
				</motion.aside>

				{/* ── main ─────────────────────────────────────────────────── */}
				<div className="flex min-w-0 flex-1 flex-col">
					{/* Mobile bar: back + title + section chips. */}
					<motion.header
						layoutRoot
						data-ws-float=""
						className="sticky top-0 z-sticky border-b border-hairline bg-page px-4 pb-3 pt-safe md:hidden"
					>
						{/* X's phone header (owner 2026-12-06, X exactly): the
						    Studio is not a tab, so X's back arrow (one level up
						    from a post's stats, else to the feed) and the
						    section's name centred, 53px. */}
						<PhoneBar
							className="-mx-4"
							back={backHref}
							title={sectionTitle}
						/>
						{/* layoutScroll: the row scrolls sideways, and the sliding fill
						    has to account for that offset. */}
						<motion.div
							layoutScroll
							className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none]"
						>
							{allItems.map(({ href, key, Icon }) => (
								<Link
									key={href}
									href={href}
									className={clsx(
										"relative flex h-9 shrink-0 items-center gap-1.5 rounded-pill px-3.5 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium transition-colors",
										isActive(href)
											? "text-brand-on"
											: "bg-primary/5 glass-ink-dim",
									)}
								>
									{isActive(href) && (
										<motion.span
											layoutId="studio-chip-thumb"
											transition={thumbSpring}
											className="absolute inset-0 rounded-pill bg-brand"
										/>
									)}
									<Icon
										size={15}
										weight={isActive(href) ? "fill" : "regular"}
										className="relative shrink-0"
									/>
									<span className="relative">{t(key)}</span>
								</Link>
							))}
						</motion.div>
					</motion.header>

					{/* Desktop (owner 2026-12-06, X's desktop header): a solid
					    53px sticky bar with the section's name centred; the
					    back arrow only on a post's stats (the rail carries the
					    way back to the feed). Pages no longer repeat the name. */}
					<header className="sticky top-0 z-sticky hidden h-[53px] shrink-0 items-center bg-page px-4 md:flex md:px-10">
						{isDetail && (
							<Link
								href="/studio/posts"
								aria-label={t("studio.back")}
								title={t("studio.back")}
								className="-ml-2 flex size-9 items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/10"
							>
								<ArrowLeft size={20} weight="bold" />
							</Link>
						)}
						<h1 className="pointer-events-none absolute left-1/2 top-1/2 max-w-[calc(100%-176px)] -translate-x-1/2 -translate-y-1/2 truncate font-display text-[calc(17px*var(--ws-fs))] font-bold text-primary">
							{sectionTitle}
						</h1>
					</header>

					<main className="flex-1 px-4 pb-10 pt-4 md:px-10 md:pt-3">
						<div className="mx-auto w-full max-w-[1200px] animate-rise">
							{children}
						</div>
					</main>
				</div>
			</div>
		</div>
	);
}
