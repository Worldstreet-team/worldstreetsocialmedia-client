"use client";

import clsx from "clsx";
import {
  type SpaceRow,
  spaceArt,
  spaceBackground,
} from "@/components/voice/SpaceCard";

/**
 * The room follows the theme (owner 2026-12-05). Its root carries
 * `.ws-room` (styles/spaces.css): in the dark it pins the night stage's
 * values, on paper it leaves the light theme's tokens alone. The house
 * background swaps its night and day pictures with the theme through
 * `--ws-space-house`, so `spaceBackground()` needs nothing from here.
 *
 * The art, blurred into colour and light, under a deep veil, so the stage
 * reads as one place and the ink on it holds on any photo. A CSS filter on
 * a painted layer, not a backdrop-filter: it is the ground, and the menus
 * that float over it keep the stack's one backdrop blur.
 *
 * The veil is the page colour (night ink-black, day paper), at a strength
 * per kind of art (`--ws-room-veil-*`): a photo can be anything, so it
 * gets the deepest; the house picture is lit for its mode and shows a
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
      className="pointer-events-none absolute inset-0 overflow-hidden bg-page"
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
        className="absolute inset-0"
        style={{
          background: `color-mix(in srgb, var(--ws-bg-page) var(--ws-room-veil-${kind}), transparent)`,
        }}
      />
    </div>
  );
}
