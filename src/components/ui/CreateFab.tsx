"use client";

import { usePostLayerOpen } from "@/components/feed/PostLayer";

import { mainScroller } from "@/lib/utils";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppPathname } from "@/i18n/useAppPathname";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  Broadcast,
  Camera,
  Waveform,
  NotePencil,
  PencilSimple,
  Plus,
  CaretRight,
} from "@phosphor-icons/react";
import { HaloChip, HaloChips, HaloRow, haloPanel } from "@/components/ui/Halo";
import { VividOrb } from "@/components/vivid/VividOrb";
import {
  GoLiveSheet,
  type GoLivePreset,
} from "@/components/feed/GoLiveSheet";
import { OverlayScrim, useOverlayDismiss } from "@/components/ui/Overlay";
import { listPresetsAction } from "@/lib/creator.actions";
import { liveSessionAtom } from "@/store/live.atom";
import { DraftsSheet } from "@/components/ui/DraftsSheet";
import { draftsAtom, draftsOpenAtom } from "@/store/drafts.atom";
import {
  composeOpenAtom,
  goLiveOpenAtom,
  storyStudioSignalAtom,
} from "@/store/ui.atom";
import { useT } from "@/i18n/client";
import { DUR, EASE, press, snappySpring } from "@/lib/motion-presets";
import clsx from "clsx";
import { navCollapsedAtom } from "@/components/MobileBottomNav";
import {
  fabShownAtom,
  navShownAtom,
  phoneDock,
  roomPillShownAtom,
} from "@/lib/phone-dock";

/**
 * The create FAB — one floating entry point for everything you can make:
 * post, story, live, space, drafts. Replaces the Go Live pill that used to
 * sit on the tab bar and the live/media icons in the composer toolbar.
 *
 * Mounted in the root layout, OUTSIDE app/template.tsx: a fixed element
 * inside the template's transient transform gets trapped by it.
 */
