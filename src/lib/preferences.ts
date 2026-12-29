"use client";

/**
 * User preferences: the schema, the defaults, and how they reach the page.
 *
 * The settings audit (2026-09-10) put "sync my settings to my account" above
 * every individual setting, because until preferences live on the profile
 * every control in the app is a lie on a second device. So: one tree,
 * namespaced, stored on the gateway, cached in localStorage for a
 * flash-free first paint, and reconciled on load.
 *
 * The accessibility ones are stamped onto <html> as data attributes and CSS
 * variables BEFORE first paint (the inline script in app/layout.tsx reads
 * the same cache), because text size and contrast changing after paint is
 * a layout jump in the face of exactly the person who can least afford it.
 */

// The cache key and the pre-paint script live in a NON-client module, so
// the server component that renders the inline <script> can import them.
export { PREFS_CACHE_KEY, PREPAINT_PREFS } from "./preferences-prepaint";
import { PREFS_CACHE_KEY } from "./preferences-prepaint";
import {
	CUSTOM_PALETTE,
	DEFAULT_PALETTE,
	PALETTE_IDS,
	type PaletteId,
} from "@/data/palettes";
import { DEFAULT_GROUND, GROUND_IDS, type GroundId } from "@/data/grounds";
import {
	CUSTOM_PALETTE_KEYS,
	CUSTOM_PALETTE_VARS,
	type CustomPalette,
	customPaletteVars,
	isCustomPalette,
} from "./palette-derive";

/* ------------------------------------------------------------------ */
/* Schema */

export type TextScale = "auto" | 90 | 100 | 110 | 115 | 125 | 150 | 175;
export type ColorVision = "off" | "deuteran" | "protan" | "tritan" | "achroma";
export type TriState = "auto" | "on" | "off";
export type Appearance = "dark" | "light" | "system";
export type Autoplay = "always" | "saver" | "never";
export type AutoTri = "auto" | "on" | "off";
export type MediaLoad = "auto" | "always" | "tap";
export type Preload = "auto" | "full" | "light";
export type Quality = "auto" | "high" | "low";
export type EnterKey = "send" | "newline";
export type FeedTab = "foryou" | "following" | "newest";

export interface Preferences {
	a11y: {
		/** Multiplier for every text size. "auto" follows the device. */
		textScale: TextScale;
		/** Retints the theme off the hue axis the viewer cannot separate. */
		colorVision: ColorVision;
		/** Symbols and labels alongside colour, never colour alone. */
		nonColorCues: boolean;
		contrast: TriState;
		reduceMotion: TriState;
		reduceTransparency: boolean;
		boldText: boolean;
		underlineLinks: boolean;
		/** A second multiplier scoped to chat, on top of textScale. */
		chatTextScale: "match" | 100 | 115 | 130 | 150 | 175;
	};
	appearance: {
		mode: Appearance;
		/** The app's brand colour. Orthogonal to mode and to a chat's theme. */
		palette: PaletteId;
		/** The app's surface family (Lagoon by default, owner 2026-10-09). */
		ground: GroundId;
		/** The twelve values behind `palette: "custom"`, derived from a
		 *  picture (owner 2026-09-25). Kept when another palette is chosen,
		 *  so the picture's colour is still on the account; painted only
		 *  while the palette is "custom". Flat scalars: the gateway keeps
		 *  one object level under a namespace. */
		custom?: CustomPalette;
	};
	data: {
		/** Tri-state: "auto" follows the device's own data-saver signal. */
		saver: AutoTri;
		autoplay: Autoplay;
		chatMedia: MediaLoad;
		preloadPosts: Preload;
		uploadQuality: Quality;
	};
	messaging: {
		enterToSend: EnterKey;
		voiceSpeed: 1 | 1.5 | 2;
		voiceAutoplayNext: boolean;
		mediaAutoLoad: boolean;
		inboxStories: boolean;
		openAtFirstUnread: boolean;
	};
	privacy: {
		/** The green dot and the last-seen line, both ways. */
		showActivity: boolean;
		/** "typing…" and "recording audio…", both ways. */
		typingIndicators: boolean;
		/** The Seen mark, both ways. */
		readReceipts: boolean;
		dmFrom: "everyone" | "allies";
		/** Who may put you straight into a group; anyone else sends an
		 *  invite you accept or decline (gateway audit G32). */
		groupAdd: "everyone" | "following" | "allies" | "nobody";
		showLikes: boolean;
	};
	notifications: {
		messageAlerts: boolean;
		defaultTab: "all" | "mentions" | "follows" | "verified";
	};
	/** Housekeeping the account remembers, not settings a person sets. */
	advanced: {
		/** One-time cards already dismissed (the welcome tour, each "what's
		 *  new"), so a person sees each once per ACCOUNT, not once per
		 *  browser (owner 2026-09-21). Keys are the old localStorage keys. */
		seenTours: string[];
		/** Settings sections whose group list the person folded shut. Empty
		 *  means the sidebar opens showing everything, which is the default
		 *  (owner 2026-09-21: a collapse that flips back is not a collapse). */
		collapsedSettings: string[];
		/** Messages on a desktop: keep the full inbox open beside a chat
		 *  instead of folding it into the rail of faces (owner 2026-10-08). */
		messagesInboxPinned: boolean;
		/** The desktop web sidebar folded to its 72px icon rail (Figma "Web
		 *  Sidebar", Collapsed=true; redesign 2026-12-02). On the account, so
		 *  a reload or another device finds the rail as it was left. */
		sidebarCollapsed: boolean;
		/** The rail wallet's balance blurred in place (prototype port, owner
		 *  2026-12-03). On the account so it stays hidden on every device. */
		hideBalance: boolean;
	};
	content: {
		defaultFeed: FeedTab;
		showStories: boolean;
		expandLongPosts: boolean;
		showReposts: boolean;
		autoLoadMore: boolean;
	};
	/** Space Voice (owner 2026-10-14), mirroring WorldMeet's recap switches.
	 *  Both on by default; the gateway reads them with the same defaults. */
	spaces: {
		/** After a space you were in ends, get its recap. */
		recaps: boolean;
		/** After a space you host ends, everyone who listened gets it. */
		sendRecap: boolean;
	};
}

