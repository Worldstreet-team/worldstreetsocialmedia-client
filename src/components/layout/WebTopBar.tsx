"use client";

import { MagnifyingGlass } from "@phosphor-icons/react";
import { useSetAtom } from "jotai";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { NotificationsPopover } from "@/components/layout/NotificationsPopover";
import { useT } from "@/i18n/client";
import { useAppPathname } from "@/i18n/useAppPathname";
import { searchOpenAtom } from "@/store/ui.atom";

/** The page's name, from the same labels the navigation wears. */
function useTitle(): string {
	const t = useT();
	const p = useAppPathname();
	const under = (base: string) => p === base || p.startsWith(`${base}/`);
	if (p === "/") return t("nav.home");
	if (under("/explore")) return t("nav.explore");
	if (under("/notifications")) return t("nav.notifications");
	if (under("/messages")) return t("nav.messages");
	if (under("/bookmarks")) return t("nav.bookmarks");
	if (under("/communities")) return t("nav.communities");
	if (under("/voice")) return t("nav.voice");
	if (under("/vivid")) return t("nav.vivid");
	if (under("/settings")) return t("settings.title");
	if (under("/profile")) return t("nav.profile");
	if (under("/post")) return t("post.title");
	if (under("/live-now")) return t("rail.liveNow");
	if (under("/votes")) return "Votes";
	return "";
}

/**
 * The Web Top Bar (Figma NAVIGATION / Web Top Bar): beside the sidebar on
 * every desktop page of the (main) shell. Page title on the left, search
 * centred and scoped to WorldSpace, notifications and the account on the
 * right. 64px, a hairline under it, on the page ground.
 *
 * Search opens the same search window the right rail's box used to (`/`
 * opens it from anywhere; Ctrl/Cmd+K stays the command palette, so the hint
 * names `/`). The bell is the notifications peek, with "See all" to the
 * page; the avatar is the account menu (profile, theme, language, log out).
 */
export function WebTopBar() {
	const t = useT();
	const title = useTitle();
	const setSearchOpen = useSetAtom(searchOpenAtom);

	return (
		<div className="relative hidden h-16 shrink-0 items-center justify-between gap-4 border-b border-hairline bg-page pl-8 pr-6 md:flex">
			<p className="min-w-0 shrink truncate font-sans text-[calc(20px*var(--ws-fs))] font-semibold tracking-[-0.01em] text-primary">
				{title}
			</p>

			{/* Centred on the bar, whatever the title's width. */}
			<button
				type="button"
				onClick={() => setSearchOpen(true)}
				className="absolute left-1/2 top-1/2 hidden h-10 w-[min(420px,36vw)] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-2.5 rounded-pill border border-[var(--cx-field-border)] bg-[var(--cx-field)] pl-4 pr-2 text-left font-sans text-[calc(14px*var(--ws-fs))] text-muted transition-colors hover:border-primary/20 hover:text-primary lg:flex"
			>
				<MagnifyingGlass size={18} className="shrink-0" aria-hidden />
				<span className="min-w-0 flex-1 truncate">{t("rail.search")}</span>
				<kbd className="flex h-6 min-w-6 items-center justify-center rounded-md bg-primary/10 px-1.5 font-sans text-[calc(11px*var(--ws-fs))] font-medium text-muted">
					/
				</kbd>
			</button>

			<div className="flex shrink-0 items-center gap-2">
				{/* Below lg the centred field has no room: a search circle. */}
				<button
					type="button"
					onClick={() => setSearchOpen(true)}
					aria-label={t("rail.search")}
					className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/5 lg:hidden"
				>
					<MagnifyingGlass size={20} />
				</button>
				<NotificationsPopover placement="topbar" />
				<AccountMenu variant="avatar" />
			</div>
		</div>
	);
}
