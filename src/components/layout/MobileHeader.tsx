"use client";

import clsx from "clsx";
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, List } from "@phosphor-icons/react";
import { userAtom } from "@/store/user.atom";
import { premiumOpenAtom } from "@/store/ui.atom";
import {
	mobileDrawerOpenAtom,
	mobileHeaderBackAtom,
	mobileHeaderClaimsAtom,
	mobileHeaderSlotsAtom,
} from "@/store/mobileHeader.atom";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { useT } from "@/i18n/client";

/**
 * The phone header (owner 2026-12-05, after X's iOS app): "the profile image
 * on the left never changes"; the centre and the right are the page's. One
 * compact 56px row, phones only (below md); desktop headers are untouched.
 *
 * API:
 * - `<MobileHeader title="Notifications" right={<HeaderIconLink …/>} />` in
 *   any page under MainShell: portals into the global bar's slots and hides
 *   Home's default (helmet + Subscribe) while it is mounted. `center`
 *   replaces the title (Explore's search). Renders nothing in place.
 * - `<PhoneBar …/>` is the same row drawn inline, for the pages with their
 *   own shell (Messages, Business, Studio). Its avatar opens the same drawer
 *   (MobileNavigation mounted there with `bar={false}`).
 * - `PHONE_FIELD` / `PHONE_FIELD_ICON`: the compact phone search field
 *   (40px, 16px type so iOS never zooms, 18px glyph, 14px in).
 */

/** The constant left: your picture, which opens the drawer. */
export function PhoneAvatarButton() {
	const user = useAtomValue(userAtom);
	const setOpen = useSetAtom(mobileDrawerOpenAtom);
	return (
		<button
			type="button"
			onClick={() => setOpen(true)}
			aria-label="Open navigation menu"
			className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-pill bg-raised transition-opacity active:opacity-80"
		>
			{user?.avatar ? (
				<SafeAvatar src={user.avatar} className="object-cover" alt="" />
			) : (
				<span className="flex size-full items-center justify-center text-primary">
					<List size={18} />
				</span>
			)}
		</button>
	);
}

/** X's sub-page left: a bare back arrow (20px glyph, 36px target). Pops
 *  history when there is some, else goes to `fallback`. */
export function PhoneBackButton({ fallback = "/" }: { fallback?: string }) {
	const router = useRouter();
	return (
		<button
			type="button"
			onClick={() => {
				if (typeof window !== "undefined" && window.history.length > 1) router.back();
				else router.push(fallback);
			}}
			aria-label="Back"
			className="-ml-1.5 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/10 active:bg-primary/10"
		>
			<ArrowLeft size={20} weight="bold" />
		</button>
	);
}

/** The left of the phone bar: the avatar on the five tab pages, the back
 *  arrow everywhere else (owner 2026-12-06, X exactly). */
export function PhoneLeft({ back }: { back?: string | null }) {
	return back ? <PhoneBackButton fallback={back} /> : <PhoneAvatarButton />;
}

/** A centred page title: 17px 700, centred on the SCREEN (absolute in the
 *  row), so a wider right cluster never pushes it off centre. */
export function PhoneTitle({
	children,
	align = "center",
	subtitle,
}: {
	children: ReactNode;
	align?: "center" | "start";
	/** A second line under the title (X's profile: "740 posts"). */
	subtitle?: ReactNode;
}) {
	const title = (
		<span className="block truncate font-display text-[calc(17px*var(--ws-fs))] font-bold leading-tight text-primary">
			{children}
		</span>
	);
	return (
		<span
			className={clsx(
				"flex flex-col",
				align === "center"
					? "pointer-events-none absolute left-1/2 top-1/2 max-w-[calc(100%-176px)] -translate-x-1/2 -translate-y-1/2 items-center text-center"
					: "min-w-0",
			)}
		>
			{title}
			{subtitle != null && (
				<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted tabular-nums">
					{subtitle}
				</span>
			)}
		</span>
	);
}

/** X's Subscribe: a neutral outlined pill, 32px, 14px 600. Opens Premium. */
export function SubscribeButton() {
	const t = useT();
	const setPremiumOpen = useSetAtom(premiumOpenAtom);
	return (
		<button
			type="button"
			onClick={() => setPremiumOpen(true)}
			className="flex h-8 shrink-0 cursor-pointer items-center rounded-pill border border-primary/25 px-3.5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary transition-colors active:bg-primary/10"
		>
			{t("header.subscribe")}
		</button>
	);
}

