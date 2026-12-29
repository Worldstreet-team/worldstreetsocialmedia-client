"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Eye, EyeSlash, Plus, Wallet } from "@phosphor-icons/react";
import { getWalletBalanceAction, type WalletBalances } from "@/lib/wallet.actions";
import { useT } from "@/i18n/client";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { motionReduced, useMotionReduced } from "@/lib/motion";
import { BALANCE_BLUR, COUNT_UP, easeOutQuart, reveal } from "@/lib/motion-presets";

/** Always two decimals: a balance that renders "8" reads as an estimate.
 *  The currency is its own smaller "US$" beside it (the prototype's). */
const amount = (minor: number) =>
	new Intl.NumberFormat(undefined, {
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

/** The wallet hub: Top up and History both land there (the wallet has no
 *  page of its own in this app). */
const WALLET_URL = "https://worldstreetgold.com/welcome";

/**
 * The wallet on the right rail and in the phone drawer, the prototype's
 * wallet card (owner 2026-12-03, prototype port, Round 2): the label with
 * its glyph and the eye, a big amount with a smaller "US$", one muted line
 * about what the money is for, then Top up (gold, the rail's one primary)
 * and History (neutral). The prototype's conic sweep around the edge, the
 * liquid level and the breathing Top up are left out on purpose: no
 * endless decorative motion on the rail. It wears the rail's quiet card.
 *
 * It renders nothing when the wallet is unreachable, because a wrong
 * balance is worse than none. USD only (owner ruling 2026-08-28): a naira
 * line under it read as a second wallet.
 *
 * Sizes from md up are the prototype's `.wallet` (TYPE-SPEC round 3; phones keep the Figma sizes, mobile first, owner 2026-12-04): radius 22,
 * 16 / 16 / 14 inside, the label 13px 600, the amount 34px 700 at -0.02em
 * with "US$" 16px 600, the line 12.5px, both buttons 42px (Top up 700).
 *
 * The eye blurs the amount in place (prototype port, owner 2026-12-03):
 * 10px over 0.35s, the number keeps its box so nothing jumps. Kept on the
 * account as `prefs.advanced.hideBalance`, so a balance hidden on one device
 * stays hidden on the next.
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
		<motion.section
			{...reveal()}
			className="rounded-2xl border border-hairline md:rounded-[22px] bg-sunken px-4 pt-4 pb-3.5"
		>
			<div className="flex items-center gap-2">
				<span className="inline-flex items-center gap-[7px] font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-muted md:text-primary/80">
					<Wallet size={16} aria-hidden />
					{t("wallet.title")}
				</span>
				<button
					type="button"
					aria-pressed={hidden}
					aria-label={t("wallet.hideBalance")}
					onClick={() => setPrefs({ advanced: { hideBalance: !hidden } })}
					className="-my-1 ml-auto flex size-[30px] cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/5 hover:text-primary"
				>
					{hidden ? <EyeSlash size={16} /> : <Eye size={16} />}
				</button>
			</div>

			<a
				href={WALLET_URL}
				target="_blank"
				rel="noopener noreferrer"
				aria-label={hidden ? t("wallet.title") : undefined}
				className="mt-1.5 mb-0.5 flex items-baseline gap-1.5 tabular-nums no-underline!"
			>
				<span className="font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-muted md:text-[calc(16px*var(--ws-fs))] md:text-primary/80">
					US$
				</span>
				<span
					aria-hidden={hidden || undefined}
					// 26px on a phone (TYPE-SPEC "Phones", owner 2026-12-04).
					className="font-display text-[calc(26px*var(--ws-fs))] md:text-[calc(34px*var(--ws-fs))] font-semibold leading-tight md:font-sans md:font-bold tracking-[-0.02em] text-primary"
					style={{
						filter: hidden ? `blur(${BALANCE_BLUR.px}px)` : "blur(0px)",
						transition: reduced
							? "none"
							: `filter ${BALANCE_BLUR.duration}s var(--ws-ease)`,
						userSelect: hidden ? "none" : undefined,
					}}
				>
					{amount(shown)}
				</span>
			</a>

			<p className="m-0 font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
				{t("wallet.sub")}
			</p>

			<div className="mt-3.5 flex gap-2">
				<a
					href={WALLET_URL}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-pill bg-brand font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on md:text-[calc(15px*var(--ws-fs))] md:font-bold no-underline! transition-colors hover:bg-brand-active"
				>
					<Plus size={15} weight="bold" aria-hidden />
					{t("wallet.topUp")}
				</a>
				<a
					href={WALLET_URL}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-[42px] shrink-0 items-center justify-center rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary md:text-[calc(15px*var(--ws-fs))] no-underline! transition-colors hover:bg-primary/10"
				>
					{t("wallet.history")}
				</a>
			</div>
		</motion.section>
	);
}
