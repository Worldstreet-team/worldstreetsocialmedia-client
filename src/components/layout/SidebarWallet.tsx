"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Eye, EyeSlash, Plus } from "@phosphor-icons/react";
import { getWalletBalanceAction, type WalletBalances } from "@/lib/wallet.actions";
import { useT } from "@/i18n/client";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { motionReduced, useMotionReduced } from "@/lib/motion";
import { BALANCE_BLUR, COUNT_UP, easeOutQuart, reveal } from "@/lib/motion-presets";

/** Always two decimals: a balance that renders "$8" reads as an estimate. */
const money = (minor: number) =>
	new Intl.NumberFormat(undefined, {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(minor / 100);

/**
 * The balance as shown: the real value, except that a rise while the card
 * is mounted counts up to it (prototype port, owner 2026-12-03: 1.1s on an
 * ease-out quart). Never on first render, never down (a spend just lands),
 * and instant under reduced motion (either trigger).
 */
function useCountUp(value: number | null) {
	const [shown, setShown] = useState(value ?? 0);
	const last = useRef(value);
	const raf = useRef(0);

	// Layout effect: the landing value is set before paint, so the card never
	// shows a frame of the old number.
	useLayoutEffect(() => {
		if (value === null) return;
		const from = last.current;
		last.current = value;
		// The first real value (the fetch landing) is the first render of the
		// number: it lands as it is.
		if (from === null || value <= from || motionReduced()) {
			cancelAnimationFrame(raf.current);
			setShown(value);
			return;
		}
		const start = performance.now();
		const tick = (now: number) => {
			const k = Math.min(1, (now - start) / COUNT_UP.ms);
			setShown(Math.round(from + (value - from) * easeOutQuart(k)));
			if (k < 1) raf.current = requestAnimationFrame(tick);
		};
		raf.current = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf.current);
	}, [value]);

	return shown;
}

/**
 * The wallet on the right rail and in the phone drawer, as one DS card
 * (WorldStreet redesign): the label, the balance, and Top up. It
 * renders nothing when the wallet is unreachable, because a wrong balance
 * is worse than none. USD only (owner ruling 2026-08-28): a naira line
 * under it read as a second wallet.
 *
 * The eye beside the label blurs the amount in place (prototype port, owner
 * 2026-12-03): 10px over 0.35s, the number keeps its box so nothing jumps.
 * Kept on the account as `prefs.advanced.hideBalance`, so a balance hidden
 * on one device stays hidden on the next.
 */
export function SidebarWallet() {
	const t = useT();
	const { prefs, setPrefs } = usePreferences();
	const hidden = prefs.advanced.hideBalance;
	const reduced = useMotionReduced();
	const [balances, setBalances] = useState<WalletBalances | null>(null);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void getWalletBalanceAction().then((res) => {
			if (cancelled) return;
			if (res.available && res.balances) setBalances(res.balances);
			setReady(true);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const shown = useCountUp(balances ? balances.USD.availableMinor : null);

	if (!ready || !balances) return null;

	return (
		<motion.div {...reveal()} className="ws-card flex items-end justify-between gap-4 px-5 py-4">
			<div className="flex min-w-0 flex-col gap-0.5">
				<span className="flex items-center gap-1">
					<span className="font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted">
						{t("wallet.title")}
					</span>
					<button
						type="button"
						aria-pressed={hidden}
						aria-label={t("wallet.hideBalance")}
						onClick={() => setPrefs({ advanced: { hideBalance: !hidden } })}
						// A 32px target around a 15px glyph, pulled into the label's
						// line so the row does not grow.
						className="-my-2 flex size-8 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
					>
						{hidden ? <EyeSlash size={15} /> : <Eye size={15} />}
					</button>
				</span>
				<a
					href="https://worldstreetgold.com/welcome"
					target="_blank"
					rel="noopener noreferrer"
					aria-label={hidden ? t("wallet.title") : undefined}
					className="no-underline!"
				>
					<span
						aria-hidden={hidden || undefined}
						className="block font-display text-[calc(24px*var(--ws-fs))] font-medium leading-tight tracking-[-0.02em] tabular-nums text-primary"
						style={{
							filter: hidden ? `blur(${BALANCE_BLUR.px}px)` : "blur(0px)",
							transition: reduced
								? "none"
								: `filter ${BALANCE_BLUR.duration}s var(--ws-ease)`,
							userSelect: hidden ? "none" : undefined,
						}}
					>
						{money(shown)}
					</span>
				</a>
			</div>
			<a
				href="https://worldstreetgold.com/welcome"
				target="_blank"
				rel="noopener noreferrer"
				className="mb-0.5 inline-flex no-underline! h-9 shrink-0 items-center gap-1.5 rounded-pill bg-primary/10 px-4 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/15"
			>
				<Plus size={14} weight="bold" />
				{t("wallet.topUp")}
			</a>
		</motion.div>
	);
}
