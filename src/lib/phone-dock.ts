"use client";

import { atom } from "jotai";

/**
 * The phone's bottom stack (owner 2026-12-05): the tab bar, the + and the
 * minimised voice room share the bottom of the screen, and nothing may sit
 * on anything else. Each piece publishes whether it is on screen; this one
 * function turns that into lifts, so the three always agree.
 *
 *   folded bar            open bar
 *   [ room pill      ]    [ room pill ] [+]
 *   (o)            [+]   [ tab bar        ]
 *
 * - Every piece is anchored 12px above the safe area and lifted with a
 *   transform from there.
 * - The room pill sits 8px above the tab bar (the circle when folded).
 * - The + rides above the open bar, level with the room pill when there is
 *   one (the pill leaves it a 64px lane), and drops level with the folded
 *   circle. With no bar on screen the + and the pill share the bottom row.
 * - The live broadcast dock (LiveDock) parks 12px above the whole stack.
 */

/** Tab bar on screen on a phone (not tucked away under a post). */
export const navShownAtom = atom(false);
/** The + is on screen on a phone. */
export const fabShownAtom = atom(false);
/** The minimised voice room is showing as the phone pill. */
export const roomPillShownAtom = atom(false);

export const DOCK_BASE = 12;
export const NAV_BAR_H = 64;
export const NAV_DOT = 56;
export const ROOM_PILL_H = 56;
export const FAB_SIZE = 56;
const ROOM_GAP = 8;
const FAB_GAP = 12;
const EDGE = 16;

export type DockState = {
  navShown: boolean;
  folded: boolean;
  fab: boolean;
  room: boolean;
};

export function phoneDock({ navShown, folded, fab, room }: DockState) {
  const navH = navShown ? (folded ? NAV_DOT : NAV_BAR_H) : 0;
  const roomLift = navShown ? navH + ROOM_GAP : 0;
  const fabLift =
    navShown && !folded ? NAV_BAR_H + (room ? ROOM_GAP : FAB_GAP) : 0;
  // The + and the pill on the same row: the pill stops short of it.
  const shareRow = room && fab && fabLift === roomLift;
  const roomRight = shareRow ? EDGE + FAB_SIZE + ROOM_GAP : EDGE;
  const top = Math.max(
    navH,
    room ? roomLift + ROOM_PILL_H : 0,
    fab ? fabLift + FAB_SIZE : 0,
  );
  return {
    roomLift,
    roomRight,
    fabLift,
    /** Height of the stack above the base line (0 when empty). */
    stackTop: top > 0 ? DOCK_BASE + top : 0,
  };
}
