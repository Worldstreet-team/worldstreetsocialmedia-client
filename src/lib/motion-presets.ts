/**
 * The app's motion vocabulary (owner 2026-09-20: "cool beziers", staggered
 * menus and emoji bars, wired widely).
 *
 * One file on purpose. The design system's rule was one easing and three
 * durations; the owner has since asked for richer motion, and the way to
 * grant that without two hundred private curves is a small named set that
 * every surface draws from. If a preset is wrong, it is wrong once, here.
 *
 * Everything is transform and opacity. Reduced motion needs no code at the
 * call site: PreferencesProvider's MotionConfig drops transforms for anyone
 * who asked (OS setting or the in-app toggle), which turns every preset
 * below into a plain fade or a cut.
 *
 * Usage, the common shapes:
 *
 *   <motion.div {...menu("top-right")}>            a popover / context menu
 *   <motion.div {...menuStagger("top-right")}>     ...whose children cascade
 *   <motion.ul variants={staggerParent} initial="hidden" animate="show">
 *     <motion.li variants={staggerItem} />          its children, cascading
 *   <motion.span {...pop} />                        a badge or reaction landing
 *   <motion.button {...press} />                    tap feedback
 *   <motion.span layoutId="x-thumb" transition={thumbSpring} />   a sliding thumb
 *   <motion.span key={value} {...swap} />           a label / counter swapping
 *   <motion.section {...reveal(i)} />               a card rising on first paint
 *   <motion.div {...collapse} />                    a region opening (inside AnimatePresence)
 *   <motion.div {...unfold(reduced)} />             resting chrome unfolding on intent
 */

/*
 * House rules for using these (research pass 2026-09-20, checked against
 * Material 3, Apple's spring talk and practitioner sources):
 * - Frequency first. Anything done a hundred times a day (send, typing, row
 *   hover, scrolling history) gets no entrance; delight is for rare moments.
 * - A cascade plays on first open only, never on refetch or history load,
 *   and the whole of it fits in 300ms: 35ms apart up to ~6 items, 18ms for
 *   lists, the index clamped at 8.
 * - Keyboard-driven actions cut or fade; they never wait for a flourish.
 * - Other people's actions roll a number; pops are for the person's own.
 * - Nothing here blocks input: menus are clickable mid-cascade.
 *
 */

/* ── curves ───────────────────────────────────────────────────────────── */

/** The house curve, the WorldStreet DS's --cx-ease (2026-12-02): quick away,
 *  long settle. Default for almost everything. */
export const EASE = [0.22, 1, 0.36, 1] as const;
/** Expo out: a harder launch and a longer glide, for things that travel. */
export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
/** About 10% overshoot, for small things that LAND: reactions, ticks,
 *  glyphs of 32px or less. Never on menus, sheets, opacity or colour. */
export const EASE_BACK = [0.34, 1.56, 0.64, 1] as const;
/** About 4% overshoot, for chips and badges: lands without bouncing. */
export const EASE_BACK_SOFT = [0.34, 1.35, 0.64, 1] as const;
/** Leaving: Material 3's emphasized-accelerate. Exits are always quicker
 *  than entrances (60-80% of the enter, or less) and never stagger. */
export const EASE_IN = [0.3, 0, 0.8, 0.15] as const;
/** Draggable sheets settling, at DUR.travel. */
export const EASE_SHEET = [0.32, 0.72, 0, 1] as const;
/** Symmetric, for loops and things that go there and back. */
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

/** WorldStreet DS durations: fast = hover (140ms), base = state (240ms),
 *  travel = reveal (600ms). `slow` is the one value the DS does not name:
 *  sheets and modals that cross half the screen, a beat longer than a state
 *  change so the distance does not read as a jump. */
export const DUR = { fast: 0.14, base: 0.24, slow: 0.32, travel: 0.6 } as const;

/* ── menu: a popover unfolding from the corner nearest its trigger ────── */

type Origin =
	| "top-left"
	| "top-right"
	| "bottom-left"
	| "bottom-right"
	| "top"
	| "bottom"
	| "center";

