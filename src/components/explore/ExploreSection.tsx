"use client";

import { useCallback, useEffect, useId, useState, type CSSProperties } from "react";
import { CaretDown } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { useT } from "@/i18n/client";
import { unfold } from "@/lib/motion-presets";

/** Per-section collapse memory. Keyed off `sectionId`, never off the label —
 *  the label is translated and would give every locale its own memory. */
const storageKey = (sectionId: string) => `ws-explore-collapsed-${sectionId}`;

type ExploreSectionProps = {
  label: string;
  live?: boolean;
  trailing?: React.ReactNode;
  delay: number;
  /** Full-bleed children (PostCard owns its own padding). */
  bleed?: boolean;
  children: React.ReactNode;
} & (
  | {
      /** Opt in to a collapsible body. Sections that omit this render
       *  byte-for-byte the markup they always have. */
      collapsible: true;
      /** Stable, untranslated key for the localStorage entry and the panel id. */
      sectionId: string;
    }
  | { collapsible?: false; sectionId?: never }
);

/** The prototype's `.sec` label (owner 2026-12-03, round 3): 12px 700
 *  muted, sentence case, md and up. Phones take TYPE-SPEC's phone scale
 *  (owner 2026-12-04): 13px 600 muted. */
export const SEC_LABEL =
  "min-w-0 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-muted md:truncate md:font-sans md:text-[calc(12px*var(--ws-fs))] md:font-bold";

/**
 * One discovery block: eyebrow, optional live dot, optional trailing link.
 * Every section on Explore uses this so the eight blocks read as one page
 * instead of eight transplants.
 *
 * Opting in to `collapsible` turns the eyebrow row into a disclosure button
 * and remembers the choice in localStorage, so a reader who does not care
 * about (say) topics only has to say so once.
 */
export function ExploreSection({
  label,
  live = false,
  trailing,
  delay,
  bleed = false,
  collapsible = false,
  sectionId,
  children,
}: ExploreSectionProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  // Transitions stay off for the first painted frame — see the effect below.
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    if (!collapsible || !sectionId) return;

    try {
      if (window.localStorage.getItem(storageKey(sectionId)) === "1") {
        setCollapsed(true);
      }
    } catch {
      // Storage blocked (private mode, hardened browser) — stay expanded.
    }

    // Restoring a collapsed section is a *state*, not a gesture: enabling the
    // transition only after that state has painted stops the section from
    // animating itself shut on every single page load. Two frames, because
    // the restore commits during the first one.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setAnimated(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [collapsible, sectionId]);

  const toggle = useCallback(() => {
    if (!sectionId) return;
    const next = !collapsed;
    setCollapsed(next);
    setAnimated(true);
    try {
      window.localStorage.setItem(storageKey(sectionId), next ? "1" : "0");
    } catch {
      // Non-persisting toggle is still a working toggle.
    }
  }, [collapsed, sectionId]);

  const panelId = sectionId ? `explore-section-${sectionId}` : undefined;

  const dot = live ? (
    <span className="relative flex h-2 w-2 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-pill bg-danger opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-pill bg-danger" />
    </span>
  ) : null;

  return (
    <section
      // Breathing space (owner 2026-12-04, Explore audit: "too compacted"):
      // 32px between blocks on a phone, 28px from md, 16px sides on a
      // phone and 22px from md. Was 18px, the prototype's rail rhythm,
      // which read as one packed column on a discovery page.
      className={clsx("animate-rise pt-8 md:pt-7", !bleed && "px-4 md:px-[22px]")}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={clsx("mb-3 flex items-center gap-2 md:mb-2.5 md:min-h-6", bleed && "px-4 md:px-[22px]")}>
        {collapsible ? (
          // The row minus the trailing control is the target. `-my-3` keeps the
          // 40px hit target from adding 24px of height, so a collapsible header
          // sits exactly where a plain one does.
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls={panelId}
            title={collapsed ? t("explore.expandSection") : t("explore.collapseSection")}
            className="group -my-3 flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
          >
            {dot}
            <h2 className={clsx(SEC_LABEL, "truncate transition-colors group-hover:text-primary")}>
              {label}
            </h2>
            {/* 16px regular on a phone (Figma), 12px bold from md. */}
            <CaretDown
              size={16}
              className={clsx(
                "shrink-0 text-muted transition-transform duration-200 group-hover:text-primary md:hidden",
                collapsed && "-rotate-90",
              )}
            />
            <CaretDown
              size={12}
              weight="bold"
              className={clsx(
                "hidden shrink-0 text-muted transition-transform duration-200 group-hover:text-primary md:block",
                collapsed && "-rotate-90",
              )}
            />
          </button>
        ) : (
          <>
            {dot}
            <h2 className={clsx(SEC_LABEL, "flex-1")}>
              {label}
            </h2>
          </>
        )}
        {/* The trailing control is a *sibling* of the toggle, never a child —
            a button may not contain a link — so a "See all" click can neither
            reach nor collapse the section. */}
        {trailing}
      </div>

      {collapsible ? (
        <div
          className={clsx(
            // grid-rows 1fr -> 0fr animates to the content's own height, so
            // nothing here has to know how tall a section is. grid-cols-1 is
            // load-bearing: an implicit auto column would be sized by the
            // horizontally-scrolling rails' max-content and blow the column out.
            "grid grid-cols-1",
            animated && "transition-[grid-template-rows] duration-200",
            collapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
          )}
        >
          <div
            id={panelId}
            inert={collapsed || undefined}
            className={clsx(
              "min-h-0 overflow-hidden",
              // overflow clips to the padding box, so the section's px-4 is
              // re-created here; without it every `-mx-*` rail inside would
              // lose its bleed the moment the section became collapsible.
              !bleed && "-mx-4 px-4 md:-mx-[22px] md:px-[22px]",
            )}
          >
            {children}
          </div>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** The trailing "see all" link, identical across sections. */
export function SectionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      // Stops a click from ever bubbling into a collapsible section's header.
      onClick={(e) => e.stopPropagation()}
      className="-my-2 flex min-h-10 shrink-0 items-center rounded-pill px-2 py-1 font-sans md:my-0 md:block md:min-h-0 text-[calc(14px*var(--ws-fs))] md:py-0.5 md:text-[calc(13px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary"
    >
      {children}
    </a>
  );
}

/**
 * A fade on whichever edge of a sideways row still has content past it.
 *
 * The rows hide their scrollbar, so a chip cut by the column edge looked
 * clipped rather than scrollable (owner 2026-12-04, Explore audit: "things
 * are cut off"). The mask says "there is more this way" and disappears at
 * the end of the row. A callback ref, so a row that mounts late still
 * gets measured.
 */
export function useEdgeFade<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const start = el.scrollLeft > 2;
      const end = max > 2 && el.scrollLeft < max - 2;
      setEdges((p) => (p.start === start && p.end === end ? p : { start, end }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
      mo.disconnect();
    };
  }, [el]);

  let style: CSSProperties | undefined;
  if (edges.start || edges.end) {
    const mask = `linear-gradient(to right, ${edges.start ? "transparent 0, #000 28px" : "#000 0"}, ${
      edges.end ? "#000 calc(100% - 36px), transparent 100%" : "#000 100%"
    })`;
    style = { maskImage: mask, WebkitMaskImage: mask };
  }
  return { ref: setEl, style };
}

