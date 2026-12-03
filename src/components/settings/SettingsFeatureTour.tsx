"use client";

import { X } from "@phosphor-icons/react";
import {
	ArrowLeft as PhArrowLeft,
	ArrowRight as PhArrowRight,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import Image from "next/image";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  OverlayPanel,
  OverlayScrim,
  useOverlayDismiss,
} from "@/components/ui/Overlay";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { DEFAULT_PALETTE, PALETTES } from "@/data/palettes";
import { motionReduced } from "@/lib/motion";
import { useTourSeen } from "@/lib/use-tour-seen";
import { staggerParent, staggerPop, thumbSpring } from "@/lib/motion-presets";
import { withThemeTransition } from "@/lib/theme-transition";

const SEEN_KEY = "ws-settings-whats-new-v1";
const WELCOME_SEEN_KEY = "ws-social-welcome-v1";

const EASE = [0.2, 0, 0, 1] as const;
const EASE_IN = [0.5, 0, 0.9, 0.4] as const;
const CAROUSEL = { duration: 0.75, ease: EASE };
const DRIFT = 8;

const SLIDES = [
  {
    key: "palette",
    image: "/images/features/settings/palette-light-v2.webp",
    darkImage: "/images/features/settings/palette-dark-v2.webp",
    lightGround: "#fcf5ea",
    darkGround: "#1c1c1c",
    alt: "Seven colour swatches with matching interface accents",
    title: "Make it yours.",
    body: "Choose from seven colours and WorldSpace follows, from buttons and tabs to links and highlights.",
  },
  {
    key: "search",
    image: "/images/features/settings/search-light-v1.webp?v=gold",
    darkImage: "/images/features/settings/search-dark-v1.webp?v=gold",
    lightGround: "#fcf4ec",
    darkGround: "#1a1a1a",
    alt: "A magnifier finding one highlighted settings row",
    title: "Find any setting by name.",
    body: "Search for what you need, like “dark”, “blocked accounts” or “text size”. We’ll take you straight there and highlight it.",
  },
  {
    key: "overview",
    image: "/images/features/settings/glance-light-v1.webp?v=gold",
    darkImage: "/images/features/settings/glance-dark-v1.webp?v=gold",
    lightGround: "#fcf7eb",
    darkGround: "#181818",
    alt: "Four settings summary tiles and three value rows",
    title: "Everything at a glance.",
    body: "See what your settings are set to before you open them: Dark. 100%. English. All on.",
  },
  {
    key: "reading",
    image: "/images/features/settings/read-light-v1.webp?v=gold",
    darkImage: "/images/features/settings/read-dark-v1.webp?v=gold",
    lightGround: "#fcf7eb",
    darkGround: "#171717",
    alt: "One message bubble shown at three increasing text sizes",
    title: "Read it your way.",
    body: "Set app text from 90% to 175%, size messages separately, or turn on high contrast, bold text, colour-vision support and reduced motion.",
  },
  {
    key: "data",
    image: "/images/features/settings/data-light-v1.webp?v=gold",
    darkImage: "/images/features/settings/data-dark-v1.webp?v=gold",
    lightGround: "#fcf6ef",
    darkGround: "#1d1d1d",
    alt: "A paused video and images reducing in upload size",
    title: "Spend less data.",
    body: "Control data saver, video autoplay and photo upload quality in one place. Make WorldSpace as light as your connection needs.",
  },
  {
    key: "sync",
    image: "/images/features/settings/sync-light-v1.webp?v=gold",
    darkImage: "/images/features/settings/sync-dark-v1.webp?v=gold",
    lightGround: "#fcf7eb",
    darkGround: "#181818",
    alt: "Matching preferences connected by a synchronisation orbit",
    title: "Set it once. It follows you.",
    body: "Your colour, text, accessibility, privacy and data choices are saved to your account, so WorldSpace feels familiar on every device you sign in to.",
  },
] as const;

const copy = {
  hidden: { opacity: 0, y: 10 },
  enter: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
  leave: { opacity: 0, y: -8, transition: { duration: 0.2, ease: EASE_IN } },
};

