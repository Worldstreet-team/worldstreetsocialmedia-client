"use client";

import { useCallback, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { CaretDown, Check, Globe, UsersThree } from "@phosphor-icons/react";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import {
  OverlayHeader,
  OverlayPanel,
  OverlayScrim,
  useOverlayDismiss,
} from "@/components/ui/Overlay";
import { useT } from "@/i18n/client";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
  press,
  snappySpring,
  staggerItem,
  staggerParent,
  staggerParentFast,
  staggerPop,
  swap,
} from "@/lib/motion-presets";

export interface AudienceCommunity {
  id: string;
  name: string;
  slug: string;
  avatar?: string;
}

/**
 * Who a post goes to: everyone, or one community you belong to.
 *
 * Membership was collected long before there was anywhere for it to lead.
 * This is the control that makes joining mean something.
 */
export function AudiencePicker({
  communities,
  value,
  onChange,
  locked = false,
}: {
  communities: AudienceCommunity[];
  /** null = everyone */
  value: AudienceCommunity | null;
  onChange: (next: AudienceCommunity | null) => void;
  /** Inside a community page the audience is fixed, so show it and don't open. */
  locked?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // Esc, the body scroll lock and the click-catcher are the overlay grammar's
  // job now — the scrim closes what the outside-mousedown listener used to.
  const close = useCallback(() => setOpen(false), []);
  useOverlayDismiss(open, close);

  // Nothing to choose between: one destination is not a picker.
  if (locked && !value) return null;
  if (!locked && communities.length === 0) return null;

  const label = value ? value.name : t("community.audience.everyone");

  return (
    <>
      <motion.button
        type="button"
        disabled={locked}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup={locked ? undefined : "dialog"}
        aria-expanded={locked ? undefined : open}
        aria-label={t("community.audience.label")}
        {...press}
        className={clsx(
          "flex h-8 max-w-[240px] items-center gap-1.5 overflow-hidden rounded-pill px-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium ring-1 ring-inset transition-colors",
          value ? "bg-brand/10 text-gold ring-brand/30" : "bg-primary/5 text-muted ring-hairline",
          !locked && "cursor-pointer hover:text-primary",
        )}
      >
        {/* The destination changed: the old one lifts out, the new rises in. */}
        <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={value?.id ?? "everyone"}
          {...swap}
          className="flex min-w-0 items-center gap-1.5"
        >
        {value ? (
          <span className="relative h-4 w-4 shrink-0 overflow-hidden rounded-pill bg-page">
            {value.avatar ? (
              <SafeAvatar src={value.avatar} className="object-cover" sizes="16px" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-[calc(9px*var(--ws-fs))] font-bold text-gold">
                {value.name.charAt(0).toUpperCase()}
              </span>
            )}
          </span>
        ) : (
          <Globe size={13} weight="bold" />
        )}
        <span className="truncate">{label}</span>
        </motion.span>
        </AnimatePresence>
        {!locked && (
          <motion.span
            aria-hidden
            animate={{ rotate: open ? 180 : 0 }}
            transition={snappySpring}
            className="flex shrink-0 opacity-70"
          >
            <CaretDown size={11} weight="bold" />
          </motion.span>
        )}
      </motion.button>

      <ConfirmModalPortal>
        <AnimatePresence>
          {open && !locked && (
            <>
              {/* A picker is not a modal: the composer you are addressing
                  stays visible behind it on desktop. */}
              <OverlayScrim onClose={close} dim={false} label={t("common.close")} />
              <OverlayPanel dragClose={close} variant="anchored" label={t("community.audience.label")}>
                <OverlayHeader
                  title={t("community.audience.label")}
                  onClose={close}
                  closeLabel={t("common.close")}
                />
                {/* Plays once per open. Past six rows the tighter pace keeps
                    the last community from arriving late. */}
                <motion.div
                  role="listbox"
                  aria-label={t("community.audience.label")}
                  variants={communities.length > 5 ? staggerParentFast : staggerParent}
                  initial="hidden"
                  animate="show"
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[calc(8px+var(--ws-safe-bottom))]"
                >
                  <Option
                    selected={!value}
                    onSelect={() => {
                      onChange(null);
                      setOpen(false);
                    }}
                    icon={
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline">
                        <Globe size={20} />
                      </span>
                    }
                    label={t("community.audience.everyone")}
                  />

                  {communities.length > 0 && <div className="mx-3 my-2 h-px bg-hairline" />}

                  {communities.map((c) => (
                    <Option
                      key={c.id}
                      selected={value?.id === c.id}
                      onSelect={() => {
                        onChange(c);
                        setOpen(false);
                      }}
                      icon={
                        <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-pill bg-raised ring-1 ring-inset ring-hairline">
                          {c.avatar ? (
                            <SafeAvatar src={c.avatar} className="object-cover" sizes="44px" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center font-display text-[calc(17px*var(--ws-fs))] font-semibold text-gold">
                              {c.name.charAt(0).toUpperCase()}
                            </span>
                          )}
                        </span>
                      }
                      label={c.name}
                    />
                  ))}
                </motion.div>
              </OverlayPanel>
            </>
          )}
        </AnimatePresence>
      </ConfirmModalPortal>
    </>
  );
}

function Option({
  selected,
  onSelect,
  icon,
  label,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <motion.button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      variants={staggerItem}
      className={clsx(
        "flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors",
        // Figma F · Post to: the chosen destination wears a gold-lit card.
        selected
          ? "bg-brand/10 ring-1 ring-inset ring-brand/30"
          : "hover:bg-primary/5",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary md:text-[calc(16px*var(--ws-fs))]">
        {label}
      </span>
      {selected && (
        <motion.span variants={staggerPop} className="flex shrink-0 text-gold">
          <Check size={18} weight="bold" />
        </motion.span>
      )}
    </motion.button>
  );
}

/** Static "Posting in <community>" line for a locked composer. */
export function AudienceLock({ community }: { community: AudienceCommunity }) {
  const t = useT();
  return (
    <span className="flex items-center gap-1.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted">
      <UsersThree size={15} weight="duotone" className="text-gold" />
      {t("community.postingIn")}{" "}
      <span className="font-semibold text-primary">{community.name}</span>
    </span>
  );
}
