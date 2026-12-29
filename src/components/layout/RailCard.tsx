"use client";

import clsx from "clsx";

/**
 * The right rail's quiet card (owner 2026-12-03, prototype port, Round 2:
 * the prototype's `.card`). One step off the page (`bg-sunken`: stone on
 * black, a light grey on paper, where `bg-surface` would be the page
 * itself), a 1px hairline, radius 20, 16px inside. No corner-lit `ws-card`
 * edge and no shadow: the rail is meant to read calm.
 */
export function RailCard({
	className,
	children,
	delay,
	...rest
}: React.HTMLAttributes<HTMLElement> & { delay?: number }) {
	return (
		<section
			{...rest}
			className={clsx(
				"shrink-0 animate-rise rounded-2xl border border-hairline bg-sunken p-4",
				className,
			)}
			style={delay !== undefined ? { animationDelay: `${delay}ms`, ...rest.style } : rest.style}
		>
			{children}
		</section>
	);
}

/** The card's title row: 16px 700 (the prototype's `.card h3`, TYPE-SPEC
 *  round 3), an optional glyph or dot before
 *  it, and anything trailing pushed to the right edge. */
export function RailCardTitle({
	lead,
	children,
	trailing,
}: {
	lead?: React.ReactNode;
	children: React.ReactNode;
	trailing?: React.ReactNode;
}) {
	return (
		<h3 className="m-0 flex min-w-0 items-center gap-2 font-sans text-[calc(16px*var(--ws-fs))] font-bold leading-tight text-primary">
			{lead}
			<span className="min-w-0 truncate">{children}</span>
			{trailing && <span className="ml-auto shrink-0">{trailing}</span>}
		</h3>
	);
}
