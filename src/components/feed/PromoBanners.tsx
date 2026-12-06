"use client";

import { motionReduced } from "@/lib/motion";

import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { useSetAtom } from "jotai";
import { premiumOpenAtom } from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { XSTREAM_WEB_URL } from "@/const";
import { MarketSquareLockup } from "@/assets/icons/MarketMark";
import { PROMO_STRIP } from "@/lib/motion-presets";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { PremiumScene, WolfScene, XstreamScene } from "./promo/PromoScenes";

/**
 * WorldStreet's products on the right rail, the one place promos live.
 *
 * Four cards and no more (owner 2026-10-15: "only show the xtream, the wolf
 * of worldstreet, market square and the checkmark"; Academy and Arcade were
 * cut). Premium, Xstream and the Wolf are six-second motion pieces ("actual
 * video motion ... 6 seconds loops with texts and camera movements"), built
 * in code rather than shipped as video: sharp at any density, a few KB,
 * replayed from the top each time a card slides into view, and a designed
 * still frame under reduced motion. The comps live in ./promo. Market
 * Square is its original card with its original motion ("leave the old
 * market square design"; "without motion" meant no new comp on it).
 *
 * The strip does not rotate on its own; it scrolls (a trackpad swipe, a
 * drag on a phone) and the dots follow it and jump to a card.
 *
 * Scroll-driven depth (owner 2026-12-03, prototype port): the next card
 * peeks in, the cards beside the active one sit at 0.93 and dimmed, each
 * card's art drifts a few px against the scroll, and the active dot
 * stretches into a pill, all read from the scroller's position once per
 * frame (`PROMO_STRIP` in motion-presets). Written straight to the DOM, not
 * through state, so a swipe never re-renders the comps. Reduced motion
 * (either trigger): every card at rest, the dots switch by class.
 */
