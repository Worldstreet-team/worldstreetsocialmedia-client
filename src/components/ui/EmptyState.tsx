import type { LucideIcon } from "@/components/ui/icons";

interface EmptyStateProps {
	icon: LucideIcon;
	title: string;
	caption: string;
	/** Optional single action. The spec allows at most one. */
	action?: { label: string; onClick: () => void };
}

/**
 * The prototype's `.empty` (owner 2026-12-03, prototype port round 3; this
 * replaces the 04-components 64px chip): a centred column, padding 56px
 * 24px, a 52px circle on the surface with the glyph in brand ink, a 17.5px
 * 700 title 4px above a 15px muted caption capped near 36ch, and at most one
 * small Primary button. From md up only: phones keep the Figma look
 * (64px wash chip, muted glyph, 17px 600 title, 14px caption, 14px 600
 * button: TYPE-SPEC "Phones"; mobile first,
 * owner 2026-12-04).
 *
 * "Never more than one action" is enforced by the prop shape.
 *
 * The entrance is the CSS `animate-pop` utility on purpose. This file has no
 * "use client", so framer is not available to it, and `animate-rise` is
 * switched off for the session once the intro has played: an empty state
 * that arrives after a load would simply blink in.
 */
export function EmptyState({
	icon: Icon,
	title,
	caption,
	action,
}: EmptyStateProps) {
	return (
		<div className="flex animate-pop flex-col items-center gap-3 px-6 py-10 text-center md:gap-0 md:py-14">
			<div className="mb-1 flex h-16 w-16 items-center justify-center rounded-pill bg-primary/5 text-muted ring-1 ring-inset ring-hairline md:mb-2.5 md:h-[52px] md:w-[52px] md:bg-surface md:text-gold md:ring-0">
				<Icon className="h-[26px] w-[26px] md:h-[22px] md:w-[22px]" strokeWidth={2} />
			</div>

			<h2 className="font-sans text-[calc(17px*var(--ws-fs))] font-semibold tracking-[-0.01em] md:mb-1 md:text-[calc(17.5px*var(--ws-fs))] md:font-bold text-primary">
				{title}
			</h2>

			<p className="max-w-[36ch] font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted md:text-[calc(15px*var(--ws-fs))] md:leading-[1.45]">
				{caption}
			</p>

			{action && (
				<button
					type="button"
					onClick={action.onClick}
					className="mt-2 h-10 md:mt-4 cursor-pointer rounded-pill bg-brand px-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on md:text-[calc(15px*var(--ws-fs))] md:font-medium transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta active:translate-y-px"
				>
					{action.label}
				</button>
			)}
		</div>
	);
}
