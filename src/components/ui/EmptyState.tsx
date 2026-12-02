import type { LucideIcon } from "@/components/ui/icons";

interface EmptyStateProps {
	icon: LucideIcon;
	title: string;
	caption: string;
	/** Optional single action. The spec allows at most one. */
	action?: { label: string; onClick: () => void };
}

/**
 * 04-components "EmptyState": centered column, gap 12, padding 32/24 —
 * 64px bg/raised circle with a 26px text/muted icon, title SemiBold 16
 * text/primary, caption Regular 13 text/muted capped near 36ch, and at most
 * one small Primary button.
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
		<div className="flex animate-pop flex-col items-center gap-3 px-6 py-10 text-center">
			{/* The DS hero chip: a 64px circle on the ink wash with a hairline
			    rim, the glyph in muted ink. */}
			<div className="mb-1 flex h-16 w-16 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline">
				<Icon className="h-[26px] w-[26px] text-muted" strokeWidth={2} />
			</div>

			<h2 className="font-sans text-[calc(18px*var(--ws-fs))] font-semibold tracking-[-0.01em] text-primary">
				{title}
			</h2>

			<p className="max-w-[36ch] font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted">
				{caption}
			</p>

			{action && (
				<button
					type="button"
					onClick={action.onClick}
					className="mt-2 h-10 cursor-pointer rounded-pill bg-brand px-5 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta active:translate-y-px"
				>
					{action.label}
				</button>
			)}
		</div>
	);
}