const ORIGIN: Record<Origin, string> = {
	"top-left": "0% 0%",
	"top-right": "100% 0%",
	"bottom-left": "0% 100%",
	"bottom-right": "100% 100%",
	top: "50% 0%",
	bottom: "50% 100%",
	center: "50% 50%",
};

/** Spread onto the menu's container (must sit inside AnimatePresence to get
 *  the exit). `origin` is the corner closest to whatever opened it. */
export function menu(origin: Origin = "top-right") {
	const fromBelow = origin.startsWith("bottom");
	return {
		initial: { opacity: 0, scale: 0.94, y: fromBelow ? 6 : -6 },
		animate: {
			opacity: 1,
			scale: 1,
			y: 0,
			transition: { duration: 0.24, ease: EASE_OUT_EXPO },
		},
		exit: {
			opacity: 0,
			scale: 0.97,
			y: fromBelow ? 4 : -4,
			transition: { duration: DUR.fast, ease: EASE_IN },
		},
		style: { transformOrigin: ORIGIN[origin] },
	} as const;
}

/** A menu that unfolds from its corner AND cascades its children, as one
 *  variant tree: spread onto the container, then give each child
 *  `variants={staggerItem}` (rows) or `variants={staggerPop}` (emoji, chips).
 *  `pace` is the gap between children in seconds. */
export function menuStagger(origin: Origin = "top-right", pace = 0.035) {
	const fromBelow = origin.startsWith("bottom");
	return {
		variants: {
			hidden: { opacity: 0, scale: 0.94, y: fromBelow ? 6 : -6 },
			show: {
				opacity: 1,
				scale: 1,
				y: 0,
				transition: {
					duration: 0.24,
					ease: EASE_OUT_EXPO,
					staggerChildren: pace,
					delayChildren: 0.05,
				},
			},
			exit: {
				opacity: 0,
				scale: 0.97,
				transition: { duration: DUR.fast, ease: EASE_IN },
			},
		},
		initial: "hidden",
		animate: "show",
		exit: "exit",
		style: { transformOrigin: ORIGIN[origin] },
	} as const;
}

/* ── stagger: children cascading in ───────────────────────────────────── */

/** Parent. Children using `staggerItem` (or `staggerPop`) follow it. */
export const staggerParent = {
	hidden: {},
	show: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
	// Exits leave as one piece: a cascade on the way out is time the person
	// spends waiting for something they already dismissed.
	exit: {},
} as const;

/** A tighter cascade for long lists, so row 12 is not half a second late. */
export const staggerParentFast = {
	hidden: {},
	show: { transition: { staggerChildren: 0.018, delayChildren: 0.02 } },
	exit: {},
} as const;

/** A row or action: rises a few pixels as it fades in. */
export const staggerItem = {
	hidden: { opacity: 0, y: 8 },
	show: { opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT_EXPO } },
	exit: { opacity: 0, y: 4, transition: { duration: 0.1, ease: EASE_IN } },
} as const;

/** An emoji, chip or icon in a bar: scales up with a touch of overshoot. */
export const staggerPop = {
	// 0.8, not lower: nothing in an interface grows from nearly nothing.
	hidden: { opacity: 0, scale: 0.8, y: 6 },
	show: {
		opacity: 1,
		scale: 1,
		y: 0,
		transition: { duration: 0.32, ease: EASE_BACK },
	},
	exit: { opacity: 0, scale: 0.8, transition: { duration: 0.1, ease: EASE_IN } },
} as const;

/* ── pop: one small thing landing ─────────────────────────────────────── */

export const pop = {
	initial: { opacity: 0, scale: 0.8 },
	animate: { opacity: 1, scale: 1, transition: { duration: 0.3, ease: EASE_BACK_SOFT } },
	exit: { opacity: 0, scale: 0.7, transition: { duration: DUR.fast, ease: EASE_IN } },
} as const;

/* ── press: tap feedback ──────────────────────────────────────────────── */

/** For primary buttons, FABs and chips. Hover never scales (house rule);
 *  only the press does, and only a hair. */
export const press = {
	whileTap: { scale: 0.96 },
	transition: { duration: DUR.fast, ease: EASE },
} as const;