export function CreateFab() {
  const t = useT();
  const router = useRouter();
  const pathname = useAppPathname();
  const reduced = useReducedMotionConfig();

  const [open, setOpen] = useState(false);
  // The FAB stays out of the way until you've scrolled past the composer —
  // at the top of the feed the composer IS the create surface.
  const [visible, setVisible] = useState(false);
  const [goLive, setGoLive] = useAtom(goLiveOpenAtom);
  const [preset, setPreset] = useState<GoLivePreset | null>(null);
  const liveNow = useAtomValue(liveSessionAtom);

  useEffect(() => {
    (async () => {
      const res = await listPresetsAction();
      if (!res.success) return;
      const def = res.presets.find((p: any) => p.isDefault) ?? res.presets[0];
      if (def)
				setPreset({
					category: def.category,
					source: def.source,
					notifyFollowers: def.notifyFollowers,
				});
    })();
  }, []);
  const setDraftsOpen = useSetAtom(draftsOpenAtom);
  const setComposeOpen = useSetAtom(composeOpenAtom);
  const setStorySignal = useSetAtom(storyStudioSignalAtom);
  const drafts = useAtomValue(draftsAtom);
  // X's corner (owner 2026-12-05): on a phone the plus rides above the full
  // tab bar (64px bar + a 12px gap) and drops level with the bar's folded
  // circle when you scroll down.
  const navCollapsed = useAtomValue(navCollapsedAtom);
  const navShown = useAtomValue(navShownAtom);
  const roomPill = useAtomValue(roomPillShownAtom);
  const setFabShown = useSetAtom(fabShownAtom);

  // Routes that bring their own full-screen chrome — no floating create.
  // Reading a post, the button steps aside with the bottom bar.
  const postOpen = usePostLayerOpen();
  const immersive =
    postOpen ||
    pathname.startsWith("/post/") ||
    pathname === "/live" ||
    pathname.startsWith("/live/") ||
    // The inbox has its own floating button (new chat); two stacked on the
    // same corner of a phone was the owner's "why is the fab that way".
    pathname === "/messages" ||
    pathname.startsWith("/messages/") ||
    // Settings is for changing things, not posting: the button sat on top
    // of the last rows of the phone hub and of every right-edge control.
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname.startsWith("/sign-in") ||
    pathname.startsWith("/sign-up") ||
    pathname.startsWith("/onboarding");

  // When the plus shows (owner 2026-12-03, prototype port, round 3: "bottom
  // right shows only the Vivid button; the gold + appears once the feed
  // composer has scrolled out of view"). The sidebar's Post button is gone,
  // so the plus is the way to post from anywhere else:
  // - a phone: always (it is THE create entry point there);
  // - a page with the feed composer in its column (Home, a community): only
  //   while that composer is out of view, watched with an
  //   IntersectionObserver against #ws-main-scroll;
  // - any other page: always.
  // The composer mounts after the feed's first read, and a tab switch can
  // remount it, so a MutationObserver re-finds it; the ComposeSheet's own
  // composer is portalled outside the scroller and never counts.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    let composerOut = true;
    let watched: Element | null = null;
    let io: IntersectionObserver | null = null;

    const apply = () => {
      const show = mq.matches || !watched || composerOut;
      setVisible(show);
      if (!show) setOpen(false);
    };

    const scroller = mainScroller();
    const root = scroller instanceof Window ? null : scroller;

    const find = () => {
      const el = root
        ? root.querySelector("#post-composer-input")
        : null;
      if (el === watched) return;
      io?.disconnect();
      io = null;
      watched = el;
      composerOut = true;
      if (el) {
        io = new IntersectionObserver(
          (entries) => {
            const entry = entries[entries.length - 1];
            composerOut = !entry.isIntersecting;
            apply();
          },
          { root, threshold: 0 },
        );
        io.observe(el);
        // Wait for the observer's first answer before showing anything,
        // so the plus never flashes on at the top of Home.
        composerOut = false;
      }
      apply();
    };

    find();
    const mo = root ? new MutationObserver(find) : null;
    if (root && mo) mo.observe(root, { childList: true, subtree: true });
    mq.addEventListener("change", apply);
    return () => {
      mo?.disconnect();
      io?.disconnect();
      mq.removeEventListener("change", apply);
    };
  }, [pathname]);

  // Escape closes the fan before anything else reacts to it, and the page
  // behind the scrim stays put — both from the shared dismiss hook.
  // Phones get a proper bottom drawer (owner 2026-10-16); wider screens keep
  // the Halo panel by the button.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  // The phone bottom stack (lib/phone-dock, owner 2026-12-05): the + rides
  // above the open bar, level with the minimised voice room's pill when one
  // is showing (the pill leaves it a lane, so nothing overlaps), and drops
  // level with the folded circle.
  const fabOnPhone = phone && !immersive && visible;
  useEffect(() => {
    setFabShown(fabOnPhone);
    return () => setFabShown(false);
  }, [fabOnPhone, setFabShown]);
  const dock = phoneDock({
    navShown,
    folded: navCollapsed,
    fab: fabOnPhone,
    room: roomPill,
  });
  const closeFan = useCallback(() => setOpen(false), []);
  useOverlayDismiss(open, closeFan);

  const goHomeThen = (after: () => void) => {
    if (pathname !== "/") router.push("/");
    after();
  };

  const actions = [
    {
      key: "post",
      sub: t("fab.postSub"),
      label: t("fab.post"),
      icon: PencilSimple,
      // The compose window, in place (owner ruling 2026-09-03) — never a
      // trip back home to reach the feed composer.
      onClick: () => setComposeOpen(true),
    },
    {
      key: "story",
      sub: t("fab.storySub"),
      label: t("fab.story"),
      icon: Camera,
      tone: "brand" as const,
      onClick: () => goHomeThen(() => setStorySignal((n) => n + 1)),
    },
    {
      key: "live",
      sub: t("fab.liveSub"),
      label: t("fab.live"),
      icon: Broadcast,
      tone: "danger" as const,
      onClick: () => setGoLive(true),
    },
    {
      key: "space",
      sub: t("fab.spaceSub"),
      label: t("fab.space"),
      icon: Waveform,
      onClick: () => router.push("/voice?create=1"),
    },
  ];

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <>
      <AnimatePresence>
        {open && visible && (
          <OverlayScrim
            key="fab-scrim"
            onClose={closeFan}
            blur
            label={t("fab.close")}
          />
        )}
      </AnimatePresence>

      {/* The corner stack: Vivid always (outside the immersive routes and
          Vivid itself), the gold plus only while `visible`. The stack is
          bottom-anchored, so the plus appearing above Vivid on a desktop
          never moves Vivid. */}
      {!immersive && (
      <motion.div
        initial={false}
        animate={{ y: phone ? -dock.fabLift : 0 }}
        transition={reduced ? { duration: 0 } : snappySpring}
        // On a phone the plus sits 12px off the bottom edge above the safe
        // area, lifted over the full tab bar and level with its folded
        // circle (X's compose button, owner 2026-12-05).
        // The fan rides at z-modal while open so it clears the shared scrim
        // (also z-modal, but earlier in the DOM); closed, it drops back to
        // z-dropdown so real modals stack over it.
        // Menus treat the + as an obstacle on a phone (lib/dropdown-place).
        data-ws-dock={phone ? "" : undefined}
        // And on a desktop, as a floating piece (lib/dropdown-place).
        data-ws-float={phone ? undefined : ""}
        className={clsx(
          "fixed bottom-[calc(var(--ws-safe-bottom)+12px)] right-4 md:bottom-6 md:right-6 flex flex-col items-end gap-3",
          open ? "z-modal" : "z-dropdown",
        )}
      >
        {/* The create menu is one Halo panel (owner pick 2026-10-10/11):
            a round chip per thing you can make, Story lit as the usual
            pick, and Drafts on its own row with the count. */}
        <AnimatePresence>
          {open && !phone && (
            <motion.div
              key="create-menu"
              role="menu"
              aria-label={t("fab.create")}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={
                reduced
                  ? { opacity: 1 }
                  : {
                      opacity: 1,
                      y: 0,
                      scale: 1,
                      transition: { type: "spring", stiffness: 520, damping: 34 },
                    }
              }
              exit={{
                opacity: 0,
                y: reduced ? 0 : 8,
                scale: reduced ? 1 : 0.97,
                transition: { duration: 0.12, ease: [0.2, 0, 0, 1] },
              }}
              style={{ transformOrigin: "bottom right" }}
              className={clsx(haloPanel, "flex w-[min(358px,calc(100vw-32px))] flex-col gap-4")}
            >
              <div className="px-1">
                <h2 className="font-display text-[calc(17px*var(--ws-fs))] font-semibold leading-tight text-primary md:text-[calc(18px*var(--ws-fs))]">
                  {t("fab.create")}
                </h2>
                <p className="mt-0.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
                  {t("fab.prompt")}
                </p>
              </div>
              <HaloChips>
                {actions.map((action) => (
                  <HaloChip
                    key={action.key}
                    icon={<action.icon size={22} weight={action.tone === "brand" ? "fill" : "regular"} />}
                    label={action.label}
                    tone={action.tone}
                    onClick={() => run(action.onClick)}
                  />
                ))}
              </HaloChips>
              <HaloRow
                icon={<NotePencil size={18} weight="fill" className="text-gold" />}
                label={t("fab.drafts")}
                value={
                  drafts.length
                    ? t("fab.draftsSaved").replace("{n}", String(drafts.length))
                    : t("fab.draftsEmpty")
                }
                trailing={<CaretRight size={14} weight="bold" className="shrink-0 text-subtle" />}
                onClick={() => run(() => setDraftsOpen(true))}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
        {visible && (
        <motion.button
          key="create-plus"
          // Scale and fade on the DS curve (owner 2026-12-03, prototype
          // port, round 3); reduced motion lands it instantly.
          initial={{ opacity: 0, scale: reduced ? 1 : 0.6 }}
          animate={{
            opacity: 1,
            scale: 1,
            transition: reduced ? { duration: 0 } : { duration: DUR.base, ease: EASE },
          }}
          exit={{
            opacity: 0,
            scale: reduced ? 1 : 0.6,
            transition: reduced ? { duration: 0 } : { duration: DUR.fast, ease: EASE },
          }}
          style={{ transformOrigin: "50% 50%" }}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? t("fab.close") : t("fab.create")}
          {...press}
          className="flex h-14 w-14 items-center justify-center rounded-pill bg-brand text-brand-on shadow-nav hover:bg-brand-active hover:glow-cta transition-[background-color,box-shadow] cursor-pointer"
        >
          <motion.span
            animate={{ rotate: open ? 45 : 0 }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: "spring", stiffness: 520, damping: 30 }
            }
            className="flex"
          >
            <Plus size={26} weight="bold" />
          </motion.span>
        </motion.button>
        )}
        </AnimatePresence>
        {/* Vivid's orb turns just below the plus, never inside it, on a
            frosted chip that follows the theme: dark glass on dark, light
            glass on light (owner 2026-10-16). */}
        {!open && pathname !== "/vivid" && (
          <button
            type="button"
            onClick={() => router.push("/vivid")}
            aria-label={t("fab.vivid")}
            title={t("fab.vivid")}
            // Desktop only (owner 2026-12-05): on a phone Vivid is a tab in
            // the bottom bar, so the corner holds just the plus, like X.
            className="mr-1 hidden h-12 w-12 md:flex cursor-pointer items-center justify-center rounded-pill glass-frost shadow-nav ring-1 ring-primary/[0.06] backdrop-blur-xl md:order-none"
          >
            <VividOrb size={30} speed={0.7} />
          </button>
        )}
      </motion.div>
      )}

      {/* The phone drawer: a sheet from the bottom, one row per thing you
          can make with a line on what it is, Go Live included, Drafts last. */}
      <AnimatePresence>
        {open && phone && (
          <motion.div
            key="create-drawer"
            role="menu"
            aria-label={t("fab.create")}
            initial={reduced ? { opacity: 0 } : { y: "100%" }}
            animate={reduced ? { opacity: 1 } : { y: 0, transition: { type: "spring", stiffness: 420, damping: 40 } }}
            exit={reduced ? { opacity: 0 } : { y: "100%", transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
            drag={reduced ? false : "y"}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 80 || info.velocity.y > 500) closeFan();
            }}
            // The DS sheet: the surface step, 20px top corners, the xl shadow.
            className="fixed inset-x-0 bottom-0 z-modal rounded-t-[20px] border-t border-hairline bg-surface px-4 pt-2.5 pb-[calc(20px+var(--ws-safe-bottom))] shadow-sheet"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-pill bg-primary/20" />
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="font-display text-[calc(17px*var(--ws-fs))] font-bold text-primary md:text-[calc(20px*var(--ws-fs))] md:font-semibold">
                {t("fab.create")}
              </h2>
              <button
                type="button"
                onClick={closeFan}
                aria-label={t("fab.close")}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-pill bg-primary/10 text-primary"
              >
                <Plus size={15} weight="bold" className="rotate-45" />
              </button>
            </div>
            <div className="flex flex-col">
              {actions.map((action) => (
                <button
                  key={action.key}
                  type="button"
                  role="menuitem"
                  onClick={() => run(action.onClick)}
                  className="flex cursor-pointer items-center gap-3.5 rounded-xl px-2 py-2.5 text-left transition-colors active:bg-primary/10"
                >
                  <span
                    className={clsx(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-primary/5",
                      action.tone === "brand" ? "text-brand" : action.tone === "danger" ? "text-danger" : "text-primary",
                    )}
                  >
                    <action.icon size={20} weight={action.tone === "brand" ? "fill" : "regular"} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">{action.label}</span>
                    <span className="truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">{action.sub}</span>
                  </span>
                  <CaretRight size={14} weight="bold" className="shrink-0 text-subtle" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => run(() => setDraftsOpen(true))}
                className="mt-2 flex cursor-pointer items-center gap-2.5 rounded-xl bg-primary/5 px-3.5 py-3 text-left"
              >
                <NotePencil size={16} weight="fill" className="text-gold" />
                <span className="font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">{t("fab.drafts")}</span>
                <span className="font-sans text-[calc(12.5px*var(--ws-fs))] text-subtle">
                  {drafts.length
                    ? t("fab.draftsSaved").replace("{n}", String(drafts.length))
                    : t("fab.draftsEmpty")}
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {goLive && !liveNow && (
        <GoLiveSheet preset={preset} onClose={() => setGoLive(false)} />
      )}
      <DraftsSheet />
    </>
  );
}
