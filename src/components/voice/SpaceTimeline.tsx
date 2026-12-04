"use client";

import { Bell, Check } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import HostSpaceMenu from "@/components/voice/HostSpaceMenu";
import {
  type SpaceRow,
  SpaceHostLine,
  spaceGoingCount,
} from "@/components/voice/SpaceCard";
import {
  formatCountdown,
  formatStartsIn,
  useNow,
} from "@/components/voice/useNow";
import { useT } from "@/i18n/client";
import { DUR, EASE, EASE_IN, press, swap } from "@/lib/motion-presets";
import { formatCompact } from "@/lib/utils";

/**
 * When a room starts, in the viewer's own time: "Today" / "Tomorrow" /
 * "Tue 14 Oct", the time in their locale's form, and the short zone name,
 * so a room booked from Lagos reads right in London.
 */
function whenParts(date: Date) {
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Rounded, because a day across a clock change is 23 or 25 hours.
  const days = Math.round(
    (startOfDay(date) - startOfDay(new Date())) / 86_400_000,
  );
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : date.toLocaleDateString([], {
            weekday: "short",
            day: "numeric",
            month: "short",
          });
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  const zone =
    new Intl.DateTimeFormat([], { timeZoneName: "short" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  return { day, time, zone };
}

/** The next room's clock: HH:MM:SS on the shared second. */
function NextCountdown({ target }: { target: string }) {
  const now = useNow();
  const ms = new Date(target).getTime() - now;
  // Holds the clock's height until the first client tick, so nothing
  // under it jumps when the digits arrive.
  // One line since the prototype port (owner 2026-12-03): the clock and
  // its caption side by side, 24px instead of 30px over a second line.
  if (!now) return <div aria-hidden className="mt-1.5 h-7" />;
  if (ms <= 0) {
    return (
      <p className="mt-1.5 flex h-7 items-center font-display text-[calc(18px*var(--ws-fs))] font-semibold text-gold">
        Starting now
      </p>
    );
  }
  return (
    <p className="mt-1.5 flex h-7 items-baseline gap-2">
      <span
        role="timer"
        className="font-mono text-[calc(24px*var(--ws-fs))] font-semibold leading-none tracking-tight text-primary tabular-nums"
      >
        {formatCountdown(ms)}
      </span>
      <span className="font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
        until it starts
      </span>
    </p>
  );
}

/** "in 2d 4h" for every room after the next one, inline on the date line
 *  (prototype port, owner 2026-12-03: it used to be a line of its own). */
function StartsIn({ target }: { target: string }) {
  const now = useNow();
  if (!now) return null;
  return (
    <>
      <span aria-hidden className="text-subtle">
        ·
      </span>
      <span className="tabular-nums">
        {formatStartsIn(new Date(target).getTime() - now)}
      </span>
    </>
  );
}

/** "N going" on the date line. Nobody yet: nothing, the button is the
 *  invitation. */
function GoingCount({ row }: { row: SpaceRow }) {
  const count = spaceGoingCount(row);
  if (count === 0) return null;
  return (
    <>
      <span aria-hidden className="text-subtle">
        ·
      </span>
      <span className="tabular-nums">{formatCompact(count)} going</span>
    </>
  );
}

/** A few faces of the people going, and how many in all. Since the
 *  prototype port (owner 2026-12-03) the count rides the date line
 *  (GoingCount) and this shows only the faces, from a wide card up. */
function GoingFaces({ row, facesOnly = false }: { row: SpaceRow; facesOnly?: boolean }) {
  const faces = row.goingSample ?? [];
  const count = spaceGoingCount(row);
  // Nobody yet: say nothing rather than "0 going". The button beside this
  // is the invitation.
  if (count === 0) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {faces.length > 0 && (
        <span className="flex shrink-0 -space-x-2">
          {faces.slice(0, 3).map((person) => (
            <span
              key={String(person.id)}
              className="relative block h-6 w-6 overflow-hidden rounded-pill bg-raised ring-2 ring-surface"
            >
              <SafeAvatar src={person.avatar} sizes="24px" />
            </span>
          ))}
        </span>
      )}
      {!facesOnly && (
        <span className="truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted tabular-nums">
          {formatCompact(count)} going
        </span>
      )}
    </span>
  );
}

/**
 * Remind me / Going. Going is a real toggle: tapping it again takes the
 * reminder back, which a room you can no longer make needs.
 */
function GoingToggle({
  row,
  next,
  onToggle,
}: {
  row: SpaceRow;
  next: boolean;
  onToggle: (row: SpaceRow) => void;
}) {
  const t = useT();
  const going = row.joined;
  return (
    <motion.button
      {...press}
      type="button"
      aria-pressed={going}
      title={going ? "You'll get a reminder. Tap to take it back." : undefined}
      onClick={() => onToggle(row)}
      className={clsx(
        // The prototype's `.remind` (owner 2026-12-03, round 3): 34px, 14px
        // in, md and up; phones keep 40px (mobile first, owner 2026-12-04).
        "flex h-10 shrink-0 cursor-pointer items-center rounded-pill px-4 md:h-[34px] md:px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold transition-[background-color,box-shadow]",
        going
          ? "bg-brand/10 text-gold ring-1 ring-inset ring-brand/30 hover:bg-brand/15"
          : next
            ? "bg-brand text-brand-on hover:bg-brand-active hover:glow-cta"
            : "bg-primary/10 text-primary ring-1 ring-inset ring-hairline hover:bg-primary/15",
      )}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={going ? "going" : "remind"}
          {...swap}
          className="flex items-center gap-1.5"
        >
          {going ? (
            <Check size={14} weight="bold" />
          ) : (
            <Bell size={15} />
          )}
          {going ? t("voice.going") : t("voice.remind")}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

function LaterEntry({
  row,
  next,
  last,
  onToggleGoing,
  onStart,
  onEdit,
  onCancel,
}: {
  row: SpaceRow;
  next: boolean;
  last: boolean;
  onToggleGoing: (row: SpaceRow) => void;
  onStart: (row: SpaceRow) => void;
  onEdit?: (row: SpaceRow) => void;
  onCancel?: (row: SpaceRow) => void;
}) {
  const t = useT();
  const when = row.scheduledFor ? new Date(row.scheduledFor) : null;
  const parts = when ? whenParts(when) : null;

  return (
    <div className={clsx("relative pl-6", !last && "pb-8 md:pb-[26px]")}>
      {/* The wire between this room and the next. */}
      {!last && (
        <span
          aria-hidden
          className="absolute bottom-0 left-[4px] top-[18px] w-px bg-hairline"
        />
      )}
      <span
        aria-hidden
        className={clsx(
          "absolute left-0 top-[5px] h-[9px] w-[9px] rounded-pill",
          next ? "bg-brand ring-4 ring-brand/20" : "bg-primary/25",
        )}
      />

      {/* One meta line (prototype port, owner 2026-12-03): when, how far
          off, how many are going. */}
      {parts && (
        <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted md:text-primary/80">
          <span>
            <span
              className={clsx(
                "font-semibold",
                next ? "text-gold" : "text-primary",
              )}
            >
              {parts.day}
            </span>{" "}
            <span className="tabular-nums">{parts.time}</span>
            {parts.zone && ` ${parts.zone}`}
          </span>
          {row.scheduledFor && !next && <StartsIn target={row.scheduledFor} />}
          <GoingCount row={row} />
        </p>
      )}
      {row.scheduledFor && next && <NextCountdown target={row.scheduledFor} />}

      <h3 className="mt-2 line-clamp-2 font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary md:mt-[3px] md:font-bold">
        {row.title}
      </h3>

      {/* The host and the action share a row; the faces of who is going
          join them when the column is wide enough. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 md:mt-2.5 md:gap-x-3.5">
        <div className="flex min-w-0 flex-1 basis-[150px] items-center gap-3">
          <SpaceHostLine host={row.host} />
          <span className="hidden @md:inline-flex">
            <GoingFaces row={row} facesOnly />
          </span>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {row.isHost ? (
            <>
              {onEdit && onCancel && (
                <HostSpaceMenu
                  row={row}
                  onEdit={onEdit}
                  onCancel={onCancel}
                  tone="dark"
                />
              )}
              <motion.button
                {...press}
                type="button"
                onClick={() => onStart(row)}
                className="flex h-10 shrink-0 cursor-pointer items-center rounded-pill bg-danger px-4 md:h-[34px] md:px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-[#fafaf9] transition-opacity hover:opacity-90"
              >
                {t("voice.start")}
              </motion.button>
            </>
          ) : (
            <GoingToggle row={row} next={next} onToggle={onToggleGoing} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The Later column (Layout B, owner pick 2026-10-14): scheduled rooms on
 * one wire, soonest first. The next room carries the big clock; the rest
 * say how far off they are, so the order and the gaps read at a glance.
 */
export function LaterTimeline({
  rows,
  onToggleGoing,
  onStart,
  onEdit,
  onCancel,
}: {
  rows: SpaceRow[];
  onToggleGoing: (row: SpaceRow) => void;
  onStart: (row: SpaceRow) => void;
  onEdit?: (row: SpaceRow) => void;
  onCancel?: (row: SpaceRow) => void;
}) {
  const reduced = useReducedMotionConfig();
  return (
    // The prototype's `.vlater` box (owner 2026-12-03, round 3): radius 22,
    // a 1px hairline, rows 13px 16px in; md and up (phones: the Figma box).
    <ol className="@container lit rounded-2xl bg-surface p-5 md:rounded-[22px] md:border md:border-hairline md:px-4 md:py-[13px]">
      <AnimatePresence initial={false}>
        {rows.map((row, i) => (
          <motion.li
            key={row.id}
            layout={reduced ? false : "position"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DUR.base, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: DUR.fast, ease: EASE_IN } }}
            transition={{ layout: { duration: DUR.base, ease: EASE } }}
          >
            <LaterEntry
              row={row}
              next={i === 0}
              last={i === rows.length - 1}
              onToggleGoing={onToggleGoing}
              onStart={onStart}
              onEdit={onEdit}
              onCancel={onCancel}
            />
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}

/** The timeline's shape while the directory loads: the same wire, the big
 *  clock on the first entry, and an action on every one. */
export function LaterTimelineSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden className="lit rounded-2xl bg-surface p-5 md:rounded-[22px] md:border md:border-hairline md:px-4 md:py-[13px]">
      {Array.from({ length: count }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows
          key={i}
          className={clsx("relative pl-6", i < count - 1 && "pb-8 md:pb-[26px]")}
        >
          {i < count - 1 && (
            <span className="absolute bottom-0 left-[4px] top-[18px] w-px bg-hairline" />
          )}
          <span className="absolute left-0 top-[5px] h-[9px] w-[9px] rounded-pill bg-primary/15" />
          <span className="block skeleton h-3 w-40 rounded-pill" />
          {i === 0 && (
            <span className="mt-2 block skeleton h-6 w-44 rounded-md" />
          )}
          <span className="mt-2.5 block skeleton h-4 w-4/5 rounded-md" />
          <div className="mt-3 flex items-center gap-2">
            <span className="skeleton h-5 w-5 rounded-pill" />
            <span className="skeleton h-3 w-24 rounded-pill" />
            <span className="ml-auto skeleton h-10 w-[116px] rounded-pill md:h-[34px]" />
          </div>
        </div>
      ))}
    </div>
  );
}
