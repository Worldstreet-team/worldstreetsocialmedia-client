"use client";

import { useCallback } from "react";
import { usePreferences } from "@/components/providers/PreferencesProvider";

/**
 * The web sidebar's collapsed state (Figma "WordlSpace / Web Sidebar",
 * Collapsed=true: the 72px icon rail).
 *
 * Kept on the ACCOUNT as `prefs.advanced.sidebarCollapsed` (CLAUDE.md: UI
 * state a person sets by hand belongs on the account), so a reload, a second
 * tab or another device finds the rail as it was left, and every LeftSidebar
 * on the page (the (main) shell, Messages, Business) reads the same value.
 * `setPrefs` is optimistic, so the toggle still answers instantly; the
 * PreferencesProvider's local cache is the fast echo on the next load.
 */
export function useSidebarCollapsed(): [boolean, (next: boolean) => void] {
	const { prefs, setPrefs } = usePreferences();
	const set = useCallback(
		(next: boolean) => setPrefs({ advanced: { sidebarCollapsed: next } }),
		[setPrefs],
	);
	return [prefs.advanced.sidebarCollapsed, set];
}