/* ── thumb: the sliding indicator of a segmented control ──────────────── */

/** Give the active indicator a shared `layoutId` and this transition.
 *  Critically damped: it arrives, it does not wobble. Springs here are
 *  always explicit stiffness/damping; duration+bounce shorthands resolve
 *  to different numbers in different libraries. */
export const thumbSpring = {
	type: "spring",
	stiffness: 520,
	damping: 38,
	mass: 0.7,
} as const;
/** Toggles, a like, a swipe settling: about 0.3s with a trace of bounce.
 *  Use springs for anything that can be re-triggered mid-flight; beziers
 *  for one-shot enters and exits; never a spring on opacity or colour. */
export const snappySpring = { type: "spring", stiffness: 439, damping: 35.6 } as const;
/** The sidebar's one sliding wash behind the active nav row (prototype
 *  port, owner 2026-12-03). The prototype's "liquid" indicator stretched
 *  across both rows and caught up over ~620ms; this is the spring that
 *  reads like it: a long, soft travel (about 0.6s to rest) with a trace of
 *  overshoot as the back edge catches up. Softer than `thumbSpring` because
 *  a nav jump can cross the whole rail, not one segment. */
export const navSlide = { type: "spring", stiffness: 170, damping: 21, mass: 1 } as const;
export const sheetSpring = { type: "spring", stiffness: 700, damping: 48 } as const;

/* ── swap: content changing in place ──────────────────────────────────── */

/** Key the element by its value, inside AnimatePresence mode="popLayout"
 *  (or "wait"), and spread this: the old value lifts out, the new rises in. */
export const swap = {
	initial: { opacity: 0, y: 6 },
	animate: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE } },
	exit: { opacity: 0, y: -6, transition: { duration: DUR.fast, ease: EASE_IN } },
} as const;

/* ── reveal: a card or section arriving on first paint ────────────────── */

/** `i` staggers siblings by index; cap it so a long page is not slow. */
export function reveal(i = 0) {
	return {
		initial: { opacity: 0, y: 12 },
		animate: {
			opacity: 1,
			y: 0,
			transition: {
				duration: 0.4,
				ease: EASE_OUT_EXPO,
				delay: Math.min(i, 8) * 0.04,
			},
		},
	} as const;
}

/* ── collapse: a region opening and closing ───────────────────────────── */

/** On a wrapper with `overflow-hidden`, inside AnimatePresence. Height is
 *  the one non-transform property here; it is what the job is. */
export const collapse = {
	initial: { height: 0, opacity: 0 },
	animate: {
		height: "auto",
		opacity: 1,
		transition: { height: { duration: DUR.slow, ease: EASE }, opacity: { duration: DUR.base, delay: 0.06 } },
	},
	exit: {
		height: 0,
		opacity: 0,
		transition: { height: { duration: DUR.base, ease: EASE_IN_OUT }, opacity: { duration: DUR.fast } },
	},
} as const;

/* ── unfold: chrome that waits for intent ─────────────────────────────── */

/*
 * The feed composer rests as one line and unfolds its secondary chrome
 * (who it goes to, the draft room) when someone reaches for it (owner
 * 2026-12-03, prototype port: `.aud` / `.reply-note`, height .35s on the
 * house curve, opacity .25s). Slower than `collapse` on purpose: this is a
 * change of mode, not a row appearing. Pass the framer reduced-motion
 * answer (`useReducedMotionConfig()`): framer's MotionConfig only stills
 * transforms, and height and opacity would otherwise still play.
 */
export const DUR_UNFOLD = 0.35;

/** Transition for a value (e.g. a min-height) that rides the unfold. */
export function unfoldTransition(reduced = false) {
	return reduced ? { duration: 0 } : { duration: DUR_UNFOLD, ease: EASE };
}

