"use client";

import { Bell, CalendarBlank, Check, Timer } from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import HostSpaceMenu from "@/components/voice/HostSpaceMenu";
import {
  hostName,
  type SpaceRow,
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
function whenParts(date: Date, today: string, tomorrow: string) {
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Rounded, because a day across a clock change is 23 or 25 hours.
  const days = Math.round(
    (startOfDay(date) - startOfDay(new Date())) / 86_400_000,
  );
  const day =
    days === 0
      ? today
      : days === 1
        ? tomorrow
        : date.toLocaleDateString([], { weekday: "short" });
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

/** The prototype's `.ldate`: a 52 by 56 tile, the month over the day. The
 *  next room's tile wears the brand wash so the order reads at a glance. */
function DateTile({ when, next }: { when: Date | null; next: boolean }) {
  return (
    <div
      aria-hidden
      className={clsx(
        "flex h-14 w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] ring-1 ring-inset",
        next ? "bg-brand/10 ring-brand/25" : "bg-primary/[0.05] ring-hairline",
      )}
    >
      {when ? (
        <>
          <span className="font-sans text-[calc(10.5px*var(--ws-fs))] font-bold uppercase tracking-[0.08em] text-gold">
            {when.toLocaleString([], { month: "short" })}
          </span>
          <span className="font-sans text-[calc(20px*var(--ws-fs))] font-bold leading-[1.1] text-primary tabular-nums">
            {when.getDate()}
          </span>
        </>
      ) : (
        <CalendarBlank size={18} className="text-muted" />
      )}
    </div>
  );
}

/** The next room's clock: "Up next · starts in 01:42:10" on the shared
 *  second, as a small brand-washed pill above its title. */
function NextCountdown({ target }: { target: string }) {
  const t = useT();
  const now = useNow();
  // Holds the pill's height until the first client tick, so nothing under
  // it jumps when the digits arrive.
  if (!now) return <span aria-hidden className="block h-6" />;
  const ms = new Date(target).getTime() - now;
  return (
    <span className="inline-flex h-6 w-fit max-w-full items-center gap-1.5 rounded-pill bg-brand/10 px-2.5 font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-gold">
      <Timer size={13} weight="bold" className="shrink-0" />
      {ms <= 0 ? (
        t("voice.startingNow")
      ) : (
        <>
          <span className="truncate">{t("voice.startsIn")}</span>
          <span role="timer" className="font-mono tabular-nums">
            {formatCountdown(ms)}
          </span>
        </>
      )}
    </span>
  );
}

/** "in 2d 4h" for every room after the next one, inline on the meta line. */
function StartsIn({ target }: { target: string }) {
  const now = useNow();
  if (!now) return null;
  return (
    <>
      <span aria-hidden className="text-subtle">
        ·
      </span>
      <span className="shrink-0 tabular-nums">
        {formatStartsIn(new Date(target).getTime() - now)}
      </span>
    </>
  );
}

/** A few faces of the people going, and how many in all. Nobody yet:
 *  nothing, the button beside it is the invitation. */
function GoingFaces({ row }: { row: SpaceRow }) {
  const t = useT();
  const faces = row.goingSample ?? [];
  const count = spaceGoingCount(row);
  if (count === 0) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {faces.length > 0 && (
        <span className="flex shrink-0 -space-x-1.5">
          {faces.slice(0, 3).map((person) => (
            <span
              key={String(person.id)}
              className="relative block h-5 w-5 overflow-hidden rounded-pill bg-raised ring-2 ring-surface"
            >
              <SafeAvatar src={person.avatar} sizes="20px" />
            </span>
          ))}
        </span>
      )}
      <span className="truncate font-sans text-[calc(12.5px*var(--ws-fs))] text-muted tabular-nums">
        {formatCompact(count)} {t("voice.goingCount")}
      </span>
    </span>
  );
}

/**
 * Remind me / Going: the prototype's `.remind` (34px, 14px in, a wash at
 * rest, the brand's soft wash once set). Going is a real toggle: tapping it
 * again takes the reminder back, which a room you can no longer make needs.
 * Never the brand fill: the lead room's Join is the page's one brand action.
 */
function GoingToggle({
  row,
  onToggle,
}: {
  row: SpaceRow;
  onToggle: (row: SpaceRow) => void;
}) {
  const t = useT();
  const going = row.joined;
  return (
    <motion.button
      {...press}
      type="button"
      aria-pressed={going}
      title={going ? t("voice.reminderUndoHint") : undefined}
      onClick={() => onToggle(row)}
      className={clsx(
        "flex h-[34px] shrink-0 cursor-pointer items-center overflow-hidden rounded-pill px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold transition-colors",
        going
          ? "bg-brand/10 text-gold ring-1 ring-inset ring-brand/25 hover:bg-brand/15"
          : "bg-primary/10 text-primary ring-1 ring-inset ring-hairline hover:bg-primary/15",
      )}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={going ? "going" : "remind"}
          {...swap}
          className="flex items-center gap-1.5 whitespace-nowrap"
        >
          {going ? <Check size={14} weight="bold" /> : <Bell size={15} />}
          {going ? t("voice.going") : t("voice.remind")}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

/**
 * One scheduled room: the prototype's `.lrow` (13px 16px in, 14px between
 * the date tile and the words), redrawn 2026-12-04 (owner: "make the Space
 * Voice page a lot better"). The tile, then the title, the host and when,
 * who is going, and the action. A narrow box (a phone, the column at lg)
 * puts the action under the words instead of squeezing the title.
 */
function LaterEntry({
  row,
  next,
  onToggleGoing,
  onStart,
  onEdit,
  onCancel,
}: {
  row: SpaceRow;
  next: boolean;
  onToggleGoing: (row: SpaceRow) => void;
  onStart: (row: SpaceRow) => void;
  onEdit?: (row: SpaceRow) => void;
  onCancel?: (row: SpaceRow) => void;
}) {
  const t = useT();
  const when = row.scheduledFor ? new Date(row.scheduledFor) : null;
  const parts = when
    ? whenParts(when, t("voice.today"), t("voice.tomorrow"))
    : null;

  return (
    <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-3.5 gap-y-3 px-4 py-[13px] @[30rem]:grid-cols-[52px_minmax(0,1fr)_auto]">
      <DateTile when={when} next={next} />
      <div className="flex min-w-0 flex-col gap-[3px]">
        {row.scheduledFor && next && (
          <span className="mb-1">
            <NextCountdown target={row.scheduledFor} />
          </span>
        )}
        <h3 className="line-clamp-2 font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary md:font-bold">
          {row.title}
        </h3>
        <p className="flex min-w-0 items-center gap-1.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted md:text-primary/80">
          <span className="relative block h-4 w-4 shrink-0 overflow-hidden rounded-pill bg-raised">
            <SafeAvatar src={row.host.avatar} sizes="16px" />
          </span>
          <span className="min-w-0 truncate">{hostName(row.host)}</span>
          <UserBadges
            isVerified={row.host.isVerified}
            verification={row.host.verification}
            badges={row.host.badges}
            size={11}
          />
          {parts && (
            <>
              <span aria-hidden className="text-subtle">
                ·
              </span>
              <span className="shrink-0 tabular-nums">
                <span
                  className={clsx("font-semibold", next ? "text-gold" : "text-primary")}
                >
                  {parts.day}
                </span>{" "}
                {parts.time}
                {parts.zone && (
                  <span className="hidden @[30rem]:inline"> {parts.zone}</span>
                )}
              </span>
            </>
          )}
          {row.scheduledFor && !next && (
            <span className="hidden min-w-0 items-center gap-1.5 @[30rem]:flex">
              <StartsIn target={row.scheduledFor} />
            </span>
          )}
        </p>
        <GoingFaces row={row} />
      </div>
      <div className="col-start-2 flex items-center gap-1 @[30rem]:col-start-3 @[30rem]:row-start-1 @[30rem]:self-center">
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
              className="flex h-[34px] shrink-0 cursor-pointer items-center rounded-pill bg-danger px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-[#fafaf9] transition-opacity hover:opacity-90"
            >
              {t("voice.start")}
            </motion.button>
          </>
        ) : (
          <GoingToggle row={row} onToggle={onToggleGoing} />
        )}
      </div>
    </div>
  );
}

/**
 * The Later column (Layout B, owner pick 2026-10-14): scheduled rooms in
 * one hairline box, soonest first (the prototype's `.vlater`, radius 22).
 * The next room carries the live countdown; the rest say how far off they
 * are, so the order and the gaps read at a glance.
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
    <ol className="@container overflow-hidden rounded-[22px] border border-hairline bg-surface">
      <AnimatePresence initial={false}>
        {rows.map((row, i) => (
          <motion.li
            key={row.id}
            layout={reduced ? false : "position"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DUR.base, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: DUR.fast, ease: EASE_IN } }}
            transition={{ layout: { duration: DUR.base, ease: EASE } }}
            className="border-b border-hairline last:border-b-0"
          >
            <LaterEntry
              row={row}
              next={i === 0}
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

/** The timeline's shape while the directory loads: the same box, a date
 *  tile, the words and an action on every row, the pill on the first. */
export function LaterTimelineSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      aria-hidden
      className="@container overflow-hidden rounded-[22px] border border-hairline bg-surface"
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows
          key={i}
          className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-3.5 gap-y-3 border-b border-hairline px-4 py-[13px] last:border-b-0 @[30rem]:grid-cols-[52px_minmax(0,1fr)_auto]"
        >
          <span className="skeleton h-14 w-[52px] rounded-[14px]" />
          <div className="flex min-w-0 flex-col gap-2 pt-0.5">
            {i === 0 && <span className="skeleton h-5 w-40 rounded-pill" />}
            <span className="skeleton h-4 w-4/5 rounded-md" />
            <span className="skeleton h-3 w-3/5 rounded-pill" />
          </div>
          <span className="col-start-2 skeleton h-[34px] w-[112px] rounded-pill @[30rem]:col-start-3 @[30rem]:row-start-1 @[30rem]:self-center" />
        </div>
      ))}
    </div>
  );
}