// Word by word (owner 2026-09-21): the headline's words rise out of their
// own masks, then the line under it follows the same way, quicker and
// closer together because there are four times as many of them. On the way
// out everything leaves faster than it came, last word first.
const block = {
  hidden: {},
  enter: { transition: { staggerChildren: 0.045, delayChildren: 0.1 } },
  leave: { transition: { staggerChildren: 0.012, staggerDirection: -1 } },
};
const line = {
  hidden: {},
  enter: { transition: { staggerChildren: 0.016 } },
  leave: { transition: { staggerChildren: 0.004, staggerDirection: -1 } },
};
const word = {
  hidden: { y: "115%" },
  enter: { y: "0%", transition: { duration: 0.6, ease: EASE } },
  leave: { y: "-115%", transition: { duration: 0.22, ease: EASE_IN } },
};
const smallWord = {
  hidden: { y: "110%", opacity: 0 },
  enter: { y: "0%", opacity: 1, transition: { duration: 0.45, ease: EASE } },
  leave: { y: "-60%", opacity: 0, transition: { duration: 0.16, ease: EASE_IN } },
};
const MASK =
  "-mb-[0.14em] inline-block overflow-hidden pb-[0.14em] align-bottom";

const controls = {
  hidden: { opacity: 0, y: 12 },
  enter: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: EASE, delay: 0.3 },
  },
  leave: { opacity: 0, y: 8, transition: { duration: 0.18, ease: EASE_IN } },
};

const roll = {
  from: (direction: number) => ({ y: `${direction * 100}%`, opacity: 0 }),
  to: { y: "0%", opacity: 1, transition: { duration: 0.4, ease: EASE } },
  out: (direction: number) => ({
    y: `${direction * -100}%`,
    opacity: 0,
    transition: { duration: 0.22, ease: EASE_IN },
  }),
};