/** On a wrapper with `overflow-hidden`, inside AnimatePresence. */
export function unfold(reduced = false) {
	if (reduced) {
		return {
			initial: { height: "auto", opacity: 1 },
			animate: { height: "auto", opacity: 1, transition: { duration: 0 } },
			exit: { height: 0, opacity: 0, transition: { duration: 0 } },
		} as const;
	}
	return {
		initial: { height: 0, opacity: 0 },
		animate: {
			height: "auto",
			opacity: 1,
			transition: {
				height: { duration: DUR_UNFOLD, ease: EASE },
				opacity: { duration: 0.25, delay: 0.05 },
			},
		},
		exit: {
			height: 0,
			opacity: 0,
			transition: {
				height: { duration: DUR_UNFOLD, ease: EASE },
				opacity: { duration: DUR.fast },
			},
		},
	} as const;
}

/* ── morph: the one-line SVG art (src/lib/morph) ──────────────────────── */

/*
 * The morph driver writes an SVG path's `d` on requestAnimationFrame, which
 * framer cannot do, so these are numbers for that driver, not framer props.
 * They are the signed-off spec of "The Signal" (Space Voice setup, owner
 * 2026-10-14): a change travels down the line like a signal down a cable.
 */

/** Travel for a morphing outline: a firm start and a long settle. */
export const EASE_MORPH = [0.7, 0, 0.16, 1] as const;
/** Small parts landing in a morph: about 5% overshoot. */
export const EASE_MORPH_SETTLE = [0.62, 0, 0.22, 1.28] as const;
/** Clock hands turning about their centre: a quick start and a small
 *  settle past the mark, the way a real movement lands. */
export const EASE_MORPH_TURN = [0.5, 0, 0.2, 1.08] as const;
/** An idle beat caught mid-loop easing back to rest when a morph starts. */
export const EASE_MORPH_HOME = [0.2, 0.8, 0.2, 1] as const;

/** Morph timing in MILLISECONDS (unlike DUR): the driver runs on rAF time. */
export const MORPH = {
	/** How long the change takes to sweep the whole drawing, by direction:
	 *  left to right along x, clockwise by angle (rings), centre out by
	 *  radius (the spiral). Rings and the spiral close on a shorter sweep so
	 *  the line never stretches thin while it coils. */
	sweep: { x: 420, angle: 260, radius: 300 },
	/** Each point's own trip once the sweep reaches it. */
	point: 640,
	/** Gap between parts in a scene with no sweep. */
	stagger: 24,
	/** A part folding away takes this share of `point`. */
	foldShare: 0.8,
	/** Arrivals fade in over this share of their trip, departures out over this. */
	fadeIn: 0.55,
	fadeOut: 0.45,
	/** Reduced motion: every change is a crossfade between still scenes. */
	crossfade: 220,
	/** An idle beat easing home when a morph interrupts it. */
	home: 320,
	/** After landing, before the idle beats and live carriers start. */
	rest: 40,
} as const;

/* ── pulse: the one feedback pill (prototype port, owner 2026-12-03) ───── */

/*
 * Every toast, the notification island and the feed's "N new posts" note
 * share ONE pill at the top of the column (src/components/ui/Toast). Its
 * motion is the prototype's (design-ref/PROTOTYPE-NOTES.md 3.13):
 * - enters like a bead of liquid dropping in: narrow and tall, it lands
 *   wide and short, then settles (660ms);
 * - a new message never stacks: the SAME pill morphs its size (framer
 *   `layout`, 420ms on the bounce-settle curve) while the new words fade in
 *   from a slight blur, 110ms behind the resize;
 * - leaves up and inward, accelerating, with a blur (340ms).
 * Reduced motion (either trigger): a plain fade, no blur, no size morph.
 */

/** The bead drop: a firm start that lands soft. */
export const EASE_BEAD = [0.25, 0.9, 0.3, 1] as const;
/** About 6% overshoot on a size change: FLIP reorders, the Pulse resizing. */
export const EASE_SETTLE = [0.3, 1.2, 0.5, 1] as const;
/** Draining away: slow to start, gone fast. */
export const EASE_DRAIN = [0.5, 0, 0.75, 0] as const;