/** A bare header action: 36px target, 20px glyph, no ring (X's icons). */
const HEADER_ICON_BASE =
	"relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-pill transition-colors";
export const HEADER_ICON = `${HEADER_ICON_BASE} text-primary active:bg-primary/10`;
/** The page's one create action (New space, New message): a 32px brand disc. */
export const HEADER_ICON_BRAND =
	"relative mx-0.5 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-brand text-brand-on transition-colors active:bg-brand-active";

export function HeaderIconLink({
	href,
	label,
	children,
}: {
	href: string;
	label: string;
	children: ReactNode;
}) {
	return (
		<Link href={href} aria-label={label} title={label} className={HEADER_ICON}>
			{children}
		</Link>
	);
}

export function HeaderIconButton({
	onClick,
	label,
	children,
	className,
	tone = "plain",
	disabled,
	...rest
}: {
	disabled?: boolean;
	onClick: () => void;
	label: string;
	children: ReactNode;
	className?: string;
	tone?: "plain" | "brand";
	"aria-expanded"?: boolean;
	"aria-haspopup"?: "menu" | "dialog" | true;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={label}
			title={label}
			disabled={disabled}
			className={clsx(
				tone === "brand" ? HEADER_ICON_BRAND : HEADER_ICON,
				"disabled:cursor-default disabled:opacity-40",
				className,
			)}
			{...rest}
		>
			{children}
		</button>
	);
}

/** The compact phone search field (owner 2026-12-05: "the input fields of
 *  each page ... on mobile are all too big"). Pair with PHONE_FIELD_ICON. */
export const PHONE_FIELD =
	"h-10 w-full rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-10 pr-3.5 font-sans text-base text-primary outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)]";
export const PHONE_FIELD_ICON =
	"pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted";

/** The row itself: avatar (or back), centre, right. 53px, X's height. */
export function PhoneBar({
	title,
	subtitle,
	titleAlign = "center",
	center,
	right,
	back,
	className,
}: {
	title?: ReactNode;
	subtitle?: ReactNode;
	titleAlign?: "center" | "start";
	center?: ReactNode;
	right?: ReactNode;
	/** Fallback href: shows X's back arrow instead of the avatar. */
	back?: string;
	className?: string;
}) {
	return (
		<div
			className={clsx(
				"relative flex h-[53px] items-center gap-3 px-4 md:hidden",
				className,
			)}
		>
			<PhoneLeft back={back} />
			<div className="flex min-w-0 flex-1 items-center">
				{center ??
					(title != null && (
						<PhoneTitle align={titleAlign} subtitle={subtitle}>
							{title}
						</PhoneTitle>
					))}
			</div>
			{right && <div className="flex shrink-0 items-center gap-1">{right}</div>}
		</div>
	);
}

/**
 * Claim the global phone bar from a page under MainShell. Renders nothing
 * where it is placed; its content is portalled into the bar.
 */
export function MobileHeader({
	title,
	subtitle,
	titleAlign = "center",
	center,
	right,
	back,
}: {
	title?: ReactNode;
	subtitle?: ReactNode;
	titleAlign?: "center" | "start";
	center?: ReactNode;
	right?: ReactNode;
	/** Fallback href: X's back arrow replaces the avatar (every page that is
	 *  not one of the five tabs). */
	back?: string;
}) {
	const slots = useAtomValue(mobileHeaderSlotsAtom);
	const setClaims = useSetAtom(mobileHeaderClaimsAtom);
	const setBack = useSetAtom(mobileHeaderBackAtom);
	// Layout effect: the default helmet must never paint for a frame over a
	// page that owns the bar.
	useLayoutEffect(() => {
		setClaims((n) => n + 1);
		return () => setClaims((n) => Math.max(0, n - 1));
	}, [setClaims]);
	useLayoutEffect(() => {
		if (!back) return;
		setBack(back);
		return () => setBack((b) => (b === back ? null : b));
	}, [back, setBack]);

	const mid =
		center ??
		(title != null ? (
			<PhoneTitle align={titleAlign} subtitle={subtitle}>
				{title}
			</PhoneTitle>
		) : null);
	return (
		<>
			{slots.center && mid && createPortal(mid, slots.center)}
			{slots.right && right && createPortal(right, slots.right)}
		</>
	);
}
