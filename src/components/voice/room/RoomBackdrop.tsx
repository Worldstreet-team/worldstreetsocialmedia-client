"use client";

import clsx from "clsx";
import type { CSSProperties } from "react";
import {
  type SpaceRow,
  spaceArt,
  spaceBackground,
} from "@/components/voice/SpaceCard";

/**
 * The room is a stage over its own art, dark in both themes, the way the
 * creator surfaces are: it sits over a picture, and a light pane over a
 * picture blows it out.
 *
 * The house background swaps its night and day pictures with the theme
 * (`--ws-space-house` in styles/spaces.css). The room always wants the
 * night one, so the room's root re-points that property to it, and
 * `spaceBackground()` keeps working unchanged underneath. Same file the
 * `:root` default names; keep the two together.
 */
export const ROOM_HOUSE_NIGHT =
  'url("/images/spaces/house-dark.webp?v=stone") center / cover no-repeat #0c0a09';

/**
 * The room's ink on the stone ladder (redesign 2026-12-02). `.ws-on-dark`
 * (globals.css) pins the theme's ink light for every fixed-dark room
 * surface, but in a cool slate; the room, the rail and the dock spread this
 * over it inline so they read as the WorldStreet stone family instead.
 * Token names only: every class inside keeps meaning the same thing.
 */
export const ROOM_INK = {
  "--ws-text-primary": "#fafaf9",
  "--ws-text-muted": "#a8a29e",
  "--ws-text-subtle": "#78716c",
  "--ws-bg-surface": "#1c1917",
  "--ws-bg-raised": "#292524",
  "--ws-border-hairline": "rgb(250 250 249 / 0.1)",
  color: "#fafaf9",
} as CSSProperties;

/**
 * The art, blurred into colour and light, under a deep veil, so the stage
 * reads as one place and the ink on it holds on any photo. A CSS filter on
 * a painted layer, not a backdrop-filter: it is the ground, and the menus
 * that float over it keep the stack's one backdrop blur.
 *
 * A photo can be anything, so it gets the deepest veil; a legacy swatch is
 * already a dark mesh; the house picture is lit for the night and shows a
 * little more of itself.
 */
export function RoomBackdrop({
  row,
}: {
  row: Pick<SpaceRow, "cover" | "coverImage">;
}) {
  const kind = spaceArt(row);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0c0a09]"
    >
      {/* Past the edges: a blur samples beyond its own box and would leave
          a soft dark rim otherwise. */}
      <div
        className={clsx(
          "absolute -inset-24",
          kind === "house" ? "blur-[40px]" : "blur-[72px]",
        )}
        style={{ background: spaceBackground(row) }}
      />
      <div
        className={clsx(
          "absolute inset-0",
          kind === "photo"
            ? "bg-[#0c0a09]/86"
            : kind === "swatch"
              ? "bg-[#0c0a09]/80"
              : "bg-[#0c0a09]/72",
        )}
      />
    </div>
  );
}