export function PromoBanners({ header }: { header?: string } = {}) {
	const t = useT();
	const setPremiumOpen = useSetAtom(premiumOpenAtom);
	const [index, setIndex] = useState(0);
	const track = useRef<HTMLDivElement>(null);

	const cards = [
		{
			key: "premium",
			label: t("promo.premium.eyebrow"),
			node: (
				<PremiumScene
					key="premium"
					eyebrow={t("promo.premium.eyebrow")}
					title={t("promo.premium.title")}
					cta={t("promo.premium.cta")}
					onOpen={() => setPremiumOpen(true)}
				/>
			),
		},
		{
			key: "xstream",
			label: "Xstream",
			node: (
				<XstreamScene
					key="xstream"
					title="Go live, watch live"
					cta="Open Xstream"
					href={XSTREAM_WEB_URL}
				/>
			),
		},
		{
			key: "wolf",
			label: t("promo.wolf.eyebrow"),
			node: (
				<WolfScene
					key="wolf"
					eyebrow={t("promo.wolf.eyebrow")}
					title={t("promo.wolf.title")}
					cta={t("promo.wolf.cta")}
					onOpen={() => setPremiumOpen(true)}
				/>
			),
		},
		{
			key: "market",
			label: "Market Square",
			node: (
				// The original card, exactly: the house ambience behind the
				// lockup, a full-width Visit, and its own motion (the lockup's
				// torn-slice glitch, the gradient running through Square, the
				// soft shine). "Without motion" meant none of the new comp
				// motion, not freezing this (owner 2026-10-16).
				<a
					key="market"
					href="https://tsionark.com"
					target="_blank"
					rel="noopener noreferrer"
					aria-label={`Market Square. ${t("promo.market.cta")}`}
					className="relative block h-[170px] w-[84%] shrink-0 snap-start cursor-pointer overflow-hidden rounded-2xl bg-surface text-left shine-soft no-underline!"
				>
					<img
						src="/images/promo/ambience-dark.webp"
						alt=""
						aria-hidden="true"
						data-promo-art
						className="promo-amb promo-amb-dark"
					/>
					<img
						src="/images/promo/ambience-light.webp"
						alt=""
						aria-hidden="true"
						data-promo-art
						className="promo-amb promo-amb-light"
					/>
					<span className="relative flex h-full flex-col p-4">
						<span className="flex flex-1 items-center justify-center pb-1">
							<MarketSquareLockup
								markClassName="h-[27px] w-auto"
								wordClassName="font-display text-[calc(22px*var(--ws-fs))] font-semibold leading-none"
							/>
						</span>
						<span className="mt-3 flex h-8 w-full items-center justify-center rounded-pill bg-primary font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-page">
							{t("promo.market.cta")}
						</span>
					</span>
				</a>
			),
		},
	];

	/** Card width plus the gap: one step of the track. */
	const step = () => {
		const card = track.current?.firstElementChild as HTMLElement | null;
		return card ? card.offsetWidth + 10 : 1;
	};

	const dots = useRef<(HTMLButtonElement | null)[]>([]);
	const frame = useRef(0);
	const count = cards.length;

	/**
	 * Where the strip is, in cards (fractional). The last card can never
	 * reach the snap-start slot (the track ends first), so the final stretch
	 * of scroll is mapped onto the last step: at the end, the last card is
	 * the active one, at full size.
	 */
	const position = (el: HTMLDivElement) => {
		const st = step();
		const max = Math.max(1, el.scrollWidth - el.clientWidth);
		const lastStart = (count - 2) * st;
		const x = el.scrollLeft;
		if (x <= lastStart || max <= lastStart) return x / st;
		return count - 2 + (x - lastStart) / (max - lastStart);
	};

	const paint = useCallback(() => {
		frame.current = 0;
		const el = track.current;
		if (!el) return;
		const pos = position(el);
		setIndex(Math.min(count - 1, Math.max(0, Math.round(pos))));
		const still = motionReduced();
		const kids = Array.from(el.children) as HTMLElement[];
		kids.forEach((card, i) => {
			const rel = i - pos;
			const d = Math.min(1, Math.abs(rel));
			// Market Square's ambience is already overscaled by its own
			// drift, so it only translates; a comp's camera rig also scales.
			const marked = Array.from(card.querySelectorAll<HTMLElement>("[data-promo-art]"));
			const rig = marked.length ? null : (card.firstElementChild as HTMLElement | null);
			const arts = rig ? [rig] : marked;
			if (still) {
				card.style.scale = "";
				card.style.opacity = "";
				for (const a of arts) {
					a.style.translate = "";
					a.style.scale = "";
				}
				return;
			}
			card.style.scale = String(1 - (1 - PROMO_STRIP.sideScale) * d);
			card.style.opacity = String(1 - (1 - PROMO_STRIP.sideOpacity) * d);
			const shift = -Math.max(-1.5, Math.min(1.5, rel)) * PROMO_STRIP.parallaxPx;
			for (const a of arts) {
				a.style.translate = `${shift.toFixed(2)}px 0`;
				if (a === rig) a.style.scale = String(PROMO_STRIP.artScale);
			}
		});
		dots.current.forEach((dot, i) => {
			if (!dot) return;
			if (still) {
				dot.style.width = "";
				return;
			}
			const near = 1 - Math.min(1, Math.abs(i - pos));
			dot.style.width = `${PROMO_STRIP.dot + (PROMO_STRIP.dotActive - PROMO_STRIP.dot) * near}px`;
		});
	}, [count]);

	const schedule = useCallback(() => {
		if (!frame.current) frame.current = requestAnimationFrame(paint);
	}, [paint]);

	useEffect(() => {
		paint();
		window.addEventListener("resize", schedule);
		return () => {
			window.removeEventListener("resize", schedule);
			if (frame.current) cancelAnimationFrame(frame.current);
			frame.current = 0;
		};
	}, [paint, schedule]);

	const goTo = (i: number) => {
		track.current?.scrollTo({
			left: i * step(),
			behavior: motionReduced() ? "auto" : "smooth",
		});
	};

	return (
		<div>
			{/* The prototype's bare header (owner 2026-12-03, Round 2): the
			    name (16px 700, TYPE-SPEC round 3), then where you are in the
			    strip, rolling as it moves. */}
			{header && (
				<div className="mx-1 mt-0.5 mb-2.5 flex items-center gap-2">
					<h3 className="m-0 font-sans text-[calc(16px*var(--ws-fs))] font-bold text-primary">
						{header}
					</h3>
					<span className="ml-auto font-sans text-[calc(12.5px*var(--ws-fs))] tabular-nums text-muted">
						<RollingNumber value={index + 1} /> / {count}
					</span>
				</div>
			)}
			<div
				ref={track}
				onScroll={schedule}
				// The next card fades under the right edge (the prototype's
				// viewport mask), so the strip reads as "more this way".
				className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain rounded-2xl [mask-image:linear-gradient(90deg,#000_86%,rgb(0_0_0/0.35))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
			>
				{cards.map((c) => c.node)}
			</div>

			<div className="mt-2.5 flex items-center justify-center gap-1.5">
				{cards.map((c, i) => (
					<button
						key={c.key}
						ref={(el) => {
							dots.current[i] = el;
						}}
						type="button"
						aria-label={c.label}
						aria-current={i === index}
						onClick={() => goTo(i)}
						className={clsx(
							// Width is written per frame from the scroll (see paint);
							// the classes are the resting and reduced-motion state.
							"h-1.5 cursor-pointer rounded-pill transition-colors",
							i === index
								? "w-7 bg-primary"
								: "w-1.5 bg-primary/20 hover:bg-primary/40",
						)}
					/>
				))}
			</div>
		</div>
	);
}