export const DEFAULTS: Preferences = {
	a11y: {
		// "auto" is the honest default: the person already told their phone
		// how big they need type. Reading that beats making them ask twice.
		// 115%, not "auto" (owner 2026-09-22): the app's type read small at
		// the browser's 16px on most phones here, so someone who has never
		// opened Settings starts a step up. Anyone who chose a size keeps it,
		// and "Match my device" is still one tap away.
		// 100% since owner round 3 (2026-12-03): the prototype's type sizes
		// (design-ref/TYPE-SPEC.md) are the design, and 115% blew them up.
		textScale: 100,
		colorVision: "off",
		nonColorCues: false,
		contrast: "auto",
		reduceMotion: "auto",
		reduceTransparency: false,
		boldText: false,
		underlineLinks: false,
		chatTextScale: "match",
	},
	appearance: { mode: "dark", palette: DEFAULT_PALETTE, ground: DEFAULT_GROUND },
	data: {
		// Automatic, not off: a phone that has asked the web to save data has
		// already told us what this person wants.
		saver: "auto",
		// Autoplay is the biggest line on a metered bill, so it yields to
		// On by default (owner 2026-09-24, reversing the 09-22 "off"): videos
		// play on their own, muted, unless Data saver is on, which on "auto"
		// follows the device's own save-data signal.
		autoplay: "saver",
		chatMedia: "auto",
		preloadPosts: "auto",
		uploadQuality: "auto",
	},
	messaging: {
		enterToSend: "send",
		voiceSpeed: 1,
		voiceAutoplayNext: true,
		mediaAutoLoad: true,
		inboxStories: true,
		openAtFirstUnread: true,
	},
	privacy: {
		// Every one of these is reciprocal on purpose: the app does not sell
		// you other people's presence while hiding your own.
		showActivity: true,
		typingIndicators: true,
		readReceipts: true,
		dmFrom: "everyone",
		groupAdd: "following",
		showLikes: true,
	},
	notifications: { messageAlerts: true, defaultTab: "all" },
	advanced: { seenTours: [], collapsedSettings: [], messagesInboxPinned: false, sidebarCollapsed: false, hideBalance: false },
	content: {
		defaultFeed: "foryou",
		showStories: true,
		// Off: the See more link is what keeps a timeline scannable.
		expandLongPosts: false,
		showReposts: true,
		autoLoadMore: true,
	},
	spaces: { recaps: true, sendRecap: true },
};