/** One-time release carousel for the rebuilt Settings experience. */
export function SettingsFeatureTour() {
  const { resolvedTheme } = useTheme();
  const { prefs, setPrefs } = usePreferences();
  const palette = prefs.appearance.palette;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);

  // Seen once per ACCOUNT, not once per browser (owner 2026-09-21): the
  // answer lives on the profile, so nothing opens until it has loaded.
  const tour = useTourSeen(SEEN_KEY);
  const welcome = useTourSeen(WELCOME_SEEN_KEY);
  const { ready, seen } = tour;
  const welcomed = welcome.seen;
  useEffect(() => {
    if (!ready || seen) return;
    let timer = 0;
    const reveal = () => {
      if (!welcomed || document.querySelector('[role="dialog"]')) {
        timer = window.setTimeout(reveal, 900);
        return;
      }
      setOpen(true);
    };
    timer = window.setTimeout(reveal, 700);
    return () => window.clearTimeout(timer);
  }, [ready, seen, welcomed]);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDirection(1);
    setLeaving(false);
    leavingRef.current = false;
  }, [open]);

  // Replay on request: /settings#whats-new opens the card whatever the
  // account remembers, the way the welcome tour can be replayed from the
  // palette. The hash is spent at once so a reload does not reopen it.
  useEffect(() => {
    const replay = () => {
      if (window.location.hash !== "#whats-new") return;
      history.replaceState(null, "", window.location.pathname);
      setOpen(true);
    };
    replay();
    window.addEventListener("hashchange", replay);
    return () => window.removeEventListener("hashchange", replay);
  }, []);

  const markSeen = tour.markSeen;
  const close = useCallback(() => {
    markSeen();
    setOpen(false);
  }, [markSeen]);

  const requestClose = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    window.setTimeout(close, motionReduced() ? 0 : 320);
  }, [close]);

  const goTo = useCallback((next: number) => {
    setStep((current) => {
      const bounded = Math.max(0, Math.min(SLIDES.length - 1, next));
      if (bounded !== current) setDirection(bounded > current ? 1 : -1);
      return bounded;
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") goTo(step + 1);
      if (event.key === "ArrowLeft") goTo(step - 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, open, step]);

  useOverlayDismiss(open, requestClose);

  const onPanEnd = (_: unknown, info: PanInfo) => {
    const far = Math.abs(info.offset.x) > 56;
    const fast = Math.abs(info.velocity.x) > 420;
    if (!far && !fast) return;
    goTo(step + (info.offset.x < 0 ? 1 : -1));
  };

  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;
  const phase = leaving ? "leave" : "enter";

  return (
    <AnimatePresence>
      {open && (
        <>
          <OverlayScrim onClose={requestClose} label="Close what's new" />
          <OverlayPanel
            variant="sheet"
            label="What's new in Settings"
            ground="none"
            className="transition-colors duration-[600ms] sm:w-[min(600px,94vw)]"
            dragClose={close}
            style={{
              backgroundColor:
                resolvedTheme === "light"
                  ? current.lightGround
                  : current.darkGround,
            }}
          >
            <div className="min-h-0 overflow-y-auto">
              {/* The artwork runs 28px further down than its 16:9, under the
                  text section's curved top (owner 2026-09-21): corners that
                  opened onto bare ground looked scanty. The two spacers give
                  the box its height; the track fills it. */}
              <motion.div
                className="relative shrink-0 touch-pan-y overflow-hidden bg-inherit"
                initial={{ opacity: 0, scale: 1.05 }}
                animate={
                  leaving
                    ? { opacity: 0, scale: 1.02 }
                    : { opacity: 1, scale: 1 }
                }
                transition={{ duration: leaving ? 0.3 : 0.8, ease: EASE }}
                onPanEnd={onPanEnd}
              >
                <div aria-hidden className="aspect-[16/9]" />
                <div aria-hidden className="h-7" />
                <motion.div
                  className="absolute inset-y-0 left-0 flex"
                  style={{ width: `${SLIDES.length * 100}%` }}
                  initial={false}
                  animate={{ x: `${(-step * 100) / SLIDES.length}%` }}
                  transition={CAROUSEL}
                >
                  {SLIDES.map((slide, index) => (
                    <div
                      key={slide.key}
                      className="relative h-full overflow-hidden"
                      style={{ width: `${100 / SLIDES.length}%` }}
                      aria-hidden={index !== step}
                    >
                      <motion.div
                        className="absolute inset-0"
                        initial={false}
                        animate={{
                          x: `${(index - step) * -DRIFT}%`,
                          scale: 1 + (Math.abs(index - step) * DRIFT * 2) / 100,
                        }}
                        transition={CAROUSEL}
                      >
                        <Image
                          src={
                            resolvedTheme === "light"
                              ? slide.image
                              : slide.darkImage
                          }
                          alt={slide.alt}
                          fill
                          sizes="(max-width: 640px) 94vw, 600px"
                          className="pointer-events-none select-none object-cover object-center"
                          draggable={false}
                          priority={index === 0}
                        />
                        {/* The art wears the chosen colour (owner
                            2026-09-21). It is paper-cut greys with ONE
                            saturated accent, so a `hue` blend moves only
                            that accent to the brand's hue: a grey has no
                            saturation for the blend to act on. Skipped on
                            the default, where the art is already right;
                            under Mono the accent goes grey, which is the
                            honest picture of Mono. */}
                        {/* Not on the colour slide: its fan IS seven different
                            colours, and one hue over it turned the whole fan
                            gold, which is the opposite of its point. */}
                        {palette !== DEFAULT_PALETTE && slide.key !== "palette" && (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-0 mix-blend-hue"
                            style={{ background: "var(--ws-brand-primary)" }}
                          />
                        )}
                      </motion.div>
                    </div>
                  ))}
                </motion.div>

                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="Close what's new"
                  className="absolute right-3 top-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill bg-surface text-primary shadow-nav transition-colors hover:bg-raised"
                >
                  <X size={18} />
                </button>
              </motion.div>

              <div
                className="relative -mt-7 min-h-[196px] rounded-t-3xl bg-surface px-5 pb-6 pt-7 sm:px-8 sm:pt-8"
                aria-live="polite"
              >
                <AnimatePresence mode="wait" initial>
                  <motion.div
                    key={current.key}
                    variants={block}
                    initial="hidden"
                    animate={phase}
                    exit="leave"
                  >
                    <h2 aria-label={current.title} className="max-w-[20ch] font-display text-[calc(28px*var(--ws-fs))] font-semibold leading-[1.15] tracking-[-0.02em] text-primary sm:text-[calc(32px*var(--ws-fs))]">
                      {current.title.split(" ").map((w, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: words are positional
                        <span key={i} aria-hidden className={`${MASK} mr-[0.26em]`}>
                          <motion.span className="inline-block" variants={word}>
                            {w}
                          </motion.span>
                        </span>
                      ))}
                    </h2>
                    <motion.p variants={line} aria-label={current.body} className="mt-3 max-w-[54ch] font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted">
                      {current.body.split(" ").map((w, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: words are positional
                        <span key={i} aria-hidden className={`${MASK} mr-[0.28em]`}>
                          <motion.span className="inline-block" variants={smallWord}>
                            {w}
                          </motion.span>
                        </span>
                      ))}
                    </motion.p>
                    {/* Try it here (owner 2026-09-21): the seven colours, live.
                        Picking one recolours the app behind the card, the
                        button below and the artwork above, which is the whole
                        pitch of this slide made true on the spot. */}
                    {current.key === "palette" && (
                      <motion.div
                        role="radiogroup"
                        aria-label="App colour"
                        variants={staggerParent}
                        initial="hidden"
                        animate="show"
                        className="-ml-2 mt-4 flex"
                      >
                        {PALETTES.map((p) => {
                          const on = p.id === palette;
                          const sw = p[resolvedTheme === "light" ? "light" : "dark"];
                          return (
                            <motion.button
                              key={p.id}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              aria-label={p.label}
                              title={p.label}
                              variants={staggerPop}
                              whileTap={{ scale: 0.9 }}
                              onClick={(e) => {
                                if (on) return;
                                withThemeTransition(
                                  () => setPrefs({ appearance: { palette: p.id } }),
                                  e,
                                );
                              }}
                              className="relative flex size-10 cursor-pointer items-center justify-center rounded-pill"
                            >
                              {on && (
                                <motion.span
                                  layoutId="tour-palette-ring"
                                  transition={thumbSpring}
                                  className="absolute inset-[4px] rounded-pill border-2 border-primary"
                                />
                              )}
                              <span
                                className={`block size-6 rounded-pill ${p.id === "mono" ? "border border-hairline" : ""}`}
                                style={{ background: sw.fill }}
                              />
                            </motion.button>
                          );
                        })}
                      </motion.div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            <motion.div
              className="flex shrink-0 items-center gap-3 bg-surface px-5 pb-6 pt-2 sm:px-8"
              variants={controls}
              initial="hidden"
              animate={phase}
            >
              <button
                type="button"
                onClick={() => goTo(step - 1)}
                disabled={step === 0}
                aria-label="Previous feature"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-[background-color,color,opacity] duration-[240ms] hover:bg-primary/10 disabled:cursor-default disabled:opacity-30"
              >
                <PhArrowLeft size={17} />
              </button>

              <output
                className="flex flex-1 items-center font-sans text-[calc(13px*var(--ws-fs))] tabular-nums text-muted"
                aria-label={`${step + 1} of ${SLIDES.length}`}
              >
                <span
                  aria-hidden
                  className="relative inline-flex h-[1.5em] w-[1.35em] overflow-hidden"
                >
                  <AnimatePresence initial={false} custom={direction}>
                    <motion.span
                      key={step}
                      custom={direction}
                      variants={roll}
                      initial="from"
                      animate="to"
                      exit="out"
                      className="absolute inset-0 flex items-center"
                    >
                      {String(step + 1).padStart(2, "0")}
                    </motion.span>
                  </AnimatePresence>
                </span>
                <span aria-hidden className="mx-1.5 text-subtle">
                  /
                </span>
                <span aria-hidden>
                  {String(SLIDES.length).padStart(2, "0")}
                </span>
              </output>

              <motion.button
                layout
                type="button"
                onClick={() => (isLast ? requestClose() : goTo(step + 1))}
                transition={{ layout: { duration: 0.4, ease: EASE } }}
                className="group flex h-12 min-w-32 cursor-pointer items-center justify-center gap-3 overflow-hidden rounded-pill bg-brand px-6 font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-brand-on transition-[box-shadow] hover:glow-cta active:translate-y-px"
              >
                <span>{isLast ? "Let's go" : "Continue"}</span>
                {!isLast && (
                  <PhArrowRight
                    size={17}
                    className="transition-transform duration-[320ms] group-hover:translate-x-0.5"
                  />
                )}
              </motion.button>
            </motion.div>
          </OverlayPanel>
        </>
      )}
    </AnimatePresence>
  );
}
