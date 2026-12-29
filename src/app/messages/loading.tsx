import { InboxThumb } from "@/components/messages/ConversationList";

/**
 * The stand-in while the messages route resolves.
 *
 * It is the inbox's own layout with the data missing (owner 2026-09-20:
 * "let the skeleton loaders match the layout"): the same padded column of
 * frosted blocks, the masthead with its search well, the thumb, the chats
 * block with its heading, the faces rail and rows at the row's own
 * geometry. Anything already known, the titles and the shapes, is drawn
 * for real; only what the network owes is grey.
 */
export default function MessagesLoading() {
	// Mobile round (2026-12-05): the inbox went flat (owner 2026-10-16), so
	// the stand-in drops the frosted blocks too. On paper `glass-frost`
	// painted two dark slabs while the real inbox is the page itself.
	return (
		<div className="flex h-dvh items-stretch" aria-busy="true">
			<div className="flex w-full shrink-0 flex-col p-2 md:w-[372px] md:p-3">
				<div className="shrink-0 px-4 pb-2 pt-4">
					<div className="mb-3 flex items-center gap-2">
						<span className="h-10 w-10 shrink-0 rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline md:hidden" />
						<h1 className="font-display text-[calc(17px*var(--ws-fs))] font-bold leading-7 tracking-[-0.01em] text-primary md:text-[calc(20px*var(--ws-fs))]">
							Messages
						</h1>
					</div>
					<div className="h-11 w-full rounded-pill border border-[color:var(--cx-field-border)] bg-[var(--cx-field)]" />
					<div aria-hidden className="-mx-1 mt-3 flex justify-between gap-1 overflow-hidden px-1 md:hidden">
						{[0, 1, 2, 3, 4, 5].map((i) => (
							<span key={i} className="flex w-12 shrink-0 flex-col items-center gap-1">
								<span className="skeleton h-12 w-12 rounded-pill" />
								<span className="skeleton h-[11px] w-9 rounded-[4px]" />
							</span>
						))}
					</div>
				</div>

				<div className="flex min-h-0 flex-col px-2 pb-2 pt-2">
					<div className="mb-3 px-4">
						<h2 className="font-display text-[calc(15px*var(--ws-fs))] font-semibold leading-6 tracking-[-0.01em] text-primary md:text-[calc(20px*var(--ws-fs))]">
							Chats
						</h2>
					</div>
					<InboxThumb />
					{[0, 1, 2, 3, 4, 5, 6].map((i) => (
						<div
							key={i}
							className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 md:px-2 md:py-3"
						>
							<span className="skeleton h-12 w-12 shrink-0 rounded-pill md:h-11 md:w-11" />
							<span className="flex min-w-0 flex-1 flex-col gap-1.5">
								<span
									className="skeleton h-[15px] rounded-[4px]"
									style={{ width: `${[46, 62, 38, 54, 44, 58, 40][i]}%` }}
								/>
								<span
									className="skeleton h-[13px] rounded-[4px]"
									style={{ width: `${[70, 52, 64, 44, 74, 48, 60][i]}%` }}
								/>
							</span>
							<span className="skeleton h-[11px] w-7 shrink-0 rounded-[4px]" />
						</div>
					))}
				</div>
			</div>

			{/* The thread pane: one card, the same one a chat rides in. */}
			<div className="hidden min-w-0 flex-1 p-3 md:block">
				<div className="h-full rounded-2xl glass-frost backdrop-blur-xl" />
			</div>
		</div>
	);
}