/**
 * Is data saver actually on right now?
 *
 * "auto" reads the browser's own signal — the same test the video buffer
 * already runs — so a phone in data-saver mode gets the lighter app without
 * anybody opening settings.
 */
export function saverOn(p: Preferences): boolean {
	if (p.data.saver === "on") return true;
	if (p.data.saver === "off") return false;
	if (typeof navigator === "undefined") return false;
	const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } })
		.connection;
	return Boolean(c?.saveData) || /(^|-)2g$/.test(c?.effectiveType ?? "");
}

/* ------------------------------------------------------------------ */
/* Normalising */

const SCALES: TextScale[] = ["auto", 90, 100, 110, 115, 125, 150, 175];
const CHAT_SCALES = ["match", 100, 115, 130, 150, 175] as const;
const oneOf = <T,>(list: readonly T[], v: unknown, d: T): T =>
	(list as readonly unknown[]).includes(v) ? (v as T) : d;
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/**
 * The palette and, when it is well formed, the custom one behind it. A
 * "custom" palette with no valid values falls back to the default: the
 * stamp alone would paint the Tide fallbacks in ws-palettes.css, but the
 * picker would show the picture dot as chosen for a colour nobody sees.
 */
function customAppearance(
	ap: Partial<Preferences["appearance"]>,
): Pick<Preferences["appearance"], "palette" | "custom"> {
	const custom = isCustomPalette(ap.custom)
		? (Object.fromEntries(
				CUSTOM_PALETTE_KEYS.map((k) => [k, (ap.custom as CustomPalette)[k]]),
			) as unknown as CustomPalette)
		: undefined;
	let palette = oneOf(PALETTE_IDS, ap.palette, DEFAULTS.appearance.palette);
	if (palette === CUSTOM_PALETTE && !custom) palette = DEFAULTS.appearance.palette;
	return custom ? { palette, custom } : { palette };
}

/** Anything off the wire or out of the cache becomes a whole tree. */
/**
 * The size someone gets before they choose one. On a phone it is their own
 * device's text size ("auto", owner 2026-10-01: "the texts are too big, the
 * default should be to match their devices on mobile"); on a desktop it
 * is 100% (owner 2026-12-03; it was 115% from 2026-09-22). Only the unset case: any explicit choice,
 * synced from the account, wins. Mirrored in the pre-paint script.
 */
export const PHONE_QUERY = "(max-width: 767px), (pointer: coarse)";
export function defaultTextScale(): TextScale {
	if (typeof window !== "undefined" && window.matchMedia?.(PHONE_QUERY).matches)
		return "auto";
	return DEFAULTS.a11y.textScale;
}

