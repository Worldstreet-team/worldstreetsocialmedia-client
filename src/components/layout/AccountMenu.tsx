"use client";

import { useClerk } from "@clerk/nextjs";
import { DotsThree, Moon, SignOut, Sun, UserCircle } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useAtomValue } from "jotai";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import { LanguageMenu } from "@/components/ui/LanguageMenu";
import { naturalHeight, pickSide, useDropFollow } from "@/lib/dropdown-place";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { useT } from "@/i18n/client";
import { staggerItem, staggerParent, swap } from "@/lib/motion-presets";
import { withThemeTransition } from "@/lib/theme-transition";
import { handleSignOut } from "@/lib/utils";
import { userAtom } from "@/store/user.atom";

type Anchor = { left?: number; right?: number; top?: number; bottom?: number; origin: string };

const ROW =
	"flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14.5px*var(--ws-fs))] font-medium transition-colors hover:bg-primary/5 cursor-pointer";

/**
 * The account menu: View profile, the theme switch, language and Log out.
 * The same menu the rail's account row always opened, now behind the top
 * bar's avatar (Figma Web Top Bar) and, on the routes without a top bar
 * (Messages, Business, The Space), behind the rail's account row.
 *
 * Portalled on the overlay grammar's `anchored` panel and measured from its
 * trigger: a bottom sheet on a phone, a card by the trigger on a desktop.
 */