/** Not `as const`: framer wants mutable keyframe arrays. */
export const pulse = {
	/** On the pill's outer shell, inside AnimatePresence. */
	shell: {
		initial: { opacity: 0, y: -26, scaleX: 0.32, scaleY: 1.25, filter: "blur(6px)" },
		animate: {
			opacity: [0, 1, 1, 1],
			y: [-26, 3, -1, 0],
			scaleX: [0.32, 1.07, 0.98, 1],
			scaleY: [1.25, 0.9, 1.03, 1],
			filter: ["blur(6px)", "blur(0px)", "blur(0px)", "blur(0px)"],
			transition: { duration: 0.66, ease: EASE_BEAD, times: [0, 0.5, 0.76, 1] },
		},
		exit: {
			opacity: 0,
			y: -14,
			scaleX: 0.55,
			scaleY: 0.8,
			filter: "blur(8px)",
			transition: { duration: 0.34, ease: EASE_DRAIN },
		},
		style: { transformOrigin: "50% 0%" },
	},
	/** The size morph between two messages (the pill's `layout` transition). */
	resize: { duration: 0.42, ease: EASE_SETTLE },
	/** The words inside, keyed per message, in AnimatePresence popLayout. */
	content: {
		initial: { opacity: 0, scale: 0.96, filter: "blur(4px)" },
		animate: {
			opacity: 1,
			scale: 1,
			filter: "blur(0px)",
			transition: { duration: 0.3, delay: 0.11, ease: EASE },
		},
		exit: { opacity: 0, transition: { duration: 0.1, ease: EASE_IN } },
	},
	/** Reduced motion: every phase is a fade. */
	fade: {
		initial: { opacity: 0 },
		animate: { opacity: 1, transition: { duration: DUR.base } },
		exit: { opacity: 0, transition: { duration: DUR.fast } },
	},
};

/**
 * Page transitions with the shell held still (owner 2026-12-03, prototype
 * port, PROTOTYPE-NOTES 3.1 `vt-in2`): the main column's content slides
 * 18px and sheds a 5px blur while it fades in. WAAPI values (ms, a CSS
 * easing string) because `useRouteTransition` animates the live element
 * with `el.animate`, never a remount. `easing` is `EASE` as CSS.
 */
export const PAGE_IN = {
	duration: 600,
	delay: 60,
	distance: 18,
	blur: 5,
	easing: `cubic-bezier(${EASE.join(",")})`,
} as const;

/* ── disclose: a row that opens in place ──────────────────────────────── */

/*
 * Progressive disclosure (owner 2026-12-03, prototype port: notification
 * and trend rows open in place instead of navigating). The row's height
 * rides `unfold()`; these are the things inside it. Children rise 8px,
 * 420ms on the house curve, 120ms after the row starts opening and 60ms
 * apart; faces fan out into a list of names, 600ms, 70ms per face. Pass
 * `useReducedMotionConfig()`: reduced motion gets them already in place.
 */

/** A child of an opened row (`i` = its order inside the detail). */
export function discloseItem(i = 0, reduced = false) {
	if (reduced) return { initial: false as const, animate: { opacity: 1, y: 0 } };
	return {
		initial: { opacity: 0, y: 8 },
		animate: {
			opacity: 1,
			y: 0,
			transition: { duration: 0.42, ease: EASE, delay: 0.12 + Math.min(i, 6) * 0.06 },
		},
	};
}

/** One face of a stack fanning out into a list of names (`j` = its place). */
export function fanFace(j = 0, reduced = false) {
	if (reduced) return { initial: false as const, animate: { opacity: 1, x: 0, scale: 1 } };
	return {
		initial: { opacity: 0, x: -12, scale: 0.9 },
		animate: {
			opacity: 1,
			x: 0,
			scale: 1,
			transition: { duration: DUR.travel, ease: EASE, delay: 0.1 + Math.min(j, 7) * 0.07 },
		},
	};
}

/* ── post actions: rolling counts and the person's own taps ───────────── */

/*
 * Prototype port (owner 2026-12-03, PROTOTYPE-NOTES 3.5, 3.6, 3.8). This
 * overrides the old "like only settles 0.98 to 1" budget for the PERSON'S
 * OWN taps: a like squashes and bursts, a repost spins, a save drops in.
 * Counts that change because of other people only roll (`roll`), never pop.
 * Every one of these is skipped under reduced motion at the call site
 * (`useReducedMotionConfig`): no burst, no spin, no drop, numbers swap.
 */

