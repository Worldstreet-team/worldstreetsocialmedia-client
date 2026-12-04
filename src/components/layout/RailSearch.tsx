"use client";

import { MagnifyingGlass } from "@phosphor-icons/react";
import { useSetAtom } from "jotai";
import { useT } from "@/i18n/client";
import { searchOpenAtom, searchSeedAtom } from "@/store/ui.atom";

/**
 * Search at the top of the right rail (owner 2026-12-03, prototype port,
 * Round 2: "No Web Top Bar at all. Search lives at the top of the right
 * rail"). It looks like the prototype's 44px pill field, but it is a door,
 * not an input: it opens the same search window the top bar's field did
 * (`searchOpenAtom`). A key typed while it has keyboard focus opens the
 * window with that character already in it (`searchSeedAtom`, which the
 * window reads on open), so typing straight in still works.
 *
 * It does not open on focus alone: the window hands focus back here when it
 * closes, and a focus-opened door would open again at once.
 */
export function RailSearch() {
	const t = useT();
	const setOpen = useSetAtom(searchOpenAtom);
	const setSeed = useSetAtom(searchSeedAtom);

	return (
		<button
			type="button"
			onClick={() => {
				setSeed("");
				setOpen(true);
			}}
			onKeyDown={(e) => {
				// One printable character, no shortcut modifier: hand it over.
				if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return;
				if (e.key === " " || e.key === "/") return;
				e.preventDefault();
				setSeed(e.key);
				setOpen(true);
			}}
			className="flex h-11 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-3.5 pr-2.5 text-left font-sans text-[calc(15px*var(--ws-fs))] text-muted transition-colors hover:bg-[var(--cx-field-hover)] hover:text-primary focus-visible:border-[var(--cx-focus-border)] focus-visible:shadow-[var(--cx-focus-halo)] focus-visible:outline-none"
		>
			<MagnifyingGlass size={18} className="shrink-0" aria-hidden />
			<span className="min-w-0 flex-1 truncate">{t("rail.search")}</span>
			<kbd className="flex h-6 min-w-6 items-center justify-center rounded-sm border border-hairline bg-primary/5 px-1.5 font-sans text-[calc(11px*var(--ws-fs))] font-semibold text-muted">
				/
			</kbd>
		</button>
	);
}