export function AccountMenu({
	variant,
}: {
	/** `avatar`: the top bar's 36px face. `row`: the rail's account row.
	 *  `rail`: the collapsed rail's face. */
	variant: "avatar" | "row" | "rail";
}) {
	const t = useT();
	const user = useAtomValue(userAtom);
	const { signOut } = useClerk();
	const { resolvedTheme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const isLight = mounted && resolvedTheme === "light";

	const [open, setOpen] = useState(false);
	const [langOpen, setLangOpen] = useState(false);
	const close = useCallback(() => setOpen(false), []);
	useOverlayDismiss(open, close);
	useEffect(() => {
		if (!open) setLangOpen(false);
	}, [open]);

	const trigger = useRef<HTMLButtonElement | null>(null);
	const [anchor, setAnchor] = useState<Anchor | null>(null);
	// Re-placed on any scroll while open, closed if the trigger scrolls out
	// of view (owner 2026-12-05, lib/dropdown-place).
	const [follow, setFollow] = useState(0);
	useDropFollow(open, {
		trigger: () => trigger.current,
		onMove: () => setFollow((n) => n + 1),
		onGone: close,
	});
	// Layout effect: the anchor must land before the first paint.
	useLayoutEffect(() => {
		if (!open) return;
		const measure = () => {
			const r = trigger.current?.getBoundingClientRect();
			if (!r) return;
			// The panel's real height once it is in the document (the
			// estimate before), so the menu opens on the side with room
			// (owner 2026-12-05, lib/dropdown-place).
			const panelEl = user?.username
				? document.querySelector<HTMLElement>(
						`[role="dialog"][aria-label="@${CSS.escape(user.username)}"]`,
					)
				: null;
			const h = naturalHeight(panelEl, 380);
			if (variant === "avatar") {
				// Under the avatar, right edges aligned; over it when the
				// screen has no room below.
				const below = pickSide(r, h, 8) === "below";
				setAnchor({
					right: Math.round(window.innerWidth - r.right),
					...(below
						? { top: Math.round(r.bottom + 8) }
						: { bottom: Math.round(window.innerHeight - r.top + 8) }),
					origin: below ? "top right" : "bottom right",
				});
			} else if (variant === "rail") {
				setAnchor({
					left: Math.round(r.right + 8),
					bottom: Math.round(window.innerHeight - r.bottom),
					origin: "bottom left",
				});
			} else {
				// Over the account row at the foot of the sidebar; under it
				// if the row ever sits high with no room above.
				const above = pickSide(r, h, 8, "above") === "above";
				setAnchor({
					left: Math.round(r.left),
					...(above
						? { bottom: Math.round(window.innerHeight - r.top + 8) }
						: { top: Math.round(r.bottom + 8) }),
					origin: above ? "bottom left" : "top left",
				});
			}
		};
		measure();
		// Again once the portalled panel has mounted and has a height.
		const raf = requestAnimationFrame(measure);
		window.addEventListener("resize", measure);
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", measure);
		};
	}, [open, variant, user?.username, follow]);

	if (!user) return null;

	const name =
		[user.firstName, user.lastName].filter(Boolean).join(" ") || user.username;
	const profileHref = user.username ? `/profile/${user.username}` : "/profile";

	return (
		<>
			<ConfirmModalPortal>
				<AnimatePresence>
					{open && (
						<OverlayScrim
							key="account-scrim"
							onClose={close}
							dim={false}
							label={t("common.close")}
						/>
					)}
					{open && (
						<OverlayPanel
							key="account-panel"
							dragClose={close}
							variant="anchored"
							label={`@${user.username}`}
							// The measured anchor wins over the panel's own
							// under-the-trigger placement.
							className="sm:right-auto sm:bottom-auto sm:!w-[280px]"
							style={
								anchor
									? {
											...(window.innerWidth >= 640
												? {
														left: anchor.left,
														right: anchor.right,
														top: anchor.top,
														bottom: anchor.bottom,
													}
												: null),
											transformOrigin: anchor.origin,
										}
									: undefined
							}
						>
							<OverlayHeader
								title={`@${user.username}`}
								onClose={close}
								closeLabel={t("common.close")}
							/>
							<motion.div
								variants={staggerParent}
								initial="hidden"
								animate="show"
								className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-1.5 pb-[calc(6px+var(--ws-safe-bottom))]"
							>
								<motion.div variants={staggerItem}>
									<Link href={profileHref} onClick={close} className={clsx(ROW, "text-primary")}>
										<UserCircle size={18} />
										{t("nav.viewProfile")}
									</Link>
								</motion.div>
								<motion.button
									variants={staggerItem}
									type="button"
									onClick={(e) =>
										withThemeTransition(
											() => setTheme(isLight ? "dark" : "light"),
											e,
										)
									}
									className={clsx(ROW, "text-primary")}
								>
									{/* The glyph and its label trade places as one piece. */}
									<AnimatePresence mode="wait" initial={false}>
										<motion.span
											key={isLight ? "to-dark" : "to-light"}
											{...swap}
											className="flex items-center gap-3"
										>
											{isLight ? <Moon size={18} /> : <Sun size={18} />}
											{isLight ? t("nav.darkMode") : t("nav.lightMode")}
										</motion.span>
									</AnimatePresence>
								</motion.button>
								<motion.div variants={staggerItem}>
									<LanguageMenu
										expanded={langOpen}
										onToggle={() => setLangOpen((v) => !v)}
									/>
								</motion.div>
								<motion.div variants={staggerItem}>
									<div className="mx-1.5 my-1 border-t border-hairline" />
									<button
										type="button"
										className={clsx(ROW, "text-danger")}
										onClick={() => handleSignOut(signOut)}
									>
										<SignOut size={18} />
										{t("nav.logout")} @{user.username}
									</button>
								</motion.div>
							</motion.div>
						</OverlayPanel>
					)}
				</AnimatePresence>
			</ConfirmModalPortal>

			{variant === "row" ? (
				<button
					type="button"
					ref={trigger}
					onClick={() => setOpen((v) => !v)}
					aria-haspopup="dialog"
					aria-expanded={open}
					className="group flex w-full cursor-pointer items-center gap-2.5 rounded-[14px] p-2 text-left transition-colors hover:bg-primary/5"
				>
					<span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-pill">
						<SafeAvatar src={user.avatar} className="object-cover" alt={user.username || "User"} />
					</span>
					<span className="flex min-w-0 flex-1 flex-col">
						<span className="flex min-w-0 items-center gap-1">
							<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">
								{name}
							</span>
							<UserBadges
								isVerified={user.isVerified}
								verification={user.verification}
								badges={user.badges}
								size={13}
							/>
						</span>
						<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
							@{user.username}
						</span>
					</span>
					<DotsThree
						size={20}
						weight="bold"
						className="shrink-0 text-muted transition-colors group-hover:text-primary"
					/>
				</button>
			) : (
				<button
					type="button"
					ref={trigger}
					onClick={() => setOpen((v) => !v)}
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-label={`@${user.username}`}
					className={clsx(
						"relative flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-pill ring-1 ring-hairline transition-shadow hover:ring-primary/30",
						variant === "avatar" ? "h-9 w-9" : "h-10 w-10",
					)}
				>
					<SafeAvatar src={user.avatar} className="object-cover" alt="" />
				</button>
			)}
		</>
	);
}
