# WorldSpace (social) — notes for agents

Read `CLAUDE.md` for the app itself. This file covers the design system.

## Joshua Miller's WorldStreet design system (since 8 Dec 2026)

WorldSpace wears **Joshua Miller's WorldStreet design system**, the one WorldStreet DS (live docs:
https://worldstreet-ds.vercel.app). Always credit Joshua Miller when you name it.

- `worldstreet/` is synced from the `@worldstreet` registry (`components.json`):
  `npx shadcn@latest add @worldstreet/foundation --overwrite`. Never edit it, never run its `setup.mjs`,
  never `--overwrite` a component. That command also rewrites `src/lib/utils.ts`: keep Social's helpers
  (everything after the DS's `cn` / `formatNumber`) when it does. Rules: `worldstreet/DESIGN.md`.
- The vendored DS v2 file `src/styles/ws-tokens.css` and the `tokens:check` / `tokens:sync` scripts are
  gone. `src/app/globals.css` imports the DS **right after Tailwind**, because the DS resets Tailwind's
  colour, radius, shadow and type scales; Social's `@theme` names and the restored Tailwind defaults
  (text, weights, leading, tracking, shadows, eases) come after it.
- **The token bridge**: the commented `:root` block in `globals.css` defines WorldSpace's own names on the
  DS's (`--ws-bg-page` → `--ws-bg-canvas`, `--ws-bg-surface` → `--ws-surface-elevated`, `--ws-brand-primary`
  → `--ws-brand-solid`, `--ws-status-*` / `--ws-money-*` → the DS's success/warning/error/gain/loss …).
  Every Tailwind class in the app (`bg-page`, `text-muted`, `bg-brand`, `text-gold` …) resolves through it,
  so components keep their class names. Rebrand = repoint there.
  - Names the DS already owns (`--ws-text-primary`, `--ws-text-muted`, `--ws-focus-ring`) are NOT redefined.
    Never write a bridge line that points a name at itself: a custom-property cycle silently kills both.
  - Deliberate overrides of the DS: `--ws-z-toast` stays 1200 (Social's four-step z scale), and Social's
    colour-blind chart ladder `--ws-chart-1..6` wins over the DS charts.
  - `--radius` is pinned to a literal (the DS sets it from `--radius-control`; a calc back to it cycles).
- `data-platform="worldspace"` on `<html>` gives the cobalt brand. next-themes still drives
  `data-ws-theme` (`platform` / `platform-light`); `html.dark` (the DS's switch) follows it, set by the
  pre-paint script in `layout.tsx` and kept in step by `components/theme-provider.tsx`.
- App palettes (`ws-palettes.css`) re-point only Social's brand names; the default (Tide) is the DS brand.
  The shared nav kit (`src/ws/nav`) keeps the DS brand whatever the palette.
- Type: Geist (next/font `--font-geist`) for the UI, Manrope (`--font-manrope`) for `font-display`
  (`--ws-font-display` → `--ws-font-family-brand`). Instrument Serif and JetBrains Mono stay for the
  editorial and ticker voices. Poppins, Public Sans and Instrument Sans are gone.
- The credit link to the DS (its licence) is at the foot of the desktop left rail
  (`components/layout/LeftSidebar.tsx`): keep it.
- Not done yet: icons are still Phosphor / Remix (not `@worldstreet/icons`); creator glass, Studio,
  the voice room, story/editor surfaces, chat themes and the media overlays keep their own literals (art
  and media, fixed-dark on purpose); no `liquid-glass` yet. `CLAUDE.md`'s colour values for DS v2
  (`#0C0A09`, gold `#EAB308` …) are history: the bridge wins.