/** A count rolling: old and new move together in one clipped cell, the new
 *  one from below when the number goes up, from above when it goes down.
 *  Pass the direction (1 up, -1 down) as AnimatePresence `custom`. */
export const roll = {
	initial: (d: number) => ({ y: `${d * 90}%`, opacity: 0 }),
	animate: { y: "0%", opacity: 1, transition: { duration: 0.32, ease: EASE } },
	exit: (d: number) => ({
		y: `${-d * 90}%`,
		opacity: 0,
		transition: { duration: 0.28, ease: EASE },
	}),
};

/** Your own like: the heart squashes, overshoots and lands (560ms). */
export const likeSquash = {
	initial: { scale: 1 },
	animate: {
		scale: [1, 0.55, 1.3, 1],
		transition: { duration: 0.56, ease: EASE, times: [0, 0.22, 0.6, 1] },
	},
};

/** Your own unlike, unrepost or unsave: a plain settle, no flourish. */
export const tapSettle = {
	initial: { scale: 0.98 },
	animate: { scale: 1, transition: { duration: 0.2, ease: EASE } },
};

/** The like burst around the heart: one ring and eight dots, danger ink. */
export const LIKE_BURST = {
	dots: 8,
	/** Dot travel in px, alternating near and far. */
	radius: [16, 20] as const,
	ring: { duration: 0.52, ease: EASE_OUT_EXPO },
	dot: { duration: 0.56, delay: 0.08, ease: EASE },
} as const;

/** A one-shot wash behind your own like or save, fading out. */
export const tapWash = {
	initial: { opacity: 0.7 },
	animate: { opacity: 0, transition: { duration: DUR.slow, ease: EASE } },
};

/** Your own repost: the arrows turn half a revolution and settle. */
export const repostSpin = {
	initial: { rotate: 0 },
	animate: { rotate: 180, transition: { duration: 0.48, ease: EASE_BACK_SOFT } },
};

/** Your own save: the bookmark drops into place from 6px up and settles. */
export const bookmarkDrop = {
	initial: { y: -6, scale: 0.85 },
	animate: {
		y: [-6, 1, 0],
		scale: [0.85, 1.08, 1],
		transition: { duration: 0.42, ease: EASE, times: [0, 0.6, 1] },
	},
};

/** New and own posts growing into the feed (WAAPI: ms and a CSS easing),
 *  then a brand wash that fades (the `ws-fresh` keyframes, 2.6s). */
export const FRESH_GROW = {
	duration: 460,
	stagger: 70,
	rise: 10,
	scale: 0.985,
	easing: `cubic-bezier(${EASE.join(",")})`,
	/** How long the wash lasts, so the caller can drop the flag after. */
	wash: 2600,
} as const;

/* ── rail: banners, wallet, weekly vote (prototype port, 2026-12-03) ─────
 * The WorldStreet banners are scroll-driven, not timed: a card's distance
 * from the active slot (in card steps, 0..1) maps to its scale and dim, and
 * the art drifts a few px against the scroll. Reduced motion (either
 * trigger): none of it, every card at rest. */
export const PROMO_STRIP = {
	/** A card one step away from the active slot. */
	sideScale: 0.93,
	sideOpacity: 0.62,
	/** The art's drift per card step, in px, against the scroll. */
	parallaxPx: 14,
	/** The art's overscale so the drift never shows the card's edge. */
	artScale: 1.1,
	/** The dots: resting width, and the active pill's width, in px (the
	 *  prototype's 6px dots, Round 2). */
	dot: 6,
	dotActive: 28,
} as const;

/** The wallet's hide-balance blur, in place (nothing moves, only blurs). */
export const BALANCE_BLUR = { px: 10, duration: 0.35 } as const;

/** A balance counting up after a credit: 1.1s on an ease-out quart. Never
 *  on first render; instant under reduced motion. */
export const COUNT_UP = { ms: 1100 } as const;
export const easeOutQuart = (k: number) => 1 - (1 - k) ** 4;

