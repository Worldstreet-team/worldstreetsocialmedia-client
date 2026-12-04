"use client";

import { AnimatePresence, motion } from "framer-motion";
import { press } from "@/lib/motion-presets";
import ConfirmModalPortal from "./ConfirmModalPortal";
import { OverlayPanel, OverlayScrim, useOverlayDismiss } from "./Overlay";

interface ConfirmModalProps {
	isOpen: boolean;
	onClose: () => void;
	onConfirm: () => void;
	title: string;
	message: string;
	confirmText?: string;
	cancelText?: string;
	isDestructive?: boolean;
}

/**
 * The confirm dialog, on the standard overlay grammar: `OverlayScrim` +
 * the centred `OverlayPanel`, capped narrow because a confirm is a sentence
 * and two buttons, not a plate. WorldStreet DS: title 20 semibold, body 15
 * muted, 48px pill buttons side by side. Cancel is the DS secondary (raised
 * fill, hairline rim); a destructive confirm is the DS destructive (red fill,
 * white label); a neutral confirm is the dialog's one gold primary.
 *
 * No `OverlayHeader`: the choice IS the dismissal, so there is no close chip
 * to standardise — Cancel and the scrim are the two ways out.
 */
export default function ConfirmModal({
	isOpen,
	onClose,
	onConfirm,
	title,
	message,
	confirmText = "Confirm",
	cancelText = "Cancel",
	isDestructive = false,
}: ConfirmModalProps) {
	useOverlayDismiss(isOpen, onClose);

	return (
		<ConfirmModalPortal>
			<AnimatePresence>
				{isOpen && (
					<OverlayScrim key="confirm-scrim" onClose={onClose} label={cancelText} />
				)}
				{isOpen && (
					<OverlayPanel
						key="confirm-panel"
						variant="center"
						ground="solid"
						label={title}
						className="max-w-[420px]"
					
					role={isDestructive ? "alertdialog" : "dialog"}>
						<div className="p-6">
							<h3 className="mb-2 font-display text-[calc(17px*var(--ws-fs))] font-semibold md:text-[calc(20px*var(--ws-fs))] leading-tight tracking-[-0.01em] text-primary">
								{title}
							</h3>
							<p className="font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted">
								{message}
							</p>
						</div>
						<div className="flex flex-row gap-3 p-6 pt-0">
							<motion.button
								type="button"
								onClick={onClose}
								{...press}
								className="flex-1 h-12 cursor-pointer rounded-pill bg-raised font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-chip hover:ring-primary/20"
							>
								{cancelText}
							</motion.button>
							<motion.button
								type="button"
								onClick={() => {
									onConfirm();
									onClose();
								}}
								{...press}
								className={`flex-1 h-12 cursor-pointer rounded-pill font-sans text-[calc(15px*var(--ws-fs))] font-medium transition-[background-color,box-shadow,filter] ${
									isDestructive
										? // White on red in both themes, like the unread badge:
											// the fill does not change with the theme.
											"bg-danger text-white hover:brightness-110"
										: "bg-brand text-brand-on hover:bg-brand-active hover:glow-cta"
								}`}
							>
								{confirmText}
							</motion.button>
						</div>
					</OverlayPanel>
				)}
			</AnimatePresence>
		</ConfirmModalPortal>
	);
}
