"use client";

import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import type { ReactNode, Ref } from "react";
// 03-icons: `check`, `x`, `bell` are in-set. `alert-triangle` is a justified
// deviation — the standardized set has no warning glyph.
import { AlertTriangle, Bell, Check, X } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { pulse } from "@/lib/motion-presets";
import type { PulseEntry, ToastType } from "./ToastContext";

/*
 * Tone -> token: success = status/success, error = status/danger,
 * warning = status/warning, info = the neutral ink (the spec's neutral bell).
 */
/**
 * WorldStreet DS toast (Figma "Toast", 2026-12): one neutral surface, the
 * meaning lives in the TRAILING indicator, a 24px solid disc in the tone
 * colour with the glyph in contrasting ink. Dark ink (`text-brand-on`, the
 * same near-black in both themes) on the bright fills; white on red, like
 * the unread badge, because the red does not change with the theme.
 */
const icons: Record<ToastType, ReactNode> = {
	success: (
		<span className="flex h-6 w-6 items-center justify-center rounded-pill bg-success">
			<Check className="h-[13px] w-[13px] text-brand-on" strokeWidth={2.6} />
		</span>
	),
	error: (
		<span className="flex h-6 w-6 items-center justify-center rounded-pill bg-danger">
			<X className="h-[13px] w-[13px] text-white" strokeWidth={2.6} />
		</span>
	),
	warning: (
		<span className="flex h-6 w-6 items-center justify-center rounded-pill bg-warning">
			<AlertTriangle className="h-[13px] w-[13px] text-brand-on" strokeWidth={2.4} />
		</span>
	),
	info: (
		<span className="flex h-6 w-6 items-center justify-center rounded-pill bg-primary/20">
			<Bell className="h-[13px] w-[13px] text-primary" strokeWidth={2.2} />
		</span>
	),
};

interface PulsePillProps {
	entry: PulseEntry;
	onDismiss: (key: string) => void;
	/** Hover or focus inside the pill holds its countdown. */
	onHold: (held: boolean) => void;
	pillRef?: Ref<HTMLDivElement>;
}

/** Pill radius as a number: framer corrects a style radius while it
 *  morphs the size (a class radius would stretch). DS `rounded-3xl`. */
const PILL_RADIUS = 30;
/** The expanded card, DS `rounded-2xl`. */
const CARD_RADIUS = 20;

const SENTENCE =
	"font-sans text-[calc(14px*var(--ws-fs))] font-medium leading-snug text-primary break-words";

/**
 * The Pulse (owner 2026-12-03, prototype port): the one feedback pill.
 * Visual is the DS toast pill (solid surface, hairline rim, pop shadow,
 * tone disc on the right); the motion is the prototype's bead drop, size
 * morph and drain (`pulse` in motion-presets). The outer shell plays the
 * enter and exit; the inner pill carries `layout`, so the two transforms
 * never fight; the words cross-fade inside it, keyed by message.
 *
 * Replaces the per-toast `ToastItem`, the floating corner stacks and the
 * glass island (the 2026-10-12 "Toasts · islands" pick): the pill is solid
 * now, like the Figma toast, because it sits over the column's content.
 */