/** The ballot landing in the pill on the person's own vote: drops from
 *  above, small and faded, lands a touch big, settles. */
export const EASE_BALLOT = [0.34, 1.28, 0.64, 1] as const;
export const ballotDrop = {
	initial: { opacity: 0, y: -10, scale: 0.6 },
	animate: {
		opacity: [0, 1, 1],
		y: [-10, 2, 0],
		scale: [0.6, 1.15, 1],
		transition: { duration: 0.52, ease: EASE_BALLOT, times: [0, 0.6, 1] },
	},
};

/** A refused action (a spent free vote): a short sideways shake. */
export const shake = {
	x: [0, -4, 4, -2, 0],
	transition: { duration: 0.3, ease: EASE_IN_OUT },
};

/** Leaderboard rows re-sorting after a vote: the `layout` transition. */
export const rankReorder = { duration: 0.56, ease: EASE_SETTLE } as const;

/** The rail's Align pill (Round 2, the prototype's `.align`): on a toggle
 *  its width springs from Align to Aligned (WAAPI, ms) and the new label
 *  rises 6px into place. One button, one shot; skipped under reduced
 *  motion. */
export const ALIGN_MORPH = {
	width: { ms: 380, ease: EASE_SETTLE },
	label: { ms: 260, rise: 6, ease: EASE },
} as const;

/* ── opens out of what you tapped (owner 2026-12-03, prototype port) ──── */

/**
 * PROTOTYPE-NOTES 3.2 (post hero), 3.10 (compose pours out of the Post
 * button) and 3.15 (story grows out of its ring). These surfaces animate the
 * live element with WAAPI (`el.animate`), from a rect measured at the
 * moment of the tap (`src/lib/origin.ts`), so the values are ms and CSS
 * easing strings. Transform, opacity and clip-path only. Reduced motion:
 * every one becomes a plain fade of `OPEN_FROM.fade`.
 */
export const cssEase = (c: readonly number[]) => `cubic-bezier(${c.join(",")})`;
/** The compose window pouring out of its button: a long glide that lands
 *  with a small overshoot (carried by the 60% keyframe, not the curve). */
export const EASE_POUR = [0.22, 0.95, 0.3, 1] as const;
/** ...and draining back into it. */
export const EASE_POUR_BACK = [0.5, 0, 0.2, 1] as const;
/** A story card growing out of its ring. */
export const EASE_GROW = [0.2, 0.9, 0.25, 1] as const;

export const OPEN_FROM = {
	/** Post layer: grows out of the card, returns onto it. */
	postOpen: 560,
	postClose: 460,
	/** Post layer with no card to come from or return to: fade + 12px. */
	postPlain: 240,
	/** The opened view's content trails the frame. */
	contentDelay: 120,
	contentIn: 380,
	/** Story viewer out of / back into its ring. */
	storyOpen: 440,
	storyClose: 360,
	/** Story viewer closing with no ring on screen: drop 40px, shrink. */
	storyPlain: 240,
	/** Compose window pour (in) and drain (out). */
	pourOpen: 660,
	pourClose: 470,
	/** The button-coloured flash the panel starts as. */
	pourFlash: 460,
	/** Contents rise in after the pour: delay + i * step, then the run. */
	pourContentDelay: 200,
	pourContentStep: 35,
	pourContentIn: 420,
	pourContentOut: 160,
	/** The opener springing back after the window drains into it. */
	pourLand: 460,
	/** Reduced motion, every surface. */
	fade: 140,
} as const;

/** The folded sidebar's label tooltip (owner 2026-12-05): a soft slide in
 *  from the rail, quicker out. `RAIL_TIP_DELAY` (ms) is the hover wait;
 *  moving from one icon to the next while a tip shows swaps it at once. */
export const RAIL_TIP_DELAY = 120;
export const railTip = {
	initial: { opacity: 0, x: -6 },
	animate: { opacity: 1, x: 0, transition: { duration: DUR.base, ease: EASE_OUT_EXPO } },
	exit: { opacity: 0, x: -3, transition: { duration: DUR.fast * 0.7, ease: EASE_IN } },
} as const;
