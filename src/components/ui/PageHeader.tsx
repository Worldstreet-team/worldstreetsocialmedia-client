"use client";

import clsx from "clsx";
import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { thumbSpring } from "@/lib/motion-presets";
import { MobileHeader } from "@/components/layout/MobileHeader";

/**
 * THE page title row (owner 2026-12-03, prototype port round 3): the
 * prototype's `.vhead`. Sticky, at least 56px, 8px 16px padding, a 20px 700
 * title with a 12.5px muted line under it, and a hairline below. Solid
 * `bg-page`, never blurred (the prototype blurs; the DS rule that sticky
 * headers are solid wins).
 *
 * `leading` is a back button or similar, `trailing` the one header action.
 * `children` sit under the title inside the same padded box (Explore's
 * search, `gap 10px`, `padding-bottom 12px` in the prototype). `tabs` sit
 * after the box, full width, so a `SegTabs` strip can carry its own hairline.
 *
 * That is md and up. Phones keep the Figma header the pages had before
 * (mobile first, owner 2026-12-04): a 64px box, 12px 16px, a 17px display
 * 700 title (TYPE-SPEC "Phones") over a 13px muted line, the tabs inside, one hairline under the
 * whole header. `phoneTitle={false}` drops the title row on a phone, for a
 * page that shows its own scrolling title above (Explore).
 *
 * Since 2026-12-05 (owner, after X's iOS app) a phone shows the title in the
 * global phone bar instead (`MobileHeader`), with `phoneRight` as the bar's
 * right side; this header keeps only its `children` and `tabs` on a phone
 * and disappears there when it has neither. `trailing` is md and up; pass
 * its phone twin as `phoneRight`. `phoneTitle={false}` opts out of the bar
 * too (the page claims it itself).
 */
export function PageHeader({
  title,
  sub,
  leading,
  trailing,
  children,
  tabs,
  sticky = true,
  phoneTitle = true,
  phoneRight,
  phoneChildren = true,
  phoneBack,
  titleAlign = "center",
  className,
}: {
  title: ReactNode;
  sub?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  children?: ReactNode;
  tabs?: ReactNode;
  sticky?: boolean;
  phoneTitle?: boolean;
  phoneRight?: ReactNode;
  /** false: `children` are md and up (Explore's search moved to the bar). */
  phoneChildren?: boolean;
  /** Fallback href: the phone bar shows X's back arrow instead of the
   *  avatar (every page that is not one of the five tabs). */
  phoneBack?: string;
  /** Desktop title placement: X centres it; "start" sits beside ←. */
  titleAlign?: "center" | "start";
  className?: string;
}) {
  return (
    <>
    {phoneTitle && <MobileHeader title={title} right={phoneRight} back={phoneBack} />}
    <header
      className={clsx(
        "border-b border-hairline bg-page md:border-b-0",
        sticky && "sticky top-0 z-sticky",
        // Nothing left on a phone once the title is in the bar.
        (!children || !phoneChildren) && !tabs && "hidden md:block",
        className,
      )}
    >
      <div
        className={clsx(
          "flex-col px-4 pb-3 pt-3",
          children && phoneChildren ? "flex" : "hidden md:flex",
          "md:min-h-0 md:justify-start md:gap-2.5 md:pt-2",
          !tabs && "md:border-b md:border-hairline",
          children ? "md:pb-3" : "md:pb-2",
        )}
      >
        {/* X's desktop bar (owner 2026-12-06, checked on x.com at 1300px):
            53px, the title centred 17px 700 with an optional 13px muted
            line, ← (`leading`) at the left, actions at the right. `titleAlign
            ="start"` is X's profile: title beside the arrow. */}
        <div
          className={clsx(
            "relative hidden items-center md:flex md:min-h-[37px] md:gap-3",
            titleAlign === "center" && "md:justify-between",
          )}
        >
          <div className={clsx("flex shrink-0 items-center", titleAlign === "center" && "min-w-9")}>{leading}</div>
          <div
            className={clsx(
              "min-w-0",
              titleAlign === "center"
                ? "pointer-events-none absolute left-1/2 top-1/2 max-w-[calc(100%-200px)] -translate-x-1/2 -translate-y-1/2 text-center [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
                : "flex-1",
            )}
          >
            <h1 className="truncate font-display text-[calc(17px*var(--ws-fs))] font-bold leading-tight text-primary">
              {title}
            </h1>
            {sub != null && sub !== "" && (
              <span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted">
                {sub}
              </span>
            )}
          </div>
          <div className={clsx("flex shrink-0 items-center gap-1", titleAlign === "center" && "min-w-9 justify-end")}>{trailing}</div>
        </div>
        {children}
      </div>
      {tabs}
    </header>
    </>
  );
}