/** Horizontal rail that bleeds to the column edges. */
export function Rail({ children }: { children: React.ReactNode }) {
  const fade = useEdgeFade<HTMLDivElement>();
  return (
    <div
      ref={fade.ref}
      style={fade.style}
      className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-[22px] md:px-[22px] [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </div>
  );
}

/**
 * One tappable row that unfolds what sits behind it (owner 2026-12-04,
 * Explore audit: "don't pack everything at once"). The row is the whole
 * target: a bare glyph, a 15px title with its caption under it (allowed two
 * lines, never cut), and a caret. What it opens mounts only when opened, so
 * a folded row costs no video decodes and no cascades.
 */
export function DisclosureRow({
  icon,
  title,
  caption,
  live = false,
  open,
  onToggle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  caption: string;
  live?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotionConfig() ?? false;
  const panelId = useId();
  return (
    <div className="border-b border-hairline">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-primary/[0.03] md:px-[22px]"
      >
        <span className="relative flex w-6 shrink-0 justify-center text-primary">
          {icon}
          {live && (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-pill bg-danger ring-2 ring-page" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary">
            {title}
          </span>
          <span className="line-clamp-2 font-sans text-[calc(13px*var(--ws-fs))] leading-snug text-muted">
            {caption}
          </span>
        </span>
        <CaretDown
          size={16}
          aria-hidden
          className={clsx(
            "shrink-0 text-muted transition-transform duration-[var(--ws-motion-base)]",
            open && "rotate-180",
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="panel"
            id={panelId}
            {...unfold(reduced)}
            className="overflow-hidden"
          >
            {/* Padding lives on this inner box: on the animated one it
                would hold the folded height above zero. The first block
                inside sits 16px under the row, not the 28-32px a block
                keeps from the one above it. */}
            <div className="pb-7 [&>section:first-child]:pt-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
