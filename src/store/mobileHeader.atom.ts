import { atom } from "jotai";

/**
 * The phone header (owner 2026-12-05, after X's iOS app): the avatar on the
 * left never changes and opens the drawer; the centre and the right belong
 * to the page. See `components/layout/MobileHeader.tsx`.
 */

/** The navigation drawer. An atom so a page with its own phone bar
 *  (Messages, Business, Studio) can open the same drawer from its avatar. */
export const mobileDrawerOpenAtom = atom(false);

/** The global bar's two page-owned slots, set by MobileNavigation's refs.
 *  Pages portal into them through `<MobileHeader>`. */
export const mobileHeaderSlotsAtom = atom<{
	center: HTMLElement | null;
	right: HTMLElement | null;
}>({ center: null, right: null });

/** How many mounted pages claim the bar. At 0 the bar shows Home's default
 *  (the WorldSpace helmet centred, Subscribe on the right). */
export const mobileHeaderClaimsAtom = atom(0);

/** X's sub-page bar (owner 2026-12-06): a page that is not one of the five
 *  tabs swaps the avatar for a back arrow. Holds the fallback href the arrow
 *  goes to when there is no history to pop (a shared link, a fresh tab);
 *  null = the avatar. Set through `<MobileHeader back="/" />`. */
export const mobileHeaderBackAtom = atom<string | null>(null);