/** The prototype's `.chipbtn`: the quiet header action (Mark all read), md
 *  and up. A phone keeps the Figma 40px wash pill (owner 2026-12-04). */
export const HEADER_CHIP =
  "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-4 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 md:h-[34px] md:font-medium md:gap-[7px] md:border md:border-hairline md:bg-surface md:px-[13px] md:text-[calc(13.5px*var(--ws-fs))] md:text-primary/80 md:ring-0 md:hover:border-primary/20 md:hover:bg-surface md:hover:text-primary";

export interface SegItem<K extends string> {
  key: K;
  label: string;
  /** Neutral count after the label (unread). */
  badge?: number;
}

/**
 * The prototype's `.seg`: a full-width strip of equal buttons, 50px high,
 * 15px 500 muted, the active one primary 600, with ONE 3px brand underline
 * (radius 3) sliding between them, inset 28px from the button's edges and
 * never narrower than 24px. Hairline under the strip. Same roles and keys
 * as `ui/Tabs`, so it is a drop-in for a row that should read as the page's
 * own sections (notifications filters, profile tabs).
 *
 * md and up. With `phone`, a phone gets the `ui/Tabs` pill row the page had
 * before instead (mobile first, owner 2026-12-04): `phone.wrap` on a box
 * around it, `phone.className` / `phone.size` passed to `Tabs`.
 */
export function SegTabs<K extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
  phone,
}: {
  items: SegItem<K>[];
  value: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  className?: string;
  phone?: { wrap?: string; className?: string; size?: "md" | "lg" };
}) {
  // Per instance: two strips on one page must never trade the underline.
  const thumbId = useId();
  return (
    <>
    {phone && (
      <div className={clsx("md:hidden", phone.wrap)}>
        <Tabs
          items={items}
          value={value}
          onChange={onChange}
          ariaLabel={ariaLabel}
          className={phone.className}
          size={phone.size}
        />
      </div>
    )}
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={clsx(
        "relative border-b border-hairline bg-page",
        phone ? "hidden md:flex" : "flex",
        className,
      )}
    >
      {items.map(({ key, label, badge }) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              if (!active) onChange(key);
            }}
            className={clsx(
              "relative flex h-[53px] min-w-0 flex-1 items-center justify-center gap-1.5 px-1 font-sans text-[calc(15px*var(--ws-fs))] transition-colors",
              active
                ? "font-bold text-primary"
                : "cursor-pointer font-medium text-muted hover:bg-primary/[0.02] hover:text-primary/80",
            )}
          >
            {/* X: the underline is as wide as the word, 4px, rounded. */}
            <span className="relative flex h-full min-w-0 items-center">
              <span className="truncate">{label}</span>
              {active && (
                <motion.span
                  aria-hidden
                  layoutId={thumbId}
                  transition={thumbSpring}
                  className="absolute -bottom-px inset-x-0 h-1 min-w-6 rounded-pill bg-brand"
                />
              )}
            </span>
            <Badge tone="neutral" count={badge} ring={false} />
          </button>
        );
      })}
    </div>
    </>
  );
}
