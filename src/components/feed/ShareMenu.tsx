"use client";

import {
	FacebookLogo as PhFacebookLogo,
	Link as PhLink,
	TelegramLogo as PhTelegramLogo,
	WhatsappLogo as PhWhatsappLogo,
	XLogo as PhXLogo,
} from "@phosphor-icons/react";
import { motion, useIsPresent } from "framer-motion";
import { useRef } from "react";
import { inFlowSideClass, useInFlowSide } from "@/lib/dropdown-place";
import { menuStagger, staggerItem } from "@/lib/motion-presets";

/**
 * Sharing a post off-platform (owner 2026-09-03: "not just copy").
 *
 * `sharePost` prefers the OS share sheet — on phones that is every app the
 * person has, which beats any menu we could draw. Where the API is missing
 * (desktop Chrome/Firefox), the caller opens `ShareMenu`: the big four via
 * their share intents, plus copy. A dismissed native sheet (AbortError) is
 * a choice, not an error — no toast, no fallback.
 */
export async function sharePost({
	url,
	text,
}: {
	url: string;
	text?: string;
}): Promise<"shared" | "unsupported"> {
	if (typeof navigator !== "undefined" && "share" in navigator) {
		try {
			await navigator.share({ url, text: text || undefined });
			return "shared";
		} catch (err) {
			if ((err as DOMException)?.name === "AbortError") return "shared";
			// NotAllowedError etc — fall through to the menu.
			return "unsupported";
		}
	}
	return "unsupported";
}

/** Shared with the profile sheet, so the two share surfaces cannot drift. */
export const SHARE_TARGETS = [
	{
		key: "x",
		label: "X",
		Icon: PhXLogo,
		href: (url: string, text: string) =>
			`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
	},
	{
		key: "whatsapp",
		label: "WhatsApp",
		Icon: PhWhatsappLogo,
		href: (url: string, text: string) =>
			`https://wa.me/?text=${encodeURIComponent(text ? `${text} ${url}` : url)}`,
	},
	{
		key: "telegram",
		label: "Telegram",
		Icon: PhTelegramLogo,
		href: (url: string, text: string) =>
			`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
	},
	{
		key: "facebook",
		label: "Facebook",
		Icon: PhFacebookLogo,
		href: (url: string) =>
			`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
	},
];

export function ShareMenu({
	url,
	text,
	onCopy,
	onClose,
}: {
	url: string;
	text?: string;
	onCopy: () => void;
	onClose: () => void;
}) {
	const shareText = (text ?? "").trim().slice(0, 120);
	// While the menu plays its exit it is still mounted, and so was this
	// full-screen catcher: it ate one click for 120ms after every close.
	const present = useIsPresent();
	// Under the button when it fits, over it when it does not, nudged inside
	// the screen edge (owner 2026-12-05). It used to always open upward.
	const panelRef = useRef<HTMLDivElement>(null);
	// Follows the scroll: flips when its side stops fitting, closes when the
	// button scrolls out of view.
	const { side, shift, maxHeight } = useInFlowSide(true, panelRef, { onGone: onClose });
	const stagger = menuStagger(side === "below" ? "top-right" : "bottom-right");
	return (
		<>
			{/* Click-away catcher, no dim: a popover is not a modal. */}
			<button
				type="button"
				aria-hidden
				tabIndex={-1}
				onClick={(e) => {
					e.stopPropagation();
					onClose();
				}}
				className={`fixed inset-0 z-dropdown cursor-default ${present ? "" : "pointer-events-none"}`}
			/>
			{/* Unfolds from the share button's corner. animate-rise is switched
			    off once the intro has played, so this used to snap open. The exit
			    only plays if the caller mounts it inside AnimatePresence. */}
			<motion.div
				ref={panelRef}
				{...stagger}
				style={{
					...stagger.style,
					translate: shift ? `${shift}px 0` : undefined,
					maxHeight,
					overflowY: maxHeight ? "auto" : undefined,
				}}
				role="menu"
				aria-label="Share this post"
				className={`absolute right-0 z-dropdown w-52 overflow-hidden rounded-xl bg-surface p-1.5 shadow-pop ${inFlowSideClass(side)}`}
				onClick={(e) => e.stopPropagation()}
			>
				{SHARE_TARGETS.map((tgt) => (
					<motion.a
						key={tgt.key}
						variants={staggerItem}
						role="menuitem"
						href={tgt.href(url, shareText)}
						target="_blank"
						rel="noopener noreferrer"
						onClick={onClose}
						className="flex h-10 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
					>
						<tgt.Icon size={18} weight="fill" className="shrink-0 text-muted" />
						{tgt.label}
					</motion.a>
				))}
				<div aria-hidden className="mx-2 my-1.5 border-t border-hairline" />
				<motion.button
					variants={staggerItem}
					type="button"
					role="menuitem"
					onClick={() => {
						onCopy();
						onClose();
					}}
					className="flex h-10 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
				>
					<PhLink size={18} className="shrink-0 text-muted" />
					Copy link
				</motion.button>
			</motion.div>
		</>
	);
}