export function normalizePrefs(raw: unknown): Preferences {
	const p = (raw ?? {}) as Partial<Preferences>;
	const a = (p.a11y ?? {}) as Partial<Preferences["a11y"]>;
	const ap = (p.appearance ?? {}) as Partial<Preferences["appearance"]>;
	const d = (p.data ?? {}) as Partial<Preferences["data"]>;
	const m = (p.messaging ?? {}) as Partial<Preferences["messaging"]>;
	const c = (p.content ?? {}) as Partial<Preferences["content"]>;
	const pv = (p.privacy ?? {}) as Partial<Preferences["privacy"]>;
	const nt = (p.notifications ?? {}) as Partial<Preferences["notifications"]>;
	return {
		a11y: {
			textScale: oneOf(SCALES, a.textScale, defaultTextScale()),
			colorVision: oneOf(
				["off", "deuteran", "protan", "tritan", "achroma"] as const,
				a.colorVision,
				DEFAULTS.a11y.colorVision,
			),
			nonColorCues: bool(a.nonColorCues, DEFAULTS.a11y.nonColorCues),
			contrast: oneOf(["auto", "on", "off"] as const, a.contrast, DEFAULTS.a11y.contrast),
			reduceMotion: oneOf(["auto", "on", "off"] as const, a.reduceMotion, DEFAULTS.a11y.reduceMotion),
			reduceTransparency: bool(a.reduceTransparency, DEFAULTS.a11y.reduceTransparency),
			boldText: bool(a.boldText, DEFAULTS.a11y.boldText),
			underlineLinks: bool(a.underlineLinks, DEFAULTS.a11y.underlineLinks),
			chatTextScale: oneOf(CHAT_SCALES, a.chatTextScale, DEFAULTS.a11y.chatTextScale),
		},
		appearance: {
			mode: oneOf(["dark", "light", "system"] as const, ap.mode, DEFAULTS.appearance.mode),
			ground: oneOf(GROUND_IDS, ap.ground, DEFAULTS.appearance.ground),
			...customAppearance(ap),
		},
		data: {
			saver: oneOf(["auto", "on", "off"] as const, d.saver, DEFAULTS.data.saver),
			autoplay: oneOf(["always", "saver", "never"] as const, d.autoplay, DEFAULTS.data.autoplay),
			chatMedia: oneOf(["auto", "always", "tap"] as const, d.chatMedia, DEFAULTS.data.chatMedia),
			preloadPosts: oneOf(["auto", "full", "light"] as const, d.preloadPosts, DEFAULTS.data.preloadPosts),
			uploadQuality: oneOf(["auto", "high", "low"] as const, d.uploadQuality, DEFAULTS.data.uploadQuality),
		},
		messaging: {
			enterToSend: oneOf(["send", "newline"] as const, m.enterToSend, DEFAULTS.messaging.enterToSend),
			voiceSpeed: oneOf([1, 1.5, 2] as const, m.voiceSpeed, DEFAULTS.messaging.voiceSpeed),
			voiceAutoplayNext: bool(m.voiceAutoplayNext, DEFAULTS.messaging.voiceAutoplayNext),
			mediaAutoLoad: bool(m.mediaAutoLoad, DEFAULTS.messaging.mediaAutoLoad),
			inboxStories: bool(m.inboxStories, DEFAULTS.messaging.inboxStories),
			openAtFirstUnread: bool(m.openAtFirstUnread, DEFAULTS.messaging.openAtFirstUnread),
		},
		privacy: {
			showActivity: bool(pv.showActivity, DEFAULTS.privacy.showActivity),
			typingIndicators: bool(pv.typingIndicators, DEFAULTS.privacy.typingIndicators),
			readReceipts: bool(pv.readReceipts, DEFAULTS.privacy.readReceipts),
			dmFrom: oneOf(["everyone", "allies"] as const, pv.dmFrom, DEFAULTS.privacy.dmFrom),
			groupAdd: oneOf(
				["everyone", "following", "allies", "nobody"] as const,
				pv.groupAdd,
				DEFAULTS.privacy.groupAdd,
			),
			showLikes: bool(pv.showLikes, DEFAULTS.privacy.showLikes),
		},
		notifications: {
			messageAlerts: bool(nt.messageAlerts, DEFAULTS.notifications.messageAlerts),
			defaultTab: oneOf(
				["all", "mentions", "follows", "verified"] as const,
				nt.defaultTab,
				DEFAULTS.notifications.defaultTab,
			),
		},
		advanced: {
			collapsedSettings: Array.isArray(
				(p.advanced as { collapsedSettings?: unknown })?.collapsedSettings,
			)
				? (p.advanced as { collapsedSettings: unknown[] }).collapsedSettings
						.filter((k): k is string => typeof k === "string" && k.length <= 32)
						.slice(0, 20)
				: [],
			messagesInboxPinned: bool(
				(p.advanced as { messagesInboxPinned?: unknown })?.messagesInboxPinned,
				false,
			),
			sidebarCollapsed: bool(
				(p.advanced as { sidebarCollapsed?: unknown })?.sidebarCollapsed,
				false,
			),
			hideBalance: bool(
				(p.advanced as { hideBalance?: unknown })?.hideBalance,
				false,
			),
			seenTours: Array.isArray((p.advanced as { seenTours?: unknown })?.seenTours)
				? ((p.advanced as { seenTours: unknown[] }).seenTours
						.filter((k): k is string => typeof k === "string" && k.length <= 64)
						.slice(-40))
				: [],
		},
		content: {
			defaultFeed: oneOf(["foryou", "following", "newest"] as const, c.defaultFeed, DEFAULTS.content.defaultFeed),
			showStories: bool(c.showStories, DEFAULTS.content.showStories),
			expandLongPosts: bool(c.expandLongPosts, DEFAULTS.content.expandLongPosts),
			showReposts: bool(c.showReposts, DEFAULTS.content.showReposts),
			autoLoadMore: bool(c.autoLoadMore, DEFAULTS.content.autoLoadMore),
		},
		spaces: {
			recaps: bool(
				(p.spaces as { recaps?: unknown } | undefined)?.recaps,
				DEFAULTS.spaces.recaps,
			),
			sendRecap: bool(
				(p.spaces as { sendRecap?: unknown } | undefined)?.sendRecap,
				DEFAULTS.spaces.sendRecap,
			),
		},
	};
}