export const PulsePill = ({ entry, onDismiss, onHold, pillRef }: PulsePillProps) => {
	const t = useT();
	const reduce = useReducedMotionConfig() ?? false;
	const shell = reduce ? pulse.fade : pulse.shell;
	const content = reduce ? pulse.fade : pulse.content;

	const actions = (entry.actions ?? []).slice(0, 2);
	const dismiss = () => onDismiss(entry.key);
	const trailing =
		actions.length > 0 || Boolean(entry.tone) || (entry.dismissible && !entry.hideClose);

	const body = (
		<>
			{entry.lead && <span className="flex shrink-0 items-center">{entry.lead}</span>}
			<span className={`min-w-0 flex-1 ${SENTENCE}`}>{entry.content ?? entry.text}</span>
		</>
	);

	return (
		<motion.div
			initial={shell.initial}
			animate={shell.animate}
			exit={shell.exit}
			style={reduce ? undefined : pulse.shell.style}
			className="pointer-events-auto flex max-w-full justify-center sm:max-w-[480px]"
		>
			<motion.div
				ref={pillRef}
				layout={!reduce}
				transition={{ layout: pulse.resize }}
				style={{ borderRadius: entry.card ? CARD_RADIUS : PILL_RADIUS }}
				className="relative max-w-full overflow-hidden bg-surface shadow-pop ring-1 ring-inset ring-hairline"
				onMouseEnter={() => onHold(true)}
				onMouseLeave={() => onHold(false)}
				onFocus={() => onHold(true)}
				onBlur={(e) => {
					if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHold(false);
				}}
			>
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.div
						key={entry.card ? `${entry.key}:card` : entry.key}
						layout={reduce ? false : "position"}
						initial={content.initial}
						animate={content.animate}
						exit={content.exit}
					>
						{entry.card ?? (
							<div
								// TYPE-SPEC Pulse (owner 2026-12-03, prototype port,
								// Round 3): the `.pulse` pill is min-height 40 with
								// padding 0 6 0 14; `.pc` adds 8px on the right, so a
								// pill with nothing trailing ends 14px in. Gap 9px.
								// From md up; a phone keeps HEAD's 48px Figma pill
								// (mobile first, owner 2026-12-04).
								className={`flex min-h-12 items-center gap-3 py-1 md:min-h-10 md:gap-[9px] md:py-0 md:pl-[14px] ${
									entry.lead ? "pl-1.5" : "pl-4"
								} ${trailing ? "pr-1.5" : "pr-4 md:pr-[14px]"}`}
							>
								{entry.onPress ? (
									<button
										type="button"
										onClick={entry.onPress}
										disabled={entry.busy}
										aria-busy={entry.busy}
										className="-my-1 flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 text-left md:my-0 md:min-h-10 md:gap-[9px] disabled:cursor-default"
									>
										{body}
									</button>
								) : (
									// A tap on the words dismisses, as the toast always
									// did. The keyboard has the dismiss button and Escape.
									// biome-ignore lint/a11y/noStaticElementInteractions: keyboard path is the dismiss button and Escape
									// biome-ignore lint/a11y/useKeyWithClickEvents: same
									<span
										className={`flex min-w-0 flex-1 items-center gap-3 md:gap-[9px] ${
											entry.dismissible ? "cursor-pointer" : ""
										}`}
										onClick={entry.dismissible ? dismiss : undefined}
									>
										{body}
									</span>
								)}
								{actions.map((a) => (
									// Prototype `.pbtn` (owner 2026-12-03, prototype port): a
									// 30px pill, the neutral wash, or gold for the one primary
									// ("Align back"). The button itself stays 40px tall so the
									// hit target never shrinks to the drawn pill.
									<button
										key={a.label}
										type="button"
										disabled={a.disabled}
										onClick={() => {
											a.onClick();
											// An action answers the message, unless it answers
											// it in place ("Align back" turns into "Aligned").
											if (!a.keepOpen) dismiss();
										}}
										className="group flex h-10 shrink-0 cursor-pointer items-center disabled:cursor-default"
									>
										<span
											className={`flex h-[30px] items-center gap-1 rounded-pill px-3 font-sans text-[calc(13px*var(--ws-fs))] font-semibold transition-colors ${
												a.primary
													? "bg-brand text-brand-on group-hover:bg-brand-active"
													: "bg-primary/5 text-primary group-hover:bg-primary/10 group-disabled:group-hover:bg-primary/5"
											}`}
										>
											{a.icon}
											{a.label}
										</span>
									</button>
								))}
								{entry.tone && <span className="shrink-0">{icons[entry.tone]}</span>}
								{entry.dismissible && !entry.hideClose && (
									<button
										type="button"
										aria-label={t("pulse.dismiss")}
										onClick={dismiss}
										className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-subtle transition-colors hover:bg-primary/5 hover:text-primary"
									>
										<X className="h-[13px] w-[13px]" />
									</button>
								)}
							</div>
						)}
					</motion.div>
				</AnimatePresence>
			</motion.div>
		</motion.div>
	);
};
