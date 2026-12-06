"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MonitorDown, Share, SquarePlus } from "@/components/ui/icons";
import { collapse } from "@/lib/motion-presets";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";

/**
 * "Install the app" — the one place the PWA offers itself.
 *
 * Three states: already installed (render nothing), a real deferred prompt in
 * hand (Chrome family: fire it), or iOS (no prompt API exists, so the row
 * expands into the two Share-sheet steps instead of pretending).
 */
export function InstallAppRow() {
	const { canPrompt, isIOS, isStandalone, promptInstall } = useInstallPrompt();
	const [showIOSSteps, setShowIOSSteps] = useState(false);

	if (isStandalone || (!canPrompt && !isIOS)) return null;

	return (
		<div className="flex flex-col border-b border-t border-hairline">
			{/* An Inspector row whose whole width is the button. */}
			<button
				type="button"
				onClick={() => {
					if (canPrompt) void promptInstall();
					else setShowIOSSteps((v) => !v);
				}}
				className="group grid min-h-[56px] w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5 text-left"
			>
				<span className="font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary">
					Install the app
				</span>
				<span className="col-start-1 row-start-2 pt-0.5 font-sans text-[calc(13px*var(--ws-fs))] leading-snug text-muted">
					WorldSpace on your home screen, with its own icon and badge
				</span>
				<span className="col-start-2 row-span-2 row-start-1 flex h-10 items-center gap-2 rounded-pill border border-hairline bg-primary/5 px-4 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-primary transition-colors group-hover:bg-primary/10">
					<MonitorDown className="h-4 w-4 text-muted" />
					Install
				</span>
			</button>

			{/* animate-rise is switched off once the app intro has played, so
			    this panel used to snap both ways. The wrapper carries the height;
			    the margins live inside it so they fold away too. */}
			<AnimatePresence initial={false}>
			{showIOSSteps && (
				<motion.div key="ios-steps" {...collapse} className="overflow-hidden">
				<div className="mb-3 flex flex-col gap-2.5 rounded-xl border border-hairline bg-primary/5 px-4 py-3">
					<span className="flex items-center gap-2 font-sans text-[calc(13.5px*var(--ws-fs))] text-primary">
						<Share className="h-4 w-4 shrink-0 text-muted" />
						1. Tap the Share button in Safari
					</span>
					<span className="flex items-center gap-2 font-sans text-[calc(13.5px*var(--ws-fs))] text-primary">
						<SquarePlus className="h-4 w-4 shrink-0 text-muted" />
						2. Choose "Add to Home Screen"
					</span>
				</div>
				</motion.div>
			)}
			</AnimatePresence>
		</div>
	);
}