/* ------------------------------------------------------------------ */
/* Painting */

/**
 * Resolve `auto` against the device, then stamp the tree onto <html>.
 *
 * Shared verbatim with the pre-paint script in app/layout.tsx — if this
 * changes, change PREPAINT below with it, or a reload will flash.
 */
export function applyPrefsToDocument(p: Preferences) {
	if (typeof document === "undefined") return;
	const h = document.documentElement;
	const mq = (q: string) => window.matchMedia?.(q).matches ?? false;

	// Text size. "auto" reads the browser's own default font size, which is
	// what a phone's display-size setting moves; 16px means "unchanged".
	let scale =
		p.a11y.textScale === "auto"
			? Math.round(
					(Number.parseFloat(
						getComputedStyle(h).getPropertyValue("--ws-root-fs") || "16",
					) || 16) / 0.16,
				) / 100
			: p.a11y.textScale / 100;
	scale = Math.max(0.9, Math.min(1.75, scale));
	h.style.setProperty("--ws-fs-app", String(scale));

	const chat =
		p.a11y.chatTextScale === "match" ? 1 : p.a11y.chatTextScale / 100;
	h.style.setProperty("--ws-fs-chat", String(chat));

	const on = (v: TriState, query: string) =>
		v === "on" || (v === "auto" && mq(query));
	h.dataset.wsContrast = on(p.a11y.contrast, "(prefers-contrast: more)")
		? "more"
		: "";
	h.dataset.wsMotion = on(p.a11y.reduceMotion, "(prefers-reduced-motion: reduce)")
		? "reduce"
		: "";
	h.dataset.wsCv = p.a11y.colorVision === "off" ? "" : p.a11y.colorVision;
	// A retint alone cannot fix a hue-only signal, so any colour-vision mode
	// forces the redundant encoding on (the audit's finding, and iOS's rule).
	h.dataset.wsCues =
		p.a11y.nonColorCues || p.a11y.colorVision !== "off" ? "1" : "";
	h.dataset.wsBold = p.a11y.boldText ? "1" : "";
	h.dataset.wsFlat = p.a11y.reduceTransparency ? "1" : "";
	h.dataset.wsUnderline =
		p.a11y.underlineLinks || p.a11y.colorVision !== "off" ? "1" : "";
	h.dataset.wsSaver = saverOn(p) ? "1" : "";
	// A custom palette carries its twelve values inline; the custom block
	// in ws-palettes.css reads them. Any other palette clears them so a
	// stale picture colour never leaks into a fallback.
	if (p.appearance.palette === CUSTOM_PALETTE && p.appearance.custom) {
		for (const [k, v] of Object.entries(customPaletteVars(p.appearance.custom))) {
			h.style.setProperty(k, v);
		}
	} else {
		for (const k of CUSTOM_PALETTE_VARS) h.style.removeProperty(k);
	}
	// The default palette carries no attribute: it is the token file itself.
	h.dataset.wsPalette =
		p.appearance.palette === DEFAULT_PALETTE ? "" : p.appearance.palette;
	// Same for the ground: Lagoon is the base block in globals.css.
	h.dataset.wsGround =
		p.appearance.ground === DEFAULT_GROUND ? "" : p.appearance.ground;

	for (const k of Object.keys(h.dataset)) {
		if (k.startsWith("ws") && h.dataset[k] === "") delete h.dataset[k];
	}
}
