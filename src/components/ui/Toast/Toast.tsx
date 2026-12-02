"use client";

import type { Ref } from "react";
import { motion } from "framer-motion";
// 03-icons: `check`, `x`, `bell` are in-set. `alert-triangle` is a justified
// deviation — the standardized set has no warning glyph.
import { X, Check, Bell, AlertTriangle } from "@/components/ui/icons";
import { menuStagger, snappySpring, staggerPop } from "@/lib/motion-presets";
import type { Toast, ToastPosition } from "./ToastContext";

interface ToastProps {
	toast: Toast;
	removeToast: (id: string) => void;
	/** AnimatePresence (popLayout) measures the pill through this. */
	ref?: Ref<HTMLOutputElement>;
}

// A toast unfolds from the screen corner it is pinned to, so the six
// positions map straight onto the menu preset's origins.
const ORIGIN: Record<ToastPosition, Parameters<typeof menuStagger>[0]> = {
	"top-left": "top-left",
	"top-center": "top",
	"top-right": "top-right",
	"bottom-left": "bottom-left",
	"bottom-center": "bottom",
	"bottom-right": "bottom-right",
};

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
const icons = {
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

export const ToastItem = ({ toast, removeToast, ref }: ToastProps) => {
	// No timer and no visible flag any more: the container's AnimatePresence
	// plays the exit for EVERY removal. The old hand-rolled fade only ran for
	// a click; the 4s auto-dismiss pulled the toast from state directly and
	// it simply vanished.
	const handleDismiss = () => removeToast(toast.id);

	// Danger interrupts; everything else is polite.
	const isDanger = toast.type === "error";

	return (
		<motion.output
			ref={ref}
			// Position only: when a neighbour leaves, the rest glide into the
			// gap instead of jumping. A spring, because a second toast can
			// leave while the first reflow is still in flight.
			layout="position"
			{...menuStagger(ORIGIN[toast.position ?? "bottom-right"])}
			transition={{ layout: snappySpring }}
			className={
				// min-w-0 on phones (the container stretches it full-width);
				// the 280px floor only applies once there's room for it.
				// The island shape (owner pick 2026-10-12, "Toasts · islands"),
				// drawn as the WorldStreet DS floating status pill: the page
				// ground at partial alpha under a strong blur (blur at the
				// usage site, one blur per stack), a hairline rim and the DS
				// pop shadow. 56px tall, 20px leading / 12px trailing inset.
				"flex items-center gap-3 pl-5 pr-2 py-3 min-h-14 w-full sm:w-auto sm:min-w-[300px] max-w-full sm:max-w-[416px] rounded-3xl bg-page/70 ring-1 ring-inset ring-hairline shadow-pop backdrop-blur-2xl backdrop-saturate-150 pointer-events-auto cursor-pointer"
			}
			onClick={handleDismiss}
			role={isDanger ? "alert" : "status"}
			aria-live={isDanger ? "assertive" : "polite"}
		>
			<p className="flex-1 min-w-0 font-sans text-[calc(15px*var(--ws-fs))] font-medium leading-snug text-primary break-words">
				{toast.message}
			</p>
			{/* The indicator lands a beat after the pill, with the small-glyph
			    overshoot: it is 24px, the pill itself never bounces. */}
			<motion.span variants={staggerPop} className="shrink-0">
				{icons[toast.type]}
			</motion.span>
			<button
				type="button"
				aria-label="Dismiss notification"
				onClick={(e) => {
					e.stopPropagation();
					handleDismiss();
				}}
				className="shrink-0 flex h-10 w-10 -my-2 items-center justify-center rounded-pill text-subtle hover:bg-primary/5 hover:text-primary transition-colors cursor-pointer"
			>
				<X className="w-[13px] h-[13px]" />
			</button>
		</motion.output>
	);
};
