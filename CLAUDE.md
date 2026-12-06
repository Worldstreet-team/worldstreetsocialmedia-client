# WorldStreet Social — Web Client

Next.js 16 (App Router, Turbopack) frontend for the WorldStreet social platform:
feed/posts, explore, profiles, bookmarks, notifications, DMs, and WebRTC calls.
Frontend only — no API routes, no database. All data comes from a remote gateway.

Workspace-level design rules live in `../CLAUDE.md` (WorldStreet Design System).

## Commands

```bash
npm run dev      # dev server, port 3000 (falls back if occupied)
npm run build    # production build
npm run start    # serve production build
npm run lint     # biome check
npm run format   # biome format --write
```

Package name is `web-v2`. Both `package-lock.json` and `yarn.lock` are committed;
npm is what's currently installed — pick one and stick with it.

## Stack

- **Next.js 16.1.6** + React 19.2 + TypeScript, Turbopack dev
- **Clerk** (`@clerk/nextjs`) — auth on the `worldstreetgold.com` hub's instance. NOT a satellite since 2026-09-29: a production satellite handshakes on every page load, which was the redirect loop; this is a subdomain of the hub's domain, so it shares the session directly. Sign-in and sign-up URLs are the hub's (`proxy.ts`, `ClerkProvider`)
- **Jotai** — client state (`src/store/*.atom.ts`)
- **Ably** — realtime messaging
- **LiveKit** (`livekit-client`) — WebRTC audio/video for DM calls
- **Tailwind v4** (PostCSS plugin, no `tailwind.config`) + `next-themes` dark mode
- **Biome** — lint + format (tabs, not Prettier/ESLint)
- Import alias: `@/*` → `./src/*`

## Architecture

```
src/
  app/            routes; (main) group = feed/bookmarks/notifications/post/profile
                  explore, messages, onboarding are OUTSIDE (main)
  components/     feed/ messages/ profile/ layout/ ui/ skeletons/ providers/
  lib/            *.actions.ts — all backend I/O ("use server" server actions)
  store/          Jotai atoms + cache modules
  providers/      CallProvider (calls: signalling + LiveKit media)
  hooks/          useCallTones, useChatSignals
  const.ts        BACKEND_URL, DEFAULT_AVATAR
  proxy.ts        middleware (see below)
```

### `src/proxy.ts` is the middleware

Next 16 renamed `middleware.ts` → **`proxy.ts`**. Don't create a `middleware.ts`;
edit `proxy.ts`. It runs `clerkMiddleware` and does a lot per request:

1. `createRouteMatcher(["/(.*)"])` — **every** route is protected, `auth.protect()`.
   There is no public route, not even a landing page.
2. Calls `syncUser(token)` → `GET /api/users/sync` on the backend **on every
   matched request**. A 404 from that endpoint redirects to `/onboarding`.
3. Sets a non-httpOnly `has_profile` cookie to skip re-onboarding.
4. On success, stringifies the profile into an **`x-user-data` request header**,
   which `app/layout.tsx` reads via `headers()` and feeds to `JotaiHydrator`.

That header hand-off is how server-side auth state reaches client Jotai atoms —
it's the load-bearing, non-obvious part of the boot sequence.

### Auth → data flow

Every server action mints a fresh Clerk JWT and forwards it:

```ts
const { getToken } = await auth();
const accessToken = await getToken();
// -> Authorization: Bearer <jwt>  to the gateway
```

The gateway **verifies that JWT against a specific Clerk instance**. Consequence:
frontend-only auth mocking cannot produce real data — the Clerk keys must match
the instance the backend trusts. There is no offline/fixture mode in this repo.

## WorldStreet DS redesign (2026-12-02) — READ FIRST, it overrides older look rules below

The whole client was re-skinned to the parent platform's design system
(https://worldstreet-design-system.vercel.app/, WorldStreet skin) and the
WORLDSTREET-BRANCH Figma (Greatness). Visual only: every behaviour, route,
action, atom and prefs key was kept. Where a rule further down this file
contradicts this section (Poppins /
Instrument Sans, "radii are tight", "never rounded-2xl", "only two shadows",
"cards get no shadow", flat settings groups), THIS section
wins. Architecture, behaviour, a11y and
performance notes below still hold.

- **Colours are NOT part of the redesign** (owner 2026-12-04, confirmed
  with the task owner): the house aqua/cyan palette (`tide`, the default)
  and the original grounds (`lagoon`, the default) stay, exactly as on
  `main`; so do the favicon, app icons and every illustration. ws-ds.css
  derives from the existing tokens. Never introduce WorldStreet gold or
  the stone ladder as a default; where a DS spec says "gold", read "the
  brand token" (`bg-brand`, `text-gold`, `--ws-brand-primary`).
- **`src/styles/ws-ds.css`** carries the DS `--cx-*` vocabulary (washes,
  hairline, field, focus border/halo, shadows sm–xl, radii, control
  heights, motion, `linear()` springs) plus the `ws-card` (wash + 20px +
  corner-lit edge), `lit` and `glow-cta` utilities. Every `--cx-*` colour
  is derived from the `--ws-*` tokens (ink washes from `--ws-text-primary`,
  brand from `--ws-brand-*`), so it follows palette, ground and mode. Use
  tokens; never hexes.
- **Font: Manrope only** (next/font in `layout.tsx` → `--font-manrope`);
  headings take weight from size (500–600, never bold), body 400.
- **Radii:** `rounded-sm` 6, `md` 8, `lg` 12, `xl` 16, `2xl` 20 (cards,
  sheets, modals), `3xl` 30, `pill`. Menus 16 with 10px rows.
- **Shadows** map to the DS: `shadow-card` sm, `shadow-nav` md,
  `shadow-pop` lg (menus, popovers), `shadow-sheet` xl (sheets, modals).
- **Motion:** `EASE` is the DS curve `cubic-bezier(.22,1,.36,1)`;
  durations 140/240/600ms (`motion-presets.ts`, `--ws-motion-*`).
- **Theme switch is the DS circle reveal:** `withThemeTransition(apply,
  event)` grows the new theme from the click point (View Transitions,
  `--vt-x/y/r`, `ws-theme-reveal`). Always pass the click event.
- **Shell (desktop):** 264px `LeftSidebar` (folds to a 72px rail, saved as
  `prefs.advanced.sidebarCollapsed`). NO top bar since owner round 2
  (2026-12-03): `WebTopBar.tsx` is kept but not rendered; Notifications and
  the account row live in the sidebar, search is `RailSearch` at the top of
  the right rail (prototype rail: search, wallet, bare banners, live room,
  Weekly Vote board, people to align with), stories show on Home only, and
  a live room announces itself as a `LivePulse` pill that expands to Join. `ProductSwitcher` (replaces the products
  dial; the old ProductsOrbit/ProductsWheel/EcosystemSheet files are kept
  on purpose, never delete them), "Back to the Hub" →
  `https://www.worldstreetgold.com`. Rail cards are quiet `RailCard`s.
  Phone: floating pill tab bar, gold + beside it, Figma side drawer.
  Messages has no top bar either (round 2) and auto-folds the sidebar.
  The sidebar also auto-folds on desktops narrower than 1280px (the
  three columns don't fit). Phone header (owner 2026-12-04, like X): your
  avatar on the left opens the drawer, the WorldSpace helmet is centred.
  `WorldStreetTile` is always WorldStreet gold (it is WorldStreet's mark).
- **Language of components:** posts are rounded-20 cards on `bg-sunken`
  with wash action pills (like stays `text-danger`); one gold primary per
  view, repeated actions (Follow, Join) are neutral pills; chips select
  gold or `bg-primary/10`; DS fields are 48px, radius 16, `--cx-field` +
  focus border/halo; settings groups are hairline cards; stories are
  CIRCLES (owner 2026-12-03, never rounded squares) with a brand-to-red
  live ring; a post card's hover is an edge, not a lighter fill
  (`ws-card-hover` in ws-ds.css: hairline ring + corner-lit edge, mouse
  only); the voice house art is main's, kept quiet behind text; toasts are the Figma pill
  with the tone disc on the right; sticky headers are solid, never blurred.
  Labels are sentence case; uppercase survives only on badges.
- **Creator glass stays fixed dark** over media (MediaEditor, VideoEditor,
  StoryStudio, StoryViewer, StoryPaywall, CallSurface, PremiumSheet,
  app/live, the voice room). Creator Studio follows the theme (owner
  2026-10-16), flat, no borders, no gradients.
- **Prototype port (owner 2026-12-03)**: calm + motion ported from the
  owner's prototype (`design-ref/PROTOTYPE-NOTES.md`, `PORT-BRIEF.md`).
  The shell is ONE centred block (`max-w: 264 + feed + 350`), Messages
  too. The right rail is four cards only (Wallet with hide-balance blur
  `prefs.advanced.hideBalance`, WorldStreet banners, one Space Voice
  card, Weekly vote); Live now, Trending (chips, fold) and Suggested live
  on Explore. The composer rests as one quiet row and unfolds on focus
  (`alwaysOpen` in ComposeSheet). The sidebar auto-folds on /messages and
  /settings without writing the pref; one sliding highlight (`navSlide`).
  ALL feedback is the Pulse: one pill over the column (`useToast`,
  `usePulse`) that morphs instead of stacking. Motion: page-in on route
  change via WAAPI on `#ws-main-scroll` (never remount, never
  template.tsx), posts/stories/compose open from their origin
  (`lib/origin.ts`), own-action like burst / repost spin / bookmark drop
  (this overrides the old "0.98-1 settle" budget for the person's OWN
  taps only), `RollingNumber` for counts, fresh posts grow in, rows
  (notifications, trends) open in place. Not ported on purpose: orange,
  liquid glass, ripples, endless motion, hover zoom.
- **Reference pack** (git-ignored, local only): `design-ref/REDESIGN-BRIEF.md`,
  `design-ref/FIGMA-SPEC.md`, `design-ref/figma/**` (655 captures; the Figma
  is view-only and the MCP cannot read it), `design-ref/ds/` (DS CSS).
- **Phone chrome round (owner 2026-12-05):** the phone header is X's: your
  avatar left (drawer) always, centre/right set per page through
  `<MobileHeader title center right />` (`layout/MobileHeader.tsx`,
  `store/mobileHeader.atom.ts`; `PhoneBar` for shells with their own header;
  `PageHeader` hands its title over on phones). Home = helmet + Subscribe
  (Premium sheet); no bell. Tab bar = one pill of five icons (Home, Explore,
  Vivid, Notifications, Messages) that folds to the active icon on scroll
  down (`navCollapsedAtom`); the + and the minimised voice-room pill share
  one layout (`lib/phone-dock.ts`). Phone inputs are 40px with 16px text.
  Post rows on phones show Like/Reply/Repost; Save/Share/views live in ⋯.
  Dropdowns place through `lib/dropdown-place.ts` + `useDropFollow`: they
  flip by room, follow scroll, close when the trigger leaves, and treat
  `[data-ws-dock]` (bottom docks) and `[data-ws-float]` (sticky headers) as
  obstacles; keep those attributes. Desktop: no sidebar collapse button;
  the folded rail has custom tooltips (`layout/RailTips.tsx`, `data-tip`).
  Stories fold while a post is open at every width. The Pulse hides under
  the drawer and dialogs. The voice room's mic request is "Request mic"
  (icons only on phones). The Space like is a toggle (GET/POST/DELETE).
- **Headers are X's, checked on x.com (owner 2026-12-06):** the bar is
  53px at every width. Avatar on the left only on the five tab pages (Home,
  Explore, Vivid, Notifications, Messages); every other page has a bare ←
  (`<MobileHeader back="/fallback">`, `PageHeader phoneBack`/`leading`,
  `PhoneBar back`) with the title centred 17px 700; Profile is ← + name and
  "N posts" left-aligned (`titleAlign="start"`). Desktop `PageHeader` is the
  same bar (title centred, ← left, bare icons right). Tabs are X's strip
  (15px, active 700, 4px rounded underline as wide as the word), never
  pills; joined communities on Home stay avatar pills. No duplicate row
  under the bar on any page. The Messages and Business columns keep a left
  title on desktop (narrow columns). next-themes 0.4.6 stamps the raw
  "dark"/"light" before paint; `PREPAINT_THEME` (first child of
  ThemeProvider) maps it, or reloads flash the token file's base colours.
- **Mobile first (owner 2026-12-04):** phones follow the Greatness Figma; the
  desktop prototype sizes (TYPE-SPEC) apply from md up.

## Design system

**Read `<workspace>/design-system/` first** — six markdown files that are the
full spec, no Figma access needed: `01-foundations` (color/spacing/radius/
elevation), `02-typography` (the 8-style ramp), `03-icons` (the 74-icon set +
library split), `04-components` (exact measurements for all 20 components),
`05-screens-and-patterns` (the Social 3-column web layout, do/don't),
`06-motion-accessibility` (motion tokens, z-index scale, a11y, data-viz).

The folder is edited over time. When it changes, re-sync the tokens first —
`cp ../design-tokens/tokens.css src/styles/ws-tokens.css` — then re-read the
docs; `tokens.css` usually carries the new values already.

**DS v2 (2026-08-05):** the ecosystem collapsed to ONE stone+gold look adopted
from `<workspace>/dashboard-revamp/` (the hub). `data-ws-theme="platform"` now
resolves to the stone ladder — page `#0C0A09`, surface `#1C1917`, gold
`#EAB308`; `platform-light` → the paper light mode. The attribute wiring below
is unchanged; any `#0B0B0F`/`#FFCC29` values quoted in this file predate v2 —
the vendored token file wins. `<html data-ws-theme="platform">` is set in
`app/layout.tsx` and drives every color.

- `src/styles/ws-tokens.css` — vendored copy of `<workspace>/design-tokens/tokens.css`.
  **Do not hand-edit**; re-sync with
  `cp ../design-tokens/tokens.css src/styles/ws-tokens.css`. It's vendored because
  Next/PostCSS can't import CSS from outside the project root.
- `app/globals.css` maps those vars onto Tailwind v4 utilities via `@theme inline`.
  `inline` matters: it keeps the `var()` in the output, so flipping
  `data-ws-theme` re-themes at runtime with no rebuild.

**Dark is BLACK (owner 2026-09-15).** `globals.css` overrides the token
file's stone ladder under `html[data-ws-theme="platform"]`: page `#000000`,
sunken `#0A0A0A`, surface `#0D0D0D` (= white/5), raised/chip `#1A1A1A`
(= white/10), text greys unchanged. Opaque equivalents, not rgba, because
`bg-surface` paints every modal and sheet. The two live washes for chrome
are `bg-primary/5` (resting: search wells, icon pills, hover) and
`bg-primary/10` (pressed/selected); on black the ink is white, on paper
they flip to black washes, which a literal `bg-white/5` never would.
Messages and the nav use exactly those two; avatar/media placeholders and
solid text buttons stay on the opaque tokens. The override selector MUST
be `html[...]`: a bare `[data-ws-theme="platform"]` block is folded away by
the CSS optimiser because the token file already carries that selector in a
group. The "platform value" column below predates both DS v2 and this.

Use the semantic classes, never a raw palette color:

| Use | Class | platform value |
| --- | --- | --- |
| page background | `bg-page` | `#0B0B0F` |
| card / panel | `bg-surface` | `#15151A` |
| hover / chip | `bg-raised` | `#1F1F26` |
| body text | `text-primary` | `#FAFAFA` |
| secondary text | `text-muted` | `#8E8E97` |
| tertiary text | `text-subtle` | `#64646C` |
| primary CTA | `bg-brand` + `text-brand-on` | `#FFCC29` on `#0B0B0F` |
| gold text/icon | `text-gold` | `#FFCC29` |
| dividers | `border-hairline` | `#26262E` |
| destructive | `text-danger` | `#EF4444` |
| positive | `text-success` | `#10B981` |

Rules that bite:

- **Gold is reserved** — primary CTAs, active nav, brand moments. Never a large
  fill. The composer's Post button is the one gold CTA on the feed; repeated
  actions (Follow) use `bg-primary text-page` so gold keeps its meaning.
- **The palette has no blue or pink.** Post actions map to what exists: reply =
  neutral `text-primary` hover, like = `text-danger`, bookmark = `text-gold`.
- Fonts: Poppins (display) + **Instrument Sans (UI, owner 2026-09-22)**, with
  Public Sans kept in the stack as the loaded fallback, all through
  `next/font` in `layout.tsx` so the files are self-hosted. `globals.css`
  re-points `--ws-font-*` at the hashed families next/font generates.
  **The next/font variable classes MUST sit on `<html>`, not `<body>`.** The
  font tokens are declared on `[data-ws-theme]`, which is `<html>`, and a
  custom property resolves where it is declared: with the variables on
  `<body>` every `var(--font-*)` inside the tokens was undefined, the tokens
  computed to nothing, and the WHOLE app rendered in the device's system
  font from the day the tokens were wired until 2026-09-22. San Francisco on
  a Mac hid it; on a phone people saw their handset's font. To check a font
  is really applied, read `getComputedStyle(document.body).fontFamily` in
  the browser, never the stylesheet.
- **Default text size: the device's own on a phone, 115% on a desktop**
  (owner 2026-10-01: "the texts are too big, the default should be to match
  their devices on mobile"; 115% was the 2026-09-22 default everywhere).
  `defaultTextScale()` in preferences.ts (`PHONE_QUERY`: under 768px or a
  coarse pointer) and the pre-paint script's unset case say the same thing;
  the CSS fallback `--ws-fs-app` stays 1.15. Only someone who never chose
  gets it: an explicit choice synced from the account always wins.

Non-obvious rules the spec enforces, all of which this page now follows:

- **Radii are tight.** 4 / 7 / 10 / 13 / pill. `rounded-2xl` and `rounded-3xl`
  are explicitly banned ("never use 16/20/24 rounded-everything").
- **Never scale on hover.** Rows and cards lighten one ladder step
  (`bg-surface` → `bg-raised`); pressed adds an overlay. No `hover:scale-*`.
- **Only two shadows exist**, `shadow-nav` and `shadow-sheet` (defined in
  `globals.css`). Cards get **no** shadow — the surface ladder does depth.
- **Icons are Phosphor, the Xstream set** (owner 2026-09-28: "softer icons,
  the ones used on the Xtreme project"). Regular weight at rest, fill for
  an active or chosen state (liked, saved, reposted), bold only at tiny
  sizes. The 61 files that used Lucide import from
  `src/components/ui/icons.tsx`, which keeps the Lucide NAMES and draws the
  Phosphor glyph (a `strokeWidth` of 2.4 or more becomes bold, a Lucide
  `fill` becomes the fill weight); new code imports Phosphor directly.
  Remix stays in Messages only (the owner's chat pick). The post action
  row is Repeat, ChatCircle, Heart, BookmarkSimple, Export, Pulse and
  DotsThree at `size-[calc(19px*var(--ws-fs))]` beside 13px counts, in
  36px hover circles, so the icon and its count read as one pair (the
  26px Remix glyphs were twice the count's height).
- **No emoji as icons**, ever. Stay inside the 74-icon set. Known justified
  deviations (the set has no equivalent): `Trash2` (delete post), `Ban`
  (block/not-interested), `Pin` (pin to profile), `AlertTriangle` (toast
  warning), `Link2` (link-preview domain glyph). The command palette's Profile
  row shows the user's avatar because the set has no plain `user` icon.
- **Tabular numerals** on any number that changes (`tabular-nums` on counts).
- **Motion draws from one file: `src/lib/motion-presets.ts`** (owner
  2026-09-20 asked for richer motion, "cool beziers", staggered menus; this
  replaces the old "one easing, three durations" rule for framer work).
  Named curves (`EASE`, `EASE_OUT_EXPO`, `EASE_BACK`, `EASE_BACK_SOFT`,
  `EASE_IN`, `EASE_SHEET`), `DUR`, and the variants every surface spreads:
  `menu(origin)` / `menuStagger(origin)`, `staggerParent(Fast)` +
  `staggerItem` / `staggerPop`, `pop`, `press`, `thumbSpring`,
  `snappySpring`, `sheetSpring`, `swap`, `reveal(i)`, `collapse`. Never
  write a private bezier, spring or duration at a call site. The house
  rules are in that file's header and they are about restraint: frequency
  first (nothing done a hundred times a day gets an entrance), a cascade
  plays on first open only and fits in 300ms, exits never stagger and are
  quicker than entrances, keyboard actions never wait, the person's own
  action pops while other people's roll a number, `exit` needs
  `AnimatePresence`, no `layout` props inside virtualised lists, `layoutId`
  unique per instance. Plain CSS `transition-colors` still rides the token
  defaults in `globals.css` (`--ws-ease`, 120/200/320ms). Animate opacity
  and transform only.
- **Reduced motion has TWO triggers** (audit 2026-09-11): the OS query and
  the in-app Settings > Accessibility toggle, both resolved into
  `html[data-ws-motion="reduce"]` ("on", or "auto" while the OS asks).
  CSS: the flatten ends every animation on its RESTING style, so anything
  hidden at rest needs its end state under the `@media` block AND a
  `html[data-ws-motion="reduce"]` twin. JS: ask `motionReduced()` /
  `useMotionReduced()` from `src/lib/motion.ts`, never `matchMedia`
  directly. framer: a `MotionConfig` in PreferencesProvider obeys the
  setting; use `useReducedMotionConfig`, never `useReducedMotion` (OS only).
  Spinners (`animate-spin`) stay exempt: the spin is the information.
- **Section labels are words, not signage** (owner 2026-09-15: the 10-11px
  uppercase tracked `text-subtle` eyebrow read as "dead headers"). A section
  label is `font-sans text-[calc(13px*var(--ws-fs))] font-semibold
  text-primary`, sentence case, no tracking; a page title is 20-22px
  display semibold; a settings group header is a 15px title with the icon
  and its caption directly UNDER it, not as a footnote after the card.
  The icon beside a header is a BARE GLYPH (owner 2026-09-20: "i don't
  want the background in the icons just clean icons") - no chip, no wash,
  no filled square behind it. Depth around an icon comes from the row or
  block it sits in, never from a tile under the glyph. Do not reintroduce `uppercase tracking-[...]`
  for anything a person is meant to read; badges and the brand lockup
  eyebrow are the only uppercase left.
- **No stone on the black theme** (owner 2026-09-20: "don't use the stone
  background, not the faded stone gray, no no"). The `glass-*` fills were
  literals from the pre-v2 stone palette and the black ladder override
  never listed them, so every frosted block read as a warm grey panel.
  `globals.css` now ends with `html[data-ws-theme="platform"]` rules that
  neutralise them at the same lightness: frost `rgb(20 20 20 / .82)`, nav
  `rgb(22 22 22 / .72)`, toast `rgb(38 38 38 / .72)`, plus
  `--ws-bg-track: #111111` (the last stone in the ladder, under every Tabs
  thumb). `--chat-frost` in `chat-chrome.css` mirrors the frost value;
  change them together. Light mode keeps its warmth, and the sanctioned
  fixed-dark creator surfaces (`.glass-dock`, `.glass-veil`, the Studio's
  `#0F0E0D` / `#171614`, the Story stage) are untouched because they sit
  over photos and video.
- **Ink is white and its variations** on the black theme: primary `#FFFFFF`,
  muted white 62%, subtle white 42% (globals.css override, alpha on purpose
  so the same ink reads over page, surface and chip). The stone greys are
  gone from dark; light mode keeps the paper ink.
- **Four z-index values, nothing else**: `z-sticky` 100, `z-dropdown` 400,
  `z-modal` 800, `z-toast` 1200 (custom utilities in `globals.css`). The
  `z-0/10/20` inside PostCard are intra-card stacking that predate this and sit
  far below the 100 floor, so they can't fight app chrome — left alone
  deliberately.
- **`text/subtle` fails AA.** It's for timestamps, separators, placeholders, and
  decorative icons only, and never under 13px. Real content is `text/muted` or
  better.
- **Hit targets are ≥40×40** even when the glyph is 15px — the action-row icons
  are 15px inside 40px flex-centered targets. Don't shrink the target to match
  the glyph.
- **Anything that loads shows its shape while it loads** (owner 2026-09-29:
  "the comments don't show loading skeleton ... is this something we'll
  keep going back and forth on"). A list in flight renders skeleton rows
  shaped like its real rows (same avatar, lines and action row, so the real
  rows land where the placeholders were), as many as we already know to
  expect (a post's reply count, capped at 4), and never a blank space. No
  empty state until the answer is in ("No comments yet" under a post with
  replies was the failure case), and a failed read says so with a retry,
  never an empty state. Replies: `ReplySkeleton` in
  `components/feed/PostSkeleton.tsx`; the post page and the "View N
  replies" fold both use it.
- **Never block pinch-zoom.** `viewport` in `layout.tsx` deliberately omits
  `maximumScale`/`userScalable`; the spec calls this repo out by name for having
  had `user-scalable=no`.

**The Figma file itself is empty.** `DOkdLhK3pJ9fEwglOwSJfN` contains only a
Cover page — no variables, components, or screens, and no published library
(verified via the Figma MCP). `design-system/` + `design-tokens/` are the real
source of truth; don't burn time trying to pull screens out of Figma.

**Light mode is the canonical `platform-light` token block** (in ws-tokens.css,
synced from design-tokens 2026-08-03). `next-themes` drives `data-ws-theme`
directly via `attribute="data-ws-theme"` + `value={{ dark: "platform", light:
"platform-light" }}` in the root ThemeProvider — there is no app-level light
palette anymore (the old `html.light[data-ws-theme="platform"]` fork in
globals.css was deleted; don't reintroduce it).

## App palettes and chat chrome (added 2026-09-20)

Three independent colour axes, and they must stay independent:

| Axis | Stamp | Owner |
| --- | --- | --- |
| Mode (dark / light) | `html[data-ws-theme]` | next-themes, device-local |
| App palette (brand colour) | `html[data-ws-palette]` | `prefs.appearance.palette`, synced to the account |
| Chat theme | `--chat-*` on the thread pane | per chat / per profile, `chatTheme.ts` |

- **Palettes** (`src/data/palettes.ts` registry, `src/styles/ws-palettes.css`
  values, `components/settings/PaletteSetting.tsx` picker under Settings >
  Display): Tide (default, NO attribute, it is the token file), Cobalt,
  Iris, Orchid, Sunset, Heritage, Mono, and since 2026-09-25 Citrus,
  Steel, Parchment (the last two are inks that flip with the mode, like
  Mono), plus `custom`, derived from a picture (below). A palette block
  may declare ONLY
  the six brand tokens (`--ws-brand-primary`, `-on-primary`, `-active`,
  `-dim`, `--ws-brand-gold-text`, `--ws-glow-brand`), always as
  `html[data-ws-palette="x"][data-ws-theme="platform"]` plus the
  `platform-light` twin. Those blocks are specificity (0,2,1) and the High
  contrast / colour-vision blocks are (0,1,1): a palette that declared a
  status, money, text or border token would silently switch those modes
  off. Money, status, the focus ring and the verified tick never follow a
  palette. Rose / red and emerald / teal were left out on purpose (like is
  `text-danger`; credit is green). The pre-paint script stamps the palette
  before first paint; switch through `withThemeTransition()`.
- **`text-gold` means "brand ink"** and follows the palette. Anything that
  must read as literal gold (prizes, premium) needs a literal, like the
  verified tick already has.
- **Chat chrome**: `themeVars()` always emits a `--chat-chrome-*` set (fill
  = the theme's ground with a tenth of the accent, one step lighter, 88%;
  ink chosen by the fill itself, pushed to 7.5:1 or better). The
  `.chat-chrome` / `.chat-chrome-solid` classes (`src/styles/chat-chrome.css`)
  re-point the INK tokens inside the bar so `text-muted`, `bg-primary/5`
  and `border-hairline` re-theme with no class churn. Never put
  `.chat-chrome` on the element that carries `themeVars()` (a property
  that reaches itself is a cycle, the `--ws-fs` bug again), never re-point
  `--ws-bg-*` in it, and no blur (the thread card has the one blur). The
  flat house theme's chrome is exactly the app frost.
- **A theme reaches everything between the bars (audit 2026-09-25).**
  `themeVars(t, mode)` derives a GROUND family from the theme's own ground
  (`groundOf`: the solid, the gradient's middle, a picture's tint walked
  to its pole) and from it: `--chat-ground(-ink/-ink-muted/-ink-subtle/
  -hairline/-wash)`, `--chat-pill-bg/-ink` (stamps, system rows,
  tombstones, the drop chip), `--chat-reaction-*` (opaque chips in the
  ground's step, ringed in the ground), `--chat-tick/-tick-read`,
  `--chat-accent-on-ground`, `--chat-link-theirs` and
  `--chat-mention-theirs-bg` (the accent WALKED toward their ink until it
  reads 4.5:1 on their bubble; the raw accent failed on 20 of 22 cards),
  `--chat-sender-1..6` (the group name hues, walked the same way),
  `--chat-chrome-chip/-accent`, `--chat-send-bg/-ink`, `--chat-card-bg`.
  On the house theme every one resolves to an app token. Pass `mode` so
  the token branch can test contrast against the ladder. `.chat-ground`
  (chat-chrome.css) sits on the LIST wrapper and re-points the ink tokens
  between the bars; `.chat-bubble-ink` on `[data-bubble]` makes ink
  classes inside a bubble mean the bubble's ink. Neither may sit on the
  element carrying `themeVars()` (the cycle rule). Their payment card and
  the call log row wear their shore; the long-press menu and reaction bar
  are `.chat-chrome-solid`. A card may set `group` to choose its shelf;
  the shelves are Colour, Places, Artwork, Photographs. `sameTheme`
  compares canonical (sorted, undefined-free) shapes.
- **Themes read from a picture, coloured bars, the doodle on painted
  grounds (owner 2026-09-25).** `theme/imageTheme.ts`: `sampleImage()`
  reads a picture small (48px, cover) into a tint, a tone (dark under
  0.35 mean luminance), the most vivid hue's colour (the mean of that
  hue's most vivid sixth, never its plain mean, which lands on mud) and
  a second hue at least 45 degrees away; `themeFromSample()` builds the
  whole theme on the card rules (mine walked to 0.18 luminance for white
  ink, theirs 1.6:1 off the ground in the dark and 1.2:1 on paper). An
  own photo is sampled from the FILE at upload (the presigned copy would
  taint a canvas) and stores `tint` and `tone` on the wallpaper, which
  the gateway's `sanitizeTheme` keeps, so `groundOf` derives the family
  for it like a preset. Doors: the "Your picture" tile, first on the
  Photographs shelf (opens the studio on the derived draft), the upload
  in the studio (derives on the way in) and "Colours from the picture"
  under a preset or a just-picked photo. `chrome: "quiet"` on a theme is
  the 2026-09-20 tinted bar; unset means COLOURED: on a dark ground the
  bar is ground and accent in equal parts, walked into the dark until
  white holds 7.5:1, on paper a pastel of the accent. The studio's "Top
  bar and composer" tabs set it; a card never carries it (canon drops
  undefined, so a saved card still matches). A solid or gradient ground
  wears `.chat-doodle` (chat-chrome.css), the house mask painted in
  `--chat-doodle-ink` (the accent as it reads on that ground) at
  `--chat-doodle-alpha` (0.2 under light ink, 0.14 on paper); a picture
  never does. Gallery cards show the bar band and the doodle
  (`ThemePreview` compact, `houseDoodle`). The Artwork shelf gained the
  comic-book set the same day (Rooftop, Gamma, Vigilante, Cosmic, Storm
  Front, Symbiote, Multiverse, Arc Light): original drawn wallpapers in
  those moods, no character, logo or trademarked name, because the
  owner's "Spider-Man, Marvel" pictures cannot ship; a person who wants
  the real art brings the picture and the theme is read from it. The
  Photographs shelf then gained twelve pictures found online the same
  day (Thunder, Low Orbit, Celestial, Helix, Ice Cave, Night Grid, Dew
  Web, Kabukicho, Ferro, Gateway, Bay Lights, Carousel): Wikimedia
  Commons finds, public domain, CC0 or CC BY only (never ShareAlike, so
  a crop is clean), 1440 by 900 webp in `public/wallpapers`, credits in
  `credits.json` (CC BY needs the credit shown somewhere before this
  ships wide). Each card's hero colour is set by hand on the sampler's
  two routes: a light colour stays light with dark ink, a deep one goes
  under 0.18 luminance for white ink; the light card is a painted pale
  ground from the same accent.
- **The browser's own chrome follows** (`providers/ThemeColorSync.tsx`
  in the root layout, `browserChromeAtom`). The `theme-color` meta is
  rewritten to the resolved page colour when the mode or palette moves,
  and to the open chat's bar colour on a phone (MessageBox publishes
  `--chat-chrome-solid` through `resolveCssColor`, which paints a probe
  so `var()` and `color-mix()` resolve). A head observer puts the value
  back after the router re-renders the layout's static black tag on
  every navigation. Safari tints its tab bar with it, Chrome and Samsung
  the address bar, an installed app its title bar.
- **A custom app palette from a picture**: `palette: "custom"` with
  `appearance.custom`, thirteen flat strings (seed and six tokens per
  mode; the gateway keeps one object level of scalars under a
  namespace). `src/lib/palette-derive.ts` `paletteFromSeed` keeps the
  seed's hue and saturation and walks lightness until the dark ink holds
  7.2:1, text 11:1 on black and 5.8:1 on paper; a near-grey seed becomes
  Mono. The values ride inline on `<html>` as `--ws-custom-*` (stamped
  by the pre-paint script and `applyPrefsToDocument`, both validating
  every field) and the `custom` blocks in ws-palettes.css map the six
  brand tokens to them. The picker's eleventh swatch, From a picture,
  samples with `sampleImage` and takes its accent as the seed.
- **Wallpapers**: `WALLPAPERS` rows carry a measured `tint`; nothing is
  sampled at runtime. The generated set lives in `public/wallpapers/gen`
  (dark under 3.5% luminance, light over 80%, so frost 0 / dim 0). Card
  key order must match `normalizeTheme` output or `sameTheme` never marks
  the card selected. The gallery is three shelves: Colour, Artwork,
  Photographs.

## Settings regroup and flat redesign (owner 2026-10-07)

Supersedes the parts of the 2026-09-20 section below that it contradicts
(frosted blocks, "never a row of option chips", every rail section open
with carets, the section list, the header pill). Designed on the pen.dev
canvas first, then wired as designed.

- **Sections are grouped by what someone came to do**, not by where the
  code keeps them (`CATEGORIES` in `sections.tsx`): Activity
  (Notifications, Messages), Privacy (Visibility `privacy`, Blocked
  accounts `blocked`), Content (Feed & topics `feed`), App (Display &
  accessibility `display`, Data usage `data`), Account (Account, Premium).
  Chat used to be split across Safety, Data & feed, Notifications and
  Display; every chat preference is in **Messages** now (who can reach
  you, what they see, in a chat, voice notes). `MessageSettingsSheet`
  still carries the same rows, so a new messaging preference gets a row in
  both places. Old ids redirect via `LEGACY_SECTIONS` (`safety` → `privacy`,
  `topics` → `feed`), keeping the `#group-` hash.
- **Groups are flat**: `SettingGroup` is a small uppercase heading, its
  caption, then hairline rows. No block, no icon. The section page opens
  with a 30px display title and the section's `caption` (on `SectionDef`).
- **Short choices are segmented on a desktop.** `SelectRow segmented`
  (`true`, or `"auto"` = `fitsSegmented`: three or fewer options of 12
  characters or less) renders `Segmented`, a radio group with a sliding
  wash. A phone always gets the dropdown and its `PickerSheet`. `Choice`
  in `SettingRows.tsx` uses `"auto"`. It is OPT-IN on `SelectRow` because
  the row is shared with `GroupSheet`, `PollComposer` and the messages sheet.
- **The rail is flat and only the open section folds out its groups.**
  Overview, then the five labels, bare glyph + name, the open one on the
  sliding wash with a cyan glyph. `prefs.advanced.collapsedSettings` is no
  longer read. Messages wears a New badge until the "chat settings moved
  here" notice (`MESSAGES_MOVED_KEY`, via `useTourSeen`) is dismissed.
- **The header is a plain sticky bar**: breadcrumb on the left,
  `SaveStatus` on the right. `SaveStatus` replaces the permanent green
  "Synced to your account" pill, which claimed synced before anything had
  happened. It reads `saveState` from `PreferencesProvider` (`idle` →
  `saving` → `saved` for 2s → `idle`, or `error` with Retry). A failed
  PATCH now goes back into `pending` instead of being dropped.
- **Scope is said on the row**: `tag="device"` on settings that never leave
  this device (Theme, Language); `tag="both"` on reciprocal privacy (read
  receipts, typing, online status). The save receipt never over-promises.
- `content.showStories` finally has a row (Feed & topics → Timeline,
  "Stories at the top of Home"); `StoriesRail` already obeyed it.
- **Mute** (owner 2026-10-07), Settings → Privacy → Muted. One-way and
  silent: a muted account's posts leave your feeds and its actions stop
  notifying you; it can still see you and message you, and is never told.
  Entry points: "Mute @x" in the post menu (above Block) and Mute/Unmute in
  the profile menu (`isMutedByYou` from the gateway). Muted words are whole
  word, any case ("eth" never hides "method"); scripts without spaces
  (Chinese, Japanese, Thai) match anywhere. Actions in `lib/mute.actions.ts`;
  the list is saved whole (`PUT /users/me/muted-words`). Neither list rides
  `x-user-data`: the header is an allow-list.

## Settings wears the Messages makeover (owner 2026-09-20)

Two rounds the same day. First the owner rejected the pill-chip, card-on-card
Settings ("child's play") and picked the Inspector row shape from four mocked
directions; then asked for "the make over we gave the messages", with custom
components, a proper sidebar, icons, headers and master search. The result:

- `src/components/settings/inspector.tsx` is the kit. `SettingGroup` is a
  frosted block (`rounded-2xl glass-frost backdrop-blur-xl`, the inbox
  block) with a bare icon glyph, a 17px display title and its caption.
  `SettingRow` is name with the explanation under it, control at the right
  edge, hairline between rows. `Select` is the designed dropdown: a pill
  trigger on the rest wash, a PORTALLED menu (a block with backdrop-filter is
  a stacking context, so an in-block menu is painted over by the next
  block) that unfolds with `menuStagger`, arrows / Home / End / typeahead /
  Escape, focus returned to the trigger. `SelectRow`, `ToggleRow`,
  `ValueRow`, `rowButton` build on those. `Choice` and `Toggle` in
  `SettingRows.tsx` are thin names over them. Never a native `<select>`,
  never a row of option chips, never a bespoke block.
- `SettingsNav` is the inbox column: a masthead block (title, identity,
  master search well) and a map block (You / App labels, bare icon + name,
  one sliding pressed wash). It is a REAL sidebar (owner 2026-09-20):
  every section shows its groups by default, with a caret that collapses
  one back up; the `collapsed` set holds only what the person shut. A
  group inside the open section is a button that scrolls; a group anywhere
  else is a `<Link>` to `/settings/<section>#group-<id>` and has to be one
  (a `router.push` from inside the same catch-all route is a no-op). The
  open section reads by the wash behind its row and by the glyph's weight,
  never by a filled chip.
- **The landing is an Overview, never a section** (owner 2026-09-20, asking
  what a person wants to see first). `/settings` renders
  `SettingsOverview`, in this order: who you are and the way out, then the
  few things most people came to change (Notifications, Theme, Text size,
  Who can start a chat with you, Data saver), with the map always beside it
  in the sidebar and search above that. It used to open on Account, so the
  first screen was a username field and Delete account. `SECTIONS` is
  ordered by how often a section is the REASON someone opened settings
  (notifications, safety, display, data, topics, then account and premium);
  destructive things stay furthest from the door. A new top task goes in
  the Overview only if it is a control someone can change right there, not
  a link that repeats the map.
- **On a phone, Settings is a hub and its pushes, not the sidebar**
  (owner 2026-09-20, picked mobile directions A + B from
  https://claude.ai/artifact/4B2ffmPRP4fm7MkV85LKLi). The first phone flow
  was the desktop tree squeezed into 440px: 1.7 screens, a five-row quick
  block of two-line explanations, indented sub-rows, and no row saying what
  it was set to. Under `lg`, `SettingsNav` renders `SettingsHub`: four
  tiles (Theme, Text size, Data saver, Who can message) that show their
  value and open a `PickerSheet`; then the sections as a grouped list where
  every row carries a live summary ("Dark · 100% · English"); then Sign
  out. It fits one screen. The tree block renders on a phone only for
  search results. A section page on a phone is a back arrow, a title and
  its blocks: no chip strip.
- **`Select` is a bottom sheet on a phone.** `isPhoneWidth()` is read when
  it opens; under `lg` the options rise as `PickerSheet` (drag or scrim to
  close, 48px rows), otherwise the hanging menu. Never build a second
  dropdown for a phone.
- **Row explanations fold on a phone.** `SettingRow`'s name is a button
  under `lg` that opens the explanation; on a desktop it is always shown.
  Ten settings were ten paragraphs, and the screen read as a document.
- The global create button (`CreateFab`) is hidden on `/settings`: it sat
  over the last hub rows and the right-edge controls.
- **UI state a person sets by hand belongs on the account too.** The
  settings sidebar's collapsed sections live in
  `prefs.advanced.collapsedSettings`, not component state, so a reload, a
  second tab or another device finds the rail as it was left (owner
  2026-09-21: "if i close or collapse sumn it doesn't persist, it just
  flips back to default"). `setPrefs` is optimistic, so the caret still
  answers instantly.
- **One-time cards are seen once per ACCOUNT** (owner 2026-09-21). The
  welcome tour and both what's-new cards used a localStorage flag, so every
  new browser or phone replayed them. `useTourSeen(key)` in
  `src/lib/use-tour-seen.ts` keeps the list in `prefs.advanced.seenTours`
  (the gateway already stores and syncs the `advanced` namespace, no
  gateway change). A card must wait for `ready` (the account's copy has
  loaded) before opening, or a new device flashes it; localStorage stays
  as a fast echo and as the migration path, written up to the account the
  first time it is found. Any new one-time surface uses this hook, never a
  bare localStorage flag.
- **The Settings what's-new card** (`SettingsFeatureTour`, mounted in the
  settings layout, gate `ws-settings-whats-new-v1`) follows the Messages
  one, with three owner notes from 2026-09-21: the colour slide carries the
  seven palette samples LIVE (picking one recolours the app behind the
  card); the text section is its own `bg-surface` with a 28px curved top
  that rides over the artwork, and the artwork box runs 28px past its 16:9
  so the corners open onto art, not bare ground; and the artwork wears the
  chosen colour through a `mix-blend-hue` layer of `--ws-brand-primary`.
  That works because the art is paper-cut greys with ONE saturated accent:
  a grey has no saturation for a hue blend to act on. It is skipped on the
  default palette and on the colour slide, whose fan is seven different
  colours on purpose. New artwork for this card must keep to greys plus a
  single accent or the blend will repaint it.
- **No taglines** (owner 2026-09-20: "remove the tagline in the
  settings"). A section row is its name; the header pill is the section
  title. The one-line `hint` on `SectionDef` is kept as data but is not
  rendered. Group captions stay: they explain what a group does, which is
  not a tagline.
- Jumping to a group scrolls `#ws-main-scroll` by hand with the header
  pill's measured height as the offset, never `scrollIntoView`: the header
  floats, and a block that lands at the container's top edge lands under
  it.
- Master search: `SEARCH_INDEX` in `sections.tsx` lists EVERY row by its
  visible name with its `group`. A result links to
  `/settings/<section>#group-<id>`; the page scrolls there, rings the block
  for a moment and clears the hash. A new row needs a line in that index.
- The page header is the thread header's frosted pill (section icon, title,
  hint, sync status), floating over a padded column of blocks.

## Finance-native feed layer (added 2026-08-02)

The feed's signature features, all driven by the `money/*` tokens
(`--ws-money-credit/debit/convert` → Tailwind `text-credit`, `text-debit`,
`bg-convert/10` via `globals.css`):

- **Market Pulse was removed 2026-08-03** — the old right-rail ticker card
  (`components/market/MarketPulse.tsx` + `src/data/market.ts`) was a
  hardcoded fixture and no market endpoint exists on the gateway, so it was
  deleted rather than ship fake data. Reintroduce only against a real
  `GET /api/markets/summary`.
- **Rich post text** (`components/ui/RichText.tsx`) — `renderRichText()` links
  URLs, `$cashtags` (convert-chip wash), `#hashtags` and `@mentions`. Used by
  PostCard; entity links carry `relative z-10 pointer-events-auto` +
  stopPropagation to stay clickable above the card's overlay link.
- **For You / Following tabs** (`components/feed/FeedTabs.tsx`) — gold
  underline slides via framer-motion `layoutId`. State in
  `store/ui.atom.ts:feedTabAtom`. "Following" filters client-side by
  `followingIdsAtom`, which RightSidebar's Follow buttons populate — so
  following someone immediately fills the tab.
- **Ctrl/Cmd+K command palette** (`components/ui/CommandPalette.tsx`,
  mounted in `app/layout.tsx`) — navigation, New post, and explore search.
  The right-rail "search box" is actually its trigger button.
  Keyboard order is sorted to match rendered group order — don't remove the
  `GROUP_ORDER` sort or arrowing jumps visually. Its global listener also
  handles `/` (open palette) and `n` (focus composer), both guarded so they
  never fire while an input/textarea/contentEditable has focus.
- **Composer character ring** (in `PostComposer.tsx`) — 280 budget shared
  with PostCard's truncation. Gold → `status/warning` at ≤28 remaining →
  `status/danger` over; Post disables when over.
- **Verified badge** — `shield-check` in gold next to author names
  (`post.author.isVerified`).
- **Back-to-top pill** (in `Feed.tsx`) — appears past 800px scroll,
  `z-sticky`, `bg-raised` pill.
- **ConfirmModal / ImageModal are on-token now** (scrim, z-modal, radius 13,
  shadow-nav, no scale hovers, tabular counter) — don't reintroduce raw
  zinc/black classes from git history.
- **Intro animation** — the `animate-rise` utility (globals.css: opacity +
  8px rise, motion-slow, `backwards` fill) orchestrates page load: left rail
  cascades (logo → nav items 30ms apart → Post → profile), header at 40ms,
  composer 100ms, posts 160ms + 60ms/post (first paint only —
  `introPlayedRef` in Feed.tsx zeroes delays afterward), right rail
  60→300ms. Stagger with inline `animationDelay`; goes
  instant under prefers-reduced-motion via the global block. Micro-motion:
  like = 0.98→1 settle + count rolls 8px (framer), tab switch re-keys the
  post container so it rises, back-to-top pill enters at base / exits
  fast-fade.
- **Nav icons come from the lucide set via `src/data/sidebar.tsx`** (renamed
  from .ts; MobileBottomNav has its own copies). The old
  `src/assets/icons/*` vectors are unused by nav — don't wire them back;
  03-icons says web nav uses lucide, mobile app vectors are the mobile
  exception. Active nav = strokeWidth 2.5, same glyph.
- Trend rows use the 03-icons accent-chip rule: `trending-up` in
  `accent/social` on a 13% wash (`bg-accent-social/[0.13]`).

`/explore` `searchParams` is now correctly awaited (the Next 16 violation
noted below is fixed).

## Platform-wide UX layer (added 2026-08-03)

- **Route transitions**: `app/template.tsx` remounts per navigation and
  replays `animate-rise` — the page-transition mechanism. Fixed/portal UI
  must stay in `app/layout.tsx` (outside the template's transient transform).
- **Welcome tour** (`components/ui/WelcomeTour.tsx`, mounted in root layout):
  4-step first-run modal, gated by localStorage `ws-social-welcome-v1`,
  replayable via the palette action "Replay the welcome tour"
  (`welcomeTourOpenAtom`).
- **The wordmark writes itself, with a drop of ink at the pen tip** (owner
  2026-09-23). PARKED the same day ("just put only the texts for now no
  animation"): `ANIMATE = false` in BrandRitual renders the still word from
  the same paths; flip it to bring everything below back. The shipped
  animated version is the git tag `wordmark-animated`. `BrandWord` in `layout/BrandRitual.tsx` draws "WorldSpace."
  from REAL PATHS: `layout/wordmark-glyphs.ts` is every contour of Poppins
  700 as its own closed path with its measured length, cut by
  `scripts/wordmark-glyphs.py` (re-run only if the display face changes;
  never hand-edit). The first cut dashed SVG `<text>` with one 430-unit dash
  for every glyph; the W's outline is 546, so part of the W was on screen
  before the draw began, which the owner saw as the start "jumping to a
  state". Each contour now has `pathLength` 1000, so every outline goes from
  nothing to closed in the same beat. A brand-coloured drop rides each pen
  tip and fades back into the line: seven stacked dashes (`DROP` in
  BrandRitual) that share the line's offset through the
  `0, 1000 - t, t, 2000` dash trick, so they cannot drift out of step. The
  loop is a palindrome (`alternate`): the exit is the entrance played
  backwards, 60ms per letter both ways. It is slow on purpose (owner: "so
  it stays a bit instead of just doing it fast fast"): 5.6s each way, the
  word finished on screen for about 5s a lap. Once it has landed, a glint
  crosses it once a lap: one band of brand colour leaning 20 degrees
  ("slant it so it doesn't just look straight"; `GLINT` in BrandRitual),
  solid across about a letter and a half, masked to the letterforms,
  sliding left to right at an even pace in about 0.9s, on its
  own 11.2s animation locked to the loop. Reasoning and keyframes live with
  `.ws-wordmark` in globals.css. Reduced motion (both
  triggers) stops the clock and rests on the finished word. After editing
  that CSS, check the served stylesheet: the Turbopack dev cache replayed
  the old one twice here.
- **The space logo is WorldSpace's mark: use it on anything WorldSpace**
  (owner 2026-10-15: "always use the space logo when doing anything about
  worldspace"). The space logo is the astronaut helmet with the W on its
  visor: `public/images/worldspace-mark.png`, byte for byte the app icon
  `src/app/icon.png` (256px, palette-encoded, 11KB; never ship a
  full-colour encode). The bare W (`BrandMark`, `wsa-mark.png`) is
  WorldStreet's. First use under this ruling: the sign-in bridge in
  `proxy.ts`. History: the helmet was retired on 2026-09-22 ("remove the
  worldstreet austronaut") and `BrandMark`, the stroked W in
  `layout/BrandRitual.tsx`, took its place in the rail lockup, the mobile
  bar and the welcome tour, which still show the W; an empty profile
  banner is the bare sunken ground. Moving those back to the helmet is the
  owner's call, not a drive-by.
- **Verified badge**: `src/assets/icons/VerifiedIcon.tsx` is now Phosphor
  `SealCheck` filled in gold (never blue) and is THE badge everywhere —
  PostCard, Profile, explore, modals all route through it. Its `color` prop
  is accepted-and-ignored on purpose.
- **Theme toggle**: sidebar Sun/Moon button via next-themes
  (`attribute="data-ws-theme"`, `value={{ dark: "platform", light:
  "platform-light" }}`, default dark, no system). Light mode is the canonical
  `platform-light` block in ws-tokens.css (gold text `#8A6C00` for AA);
  shadows soften via `--ws-shadow-nav/-sheet` indirection in globals.css.
  **The switch cross-fades** (added 2026-08-03): always call `setTheme`
  through `withThemeTransition()` from `src/lib/theme-transition.ts` — it
  uses the View Transitions API (flushSync inside the snapshot) or the
  `.theme-switching` CSS fallback in globals.css, one motion-slow beat with
  the token ease, instant under prefers-reduced-motion. A bare `setTheme`
  call snaps.
- **Sidebar brand = the unified ecosystem lockup** (ratified 2026-08-03, see
  design-system 04-components → TopNav): gold wsa-mark 26px unboxed
  (`/images/wsa-mark.png`) + "WorldStreet" Poppins SemiBold 15 + gold
  uppercase "SOCIAL" eyebrow — identical structure to Academy/Shop. The
  mobile header uses the same mark. "More" opens a rich "More from
  WorldStreet" panel (icon chips + descriptions for
  Dashboard/Academy/Xstream/Shop — DS labels, never "XTreme").
- **TWO glass families, and they are not interchangeable.**
  1. **Creator glass** (owner ruling 2026-08-25) — MediaEditor/VideoEditor/
     Story Studio use the `glass-*` utilities (heavy backdrop-blur, white
     CTAs, Phosphor icons). It is **fixed-dark in BOTH themes on purpose**:
     it floats over photo and video, where a light pane blows out the media.
     Don't retoken the editors back.
  2. **Adaptive glass** (owner ruling 2026-08-26) — app chrome the reader
     looks at for minutes: `.glass-nav` (floating mobile tab bar),
     `.glass-card` / `.glass-tile` / `.glass-tile-on` (onboarding). These
     **follow the theme** — dark pane on stone, light pane on paper, ink from
     the normal text tokens. Do NOT use the fixed-dark `glass-*` set here; it
     produces a dark bar on a white page.
  Both need their own `backdrop-blur-*` at the usage site, and glass only
  reads as glass over something: `.ambient-field` is the brand-tinted radial
  ground built for that. Over flat page colour a blurred pane is a grey box.
- **No backdrop-blur beyond those two families** (ecosystem ruling
  2026-08-03): sticky headers are solid `bg-page` + hairline, drawer/modal
  backdrops are flat `bg-scrim`. The mobile bottom nav is now the sanctioned
  exception — it floats (inset, `rounded-pill`, `--ws-nav-float`) and blurs.
- **No film grain in Social** (owner ruling 2026-08-26). `ws-tokens.css`
  ships an app-wide turbulence overlay on `body::before` at 2% opacity
  ("house atmosphere"); it reads as texture over the page here and is killed
  in `globals.css` with `[data-ws-theme="platform"] body::before {
  content: none }`. That override lives in globals.css — NOT edited out of
  the vendored token file — so it survives the next `cp` re-sync. If texture
  reappears, check that rule first.
- **NextTopLoader is gold** (`var(--ws-brand-primary)`, 2px, no spinner) —
  don't revert to the default blue or a raw hex.
- Bookmarks/notifications/profile pages are on-token (no zinc/raw palette).
  Notification icon colors map to tokens: like=danger, follow=primary,
  reply=muted, repost=success, mention=gold.

## Full retoken sweep (2026-08-03) — the whole app is on-token now

Every remaining raw-palette surface was converted to semantic classes:
**Messages** (MessageBox, NewConversationModal, CallModal, VoiceMessage,
MediaModal, `app/messages/layout.tsx`), **Explore** (ExploreClient),
**Onboarding** (since rebuilt again — see "Onboarding" below), **post detail**
(PostPageScreen), **EditProfileModal / FollowsModal**, **Skeleton /
ProfileSkeleton** (both use the `skeleton` utility now), and
`(main)/layout.tsx`. A grep for
`zinc-|gray-|slate-|blue-|yellow-|red-|green-|purple-|pink-|bg-white|bg-black|text-white|text-black|rounded-2xl|rounded-3xl|hover:scale`
across `src/` returns only `translate-*` false positives — keep it that way.

Details that were fixed in the same pass (don't reintroduce):

- **DM bubbles**: mine = `bg-brand text-brand-on`, theirs = `bg-raised
  text-primary`, radius `rounded-xl` (13px). VoiceMessage inherits via
  `text-brand-on`/`text-primary`.
- **FollowsModal imported lucide's `VerifiedIcon`** (blue check) — now routes
  through `@/assets/icons/VerifiedIcon` (gold seal) like everywhere else.
- **Explore defends with `?? []`** around `res.data.popularTweets` /
  `trendsForYou` — keep those guards; the gateway shape isn't guaranteed.
  Explore's inert "Show more" div was removed.
- **Empty states** use the `EmptyState` component: explore no-results (users +
  posts), post-not-found. Messages' cartoon-PNG empty state was replaced with
  the on-token icon-circle pattern; the conversation list has a proper empty
  note.
- **Hit targets**: the chat header's Phone/Video/Info icons are wrapped in
  40×40 buttons with aria-labels.
- **Modal motion** is normalized: scrim `bg-scrim`, panel `bg-surface border-
  hairline rounded-xl shadow-nav`, enter/exit `scale 0.98 / y 8`, 0.2s token
  ease, `z-modal` (no more `z-[9999]`/`z-200`).
- `.bak`/`.bak2`, `Explore.dac` (stale explore copy) and the never-imported
  `theme-toggle.tsx` were deleted. `proxy.ts` no longer logs the JWT.
- Onboarding's `animate-in fade-in ...` classes (tailwindcss-animate, not
  installed) were replaced with `animate-rise`.

Not fixed on purpose: pre-existing lint noise in these files (array-index
keys, `any` types) — only dead imports were removed.

## Standard-platform UX layer (added 2026-08-03, second pass)

Benchmarked against X/Threads-class clients; these are now in place:

- **`app/not-found.tsx` + `app/error.tsx`** — branded 404 and route error
  boundary (EmptyState language, gold CTA, `animate-rise`). The error page
  shows `error.digest` and offers `reset()`.
- **Unread badges** on Notifications *and* Messages in all three navs
  (LeftSidebar, MobileNavigation drawer, MobileBottomNav).
  `unreadNotificationsCountAtom` (ui.atom) is seeded once per app load by
  `components/providers/NotificationCountSync.tsx` (mounted in root layout);
  the notifications page zeroes it when it marks everything read.
- **Page titles**: root metadata uses a `template` ("%s · WorldStreet
  Social"). Server pages export `metadata`; client pages (bookmarks,
  notifications) get it via tiny `layout.tsx` files; profile uses
  `generateMetadata` for `@username`.
- **Composer drafts** persist to localStorage (`ws-social-draft`) and restore
  on mount. The clear branch is gated on a "had content" ref — do NOT
  "simplify" that; a bare clear-on-empty effect deletes the draft in
  StrictMode before the restore lands (found empirically).
- **Paste-to-attach**: pasting an image into the composer attaches it (same
  4-slot pipeline as the picker).
- **Feed infinite scroll**: IntersectionObserver sentinel (600px rootMargin)
  around the "Show more posts" button auto-loads the next page; the button
  remains as fallback, with an inline brand spinner while fetching.
- **`formatTimeAgo` in `lib/utils.ts`** is THE post timestamp everywhere
  (feed, explore, post detail, profile): s/m/h/d, then "Aug 2", then
  "Aug 2, 2025". No more raw `toLocaleDateString` on posts.
- **A11y/platform**: skip-to-content link in root layout targeting
  `#main-content` (set on both column layouts); `viewport.themeColor`
  `#0B0B0F`; `disableTransitionOnChange` was removed from ThemeProvider so
  the theme cross-fade fallback can work.
- The dead `animate-in`/`zoom-in`/`slide-in-*` classes (tailwindcss-animate
  was never installed) are gone from the sidebar More panel and badges —
  replaced with `animate-rise`. Don't reintroduce that plugin's classes.

## Calls and chat realtime (rebuilt 2026-08-26)

**Calls were theatre before this.** `call-manager.sendSignal()` had an empty
body, so an invite never left the browser; `acceptCall()` faked a connection
with a 1.5s `setTimeout` and flipped the UI to "connected" with no media
anywhere. `useCloudflareCalls` was the same story a layer down (`peerConnection`
declared and never assigned, `handleSignal` empty). Both are deleted. Don't
resurrect them from git history.

The media plane is **LiveKit**, not Cloudflare Calls, because it owns
offer/answer, ICE and renegotiation, which is exactly the part that was never
written. Same LiveKit project as Xstream; the gateway needs `LIVEKIT_URL`,
`LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Rooms are namespaced `dm-<convId>`
so calls and broadcasts can't collide.

Two planes, and it matters which is which:

| Plane | Carrier | What rides it |
| --- | --- | --- |
| Signalling | Ably, via the gateway | ring / accept / decline / end / busy / cancel |
| Media | LiveKit room per conversation | the actual audio and video |

- `lib/call-manager.ts` is framework-free: CallProvider injects auth and
  transport. Mic is enabled **before** the camera so a voice call survives a
  busy or refused camera. On accept it syncs from the room's *existing*
  participants, not just the connect event, because the caller is already in
  the room and the event never fires for them. 45s ring timeout.
- `CallSurface.tsx` is one component with two states, maximized and minimized.
  Minimizing repaints the tracks; it never tears down media.
- **Remote audio must be attached to a real `<audio>` element.** LiveKit does
  not play it for you and the call is silent otherwise.
- `useCallTones` synthesizes ring/ringback with Web Audio rather than shipping
  audio files, so nothing has to load while a call is being negotiated.
- Finished calls are logged into the thread as `type: "call"` messages via
  `POST /api/calls/log`, by the **caller only** (both sides logging would
  double every row).

**Ably capabilities are the load-bearing detail.** The token used to grant
`user:*`, `post:*`, feed, live and spaces, but *not* `calls:*` — so a client
subscribing to its own call channel was rejected and calls could never have
rung even with working media. It now grants `calls:<profileId>` (subscribe
only; the gateway publishes after checking conversation membership) and,
since the 2026-09-24 security pass, each of the caller's OWN threads by
name (`conversation:<id>`, subscribe/publish/presence) instead of
`conversation:*`, which let anyone watch or forge typing and receipts in
any thread they could guess. Tokens live an hour. A thread newer than the
token is refused with Ably 40160; `useChatSignals` then calls
`requestConversationAccess(id)` and re-authorizes, and the auth callback
sends `?conversation=<id>` as a hint the gateway honours for a member.

Typing, presence and delivery receipts (`hooks/useChatSignals.ts`) are
**client-to-client** on `conversation:<id>` on purpose: a round trip through
the gateway would make a typing indicator slower than the typing it reports,
and there is nothing to persist. Real messages still fan out server-side on
`user:*`, so a forged publish there can at worst show a spurious typing
bubble, never a fake message. Read is the one receipt that is persisted
(`POST /api/messages/:id/read` — which the client had been calling all along
against an endpoint that didn't exist, so every mark-read 404'd).

Voice notes and media attachments were **not** broken — `POST
/api/messages/upload` → R2 works; verified end to end.

## Creator Studio (rebuilt 2026-08-26, second pass)

The first rewrite (glass panels, ambient radials, bordered cards) was
rejected in owner review — references were Dribbble-grade analytics
dashboards. The standing rules for this surface, and for any future
dashboard work here:

- **Flat professional dark, fixed in both themes.** Page `#0F0E0D`, cards
  `#171614`. **No card borders** — depth is fill contrast only; hairlines
  only *inside* content where they separate rows. **No gradients, no
  ambient decoration, no backdrop blur.** The data is the visual.
- **Every count carries an honest comparison where one exists.** The
  overview fetches the window *and* double-window; previous period =
  difference; `DeltaChip` renders the change. No baseline (90d clamps, or
  prev window empty) → no chip. Never fabricate a delta.
- Detail lives *inside* cards: icon chips on stat cards, `MiniBars` pulses,
  the countries **DonutChart** (ring + centre total + legend), the top-posts
  table with real columns, smoothed trend curves (Catmull-Rom in
  `charts.tsx`) with flat fills. All hand-rolled SVG — no chart lib.
- **A drilldown is a modal, not a page.** The posts list opens `PostStats`
  in an overlay; `/studio/posts/[id]` stays only as the deep-link host.
  Prefer this pattern over new routes for any "see more" surface.
- **Creator-gated**: LeftSidebar and MobileNavigation hide the Studio entry
  unless `user.role === "creator"` (`role` rides `x-user-data`). Deep links
  get the become-a-creator pitch; the gateway still 403s non-creators.
- /studio/apps is a redirect; the ecosystem links are three quiet rows on
  the overview and must mirror the ratified platform list (no "Wallet").
- **The rail carries its own fill** (`#141312` vs page `#0F0E0D`). Removing
  its border was right; leaving it the same ink as the page made it dissolve
  — contrast is what makes it read as a rail.
- **Live presets hold what the Go Live sheet asks and forgets**: category
  (the 100-item taxonomy, same vocabulary the sheet picks from), capture
  source (camera/OBS) and notifyFollowers. `title` is legacy and no longer
  surfaced — the sheet deliberately never prefills a title. Don't add preset
  fields the go-live payload can't consume.
- **Never show an empty state while a request is in flight.** Top posts had
  its own `postsLoading` flag added for exactly this: server actions
  serialise, so it resolves after the stats calls and briefly claimed the
  creator had never posted.
- Country rows carry flag emoji (`countryFlag`). The emoji-as-icon ban is
  about UI glyphs; a flag is the datum, there's no flag set in the icon
  library, and platforms without flag glyphs fall back to the ISO letters.
- Brand accent always via `var(--ws-brand-primary)` — the Worldspace
  rebrand moves it, and the Studio must follow. The shell's identity card
  renders after mount only (the user atom hydrates client-side; rendering
  it during SSR causes a hydration mismatch that throws the shell away).

## Overlays: one grammar (ratified 2026-08-27)

`src/components/ui/Overlay.tsx` is THE shape of every popover, sheet, select
and modal. It was extracted from the home search window after an audit found
forty-odd overlays each with its own scrim opacity, radius, easing and close
affordance. Do not hand-roll a `fixed inset-0` again.

- `OverlayScrim` — flat wash, never blurred. `dim={false}` for a desktop
  popover: a popover is not a modal, and dimming the thing you are acting on
  is backwards. It still dims on phones, where the panel owns the screen.
- `OverlayPanel` — `variant`: `center` (plate from the top: search, palette),
  `anchored` (bottom sheet on a phone, floating card on desktop: comments,
  chat, menus), `sheet` (forms and flows). Pass `role="alertdialog"` for a
  destructive confirm.
- `OverlayHeader` — title + the standard close chip, or your own control via
  `children`.
- `useOverlayDismiss(open, onClose)` — Esc and body scroll lock. Most overlays
  were missing one or both.

**One blur per stack.** The panel carries `backdrop-blur`; the scrim never
does. **`glass-frost` follows the theme**, so ink inside comes from theme
tokens (`text-primary`/`text-muted`/`text-subtle`) and fills from
`bg-brand`/`bg-primary`/`bg-chip`/`bg-sunken` — NEVER `glass-ink` or
`glass-cta`, which are fixed-white and vanish on the light panel. The
fixed-white glass family stays only where a control sits **on artwork or
video** (story canvases, the media editors, the live surface).

Deliberately NOT migrated, and they must stay that way: `MediaEditor`,
`VideoEditor`, `StoryStudio`, `StoryViewer`, `CallSurface`, `PremiumSheet`
and `app/live/page.tsx`. Those are the sanctioned fixed-dark creator glass
(see the 2026-08-25 owner ruling above) — they sit over media in both themes.
The two lightboxes (`ImageModal`, `MediaModal`) take the header and the
dismiss hook but keep their own opaque ground: no variant models full-bleed
media, and a viewer wants black behind it, not a 50% wash.

## The wallpaper follows the palette (owner 2026-09-20)

- **The house doodle is a MASK, not a picture.** It shipped as two flat
  WebPs with the line colour baked in, so it could never follow anything.
  The art is line work on a solid ground over about 5% of the pixels, so
  it derives into one alpha file,
  `public/images/backgrounds/worldspace-doodle-mask.webp`, which
  `globals.css` paints with `var(--ws-brand-primary)` through
  `mask-image`. It then follows the palette and light/dark with no second
  asset and nothing to re-bake. Opacity is per mode (0.2 dark, 0.14 light)
  and stays low: a wallpaper's whole job is to sit behind text.
- **A brand-tinted photo re-bakes when the palette moves.**
  `ThemeBackdrop` reads `--ws-brand-primary` off the element at bake time,
  and a CSS variable change fires no event, so `useBrandColor` watches
  `data-ws-theme` and `data-ws-palette` on `<html>` and feeds the result
  into the bake deps. Without it a `hue: "cyan"` wallpaper kept yesterday's
  colour until something else forced a re-bake.
- The ten drawn wallpapers stay their own colour on purpose: a theme
  chosen for its colour should not change colour underneath the person.

## Messages: Focus (owner pick 2026-10-07)

Designed on the pen.dev canvas (boards "Focus — final picks"), then wired.
Supersedes the floating header pill (2026-09-20), the segmented call pill
(2026-09-06), the 52rem reading column and the separate Archived row.

- **Desktop rail.** With a chat open the inbox folds into an 84px
  `<nav aria-label="Chats">` of faces (expand, compose, search back to the
  full inbox, up to 14 chats, Requests badge). Nothing open: the full inbox.
  The fold is animated (2026-10-08): a slot animates its WIDTH 372 to 84
  while the inbox keeps `md:min-w-[372px]` inside it and fades, so the list
  is clipped, never squeezed and reflowed; the rail rides absolutely in the
  slot and fades in after. The rail's top button pins the inbox open beside
  the chat, and a button beside the inbox gear folds it back. Saved on the
  account as `prefs.advanced.messagesInboxPinned`.
- **Rail hover cards** (`RailFace.tsx`): hover or focus a face for a card
  with name, time (members for groups), "N new" and the last line. Portalled
  and fixed to the face; 140ms delay, none when sweeping face to face; hides
  on scroll; mouse only (a tap just opens the chat).
- **Link previews** (`thread/LinkPreview.tsx`): the first link in a text
  message gets a card under it (picture, domain, title, summary) from the
  gateway's `/api/util/link-preview` via `getLinkPreviewAction`. Cached on
  the device (`localStorage` "ws-link-meta-v1": 7 days for a preview, 1 day
  for none, refreshed quietly after a day) and on the gateway (24h hit,
  10 min miss), so a link seen once renders on the first frame; a first
  fetch shows a placeholder with the domain read from the URL. The card takes the bubble's ink (`currentColor` mixes),
  so it reads on either fill. WorldSpace post links are skipped (the post is
  embedded), and so is a page with no title. While a link is in the draft,
  `ComposerLinkPreview` shows the same thing above the composer (250ms
  debounce, none when cached, dismissible per URL). ThreadList re-pins to the bottom on
  `totalListHeightChanged` when the reader was at the bottom, so a card
  landing late never lifts the newest message off the floor.
- **Reading column is `max-w-[60rem]`** with `px-4 sm:px-6 lg:px-8` gutters
  (ThreadList, MessageBubble, and the composer on md+). Widened from 44rem
  (owner 2026-12-04: "the chats are too close to each other, too centred"):
  theirs sit near the pane's left edge, mine near its right; a bubble stays
  at most 70% of the column (85% on a phone). Bubbles, wallpaper and chat
  themes are unchanged.
- **Title header** is a hairline bar (`chat-chrome … border-b`), not a
  floating pill. The DM name opens a name card (View profile, Pay). Actions:
  a labelled brand **Call** with a chevron that opens Voice / Video, search,
  and ⋯. On desktop ⋯ is a popover: profile or group details, search, theme,
  Mute (inline 8h / 1w / forever, `PATCH /api/messages/conversations/:id/mute`,
  `muted` on the conversation), Archive, Report (ReportSheet), Block (with
  ConfirmModal), Delete. On a phone ⋯ still opens ThreadMoreSheet.
- **Popovers** live in `ThreadHeaderMenus.tsx` and are portalled, fixed to
  the trigger rect: the header sits in a transformed, themed pane, and
  `.chat-chrome` re-points ink tokens, so an in-place menu would be
  mispositioned and painted in the theme's chrome ink. Rows that open later
  (the Mute options) pass `nested` so they skip the stagger variants.
- **Phone switcher** under the header: tap only (a sideways swipe fights
  iOS back and swipe-to-reply), shown only when two or more other chats are
  unread or active in the last day, ranked ONCE per opened chat so faces
  never reshuffle, and folded while you read back through history
  (`threadAtBottom` from `handleAtBottom`); the header shows an "N unread"
  chip meanwhile.
- **Phone inbox:** a Faces row under search (up to 6, brand ring = unread)
  replaces the stories rail on phones while it shows; Requests and Archived
  share one split row at the top of the list (both shelves, every width).
- **Empty state is "Command":** one "Message someone…" field (opens the new
  conversation modal) and the five most recent faces. No ⌘K binding: the
  global CommandPalette owns it.
- **Payments are receipt tickets** (`PaymentBubble`): the bubble's own fill,
  a dashed tear with notches cut in `--chat-ground`, tap for the receipt.
  `ReceiptSheet` ("Statement") is portalled (bubbles live in transformed rows)
  and takes the ticket's computed fill as its hero, because `--chat-*` does
  not reach a portal. Every step shows complete, but only Sent carries a time:
  that is the only time the message records. Reference = `WS-` + the last 8
  of the message id. Save PDF prints a plain receipt page.

## The inbox has no filter rows (owner pick 2026-09-20)

The Chats block carried People / Groups on its header row and Primary /
Requests / Archive under it: 96px of controls before the first chat, in two
visual languages, for two shelves that are usually empty. The owner picked
directions D + A from a mocked set
(https://claude.ai/artifact/G2aygXWjYA7PvT7h4QTwur). Both rows are gone.

- **Scope lives on the search** (D). Focusing the search field unfolds one
  row of chips: All / People / Groups / Unread, driving `kindFilter` in
  `MessageBox`. It folds away on blur, EXCEPT while a scope other than All
  is live, or a filter would keep working after its control disappeared.
  The chips use `onMouseDown` preventDefault, since a click would blur the
  field and fold the row away under the finger.
- **Requests and Archive are states, not filters** (A). Both sit at the
  TOP of the chats block, above the list, as a pair of shelf rows.
  Requests carries its count and the first names waiting and renders only
  when there are any; Archived is always there, with its count when it has
  one, because a door you can only find after you have used it is not
  findable. Both set `inboxTab`, and the shelf is left through the back chip
  in `ConversationList`'s header, which is why that header renders during
  a search when `onBack` is set. The shelf tabs are gone: do not
  reintroduce a permanent control for a state that is usually empty.
- **Holding a chat opens its menu** (owner 2026-09-20). A 450ms touch hold
  or a right-click on a row opens `ChatRowMenu` (in `ConversationList`):
  a `bg-scrim` dims everything, the pressed row is lifted as an HTML
  snapshot at its exact rect on the raised step, and Open chat / View
  profile / Archive / Delete chat unfold from its corner with
  `menuStagger`. Portalled to body, since the chats block is a blurred
  stacking context. A hold is cancelled by 8px of movement so it never
  fights the scroll or the iOS swipe, and the click the lifting finger
  produces is swallowed (`heldRef`, plus a 350ms grace on the scrim).
- **Message settings live in Messages too** (owner 2026-09-22): the gear in
  the masthead opens `MessageSettingsSheet`. It is NOT a second settings
  store: the same `prefs`, through the same `SelectRow` / `ToggleRow`,
  regrouped by what someone in a chat is thinking about (Chats, Voice
  notes, Who reaches you and what they see), where Settings files them
  under three different sections. Plain groups on the sheet's own surface,
  never the frosted `SettingGroup`: the sheet is already the one blur. A
  new messaging preference gets a row in BOTH places.
- **The swipe row is the iOS Mail grammar, on a spring** (owner 2026-09-22,
  after the first version). `SwipeRow` in `ConversationList`: framer drag on
  x, direction-locked so a diagonal scroll scrolls; one coloured well under
  the row in the trailing action's colour, actions as icon-over-label
  76px buttons, Archive (brand) on the left, Delete (red) on the right.
  A short pull parks open (both tappable); past `OPEN + 72` the trailing
  action grows to fill the well with a haptic tick and release commits it;
  a fling commits too. Delete is the trailing action (owner's order), and
  a committed swipe still lands on its confirm, never a bare delete. One row open at a time (module-level `closeOpenRow`), tapping
  outside or on the row shuts it. Touch only (`pointer: coarse`); a mouse
  has the right-click menu. The row takes `bg-surface` only while it is
  off its rest position, so the well never reads through it at rest.
- `ConversationList` takes `banner`, `footer` and `onBack` for this. The
  old `filter` prop is gone.

**Groups run on consent, not the follow graph** (gateway audit, 2026-09-24,
register at https://claude.ai/artifact/STFhpGJ4mkZsSFZgbhRKdn, findings
G1 to G215). Creating a group or adding to one no longer needs a mutual
follow. Each person's `privacy.groupAdd` (everyone / following, the
default / allies / nobody) says whether they are added or sent an invite
that lasts three days; invites ride the Requests shelf and accept and
decline through the same doors as a DM request, so the existing UI handles
them. Group permissions are per action (`settings.send/media/addMembers/
editInfo/pin/calls/mentionAll/money`, each everyone or admins); the old
`adminsOnly` mirrors `send`. New groups hide history from before you
joined (`historyVisible`); groups from before that date keep showing it.
Messages and rings push to phones now (no bell row), threads can be muted
(`PATCH /conversations/:id/mute`), and the group info and roster come from
`GET /groups/:id` and `/groups/:id/members`. The SDK carries all of it.
Owner-set Ably "revocable tokens" is what makes removal cut live access
at once; until it is on, a removed member's token lasts up to an hour.
Second round (same day): mentions travel as ids (`mentions[]`,
`mentionAll`; `/unread` counts them), an admin removal leaves a tombstone
(`removedBy`, event `message:removed`), "seen by" is `GET
/message/:id/receipts` for the sender only. Invite links live at
`/groups/:id/links` (title, 1d/7d/30d expiry, use limit, per-link
approval, 20 live at most) and open at `/join/<code>` on every platform
(`groupLinkPath()` in the contracts; the web route is NOT built yet);
`GET /groups/links/:code` previews safely, `POST .../join` joins or,
under `joinApproval`, files a request that admins answer at
`/groups/:id/requests/:profileId`. Bans (`/groups/:id/bans`, `?ban=1` on
a removal) keep people out of links and adds; `?quiet=1` on a leave posts
no row; `/groups/:id/past` lists who left in 60 days. The group records a
live call from the first ring (`call` on the row and on GroupInfo, events
`call:started` / `call:ended`), reconciled against the LiveKit room when
the group is read. Third round (same day, gateway `557a1b8`): admin
rights per admin (`members[].rights`, `adminCan()`, owner-set; an admin
with `addAdmins` may promote), restrict a member (`restrict` on the
member PATCH), slow mode and disappearing messages and history share on
the group PATCH (`slowModeSec`, `disappearSec`, `historyShare`), pins
(`/conversations/:id/pins`, three, groups by the `pin` permission and DMs
by either side), edit within 15 minutes (`PATCH /message/:id`), delete for
me (`?scope=me`) and delete for everyone within 48h, polls (`type: "poll"`
+ `POST /message/:id/vote`), group invite cards (`type: "group_invite"`),
the gallery and search (`/:conversationId/media`, `/search`), notification
level per thread (`/conversations/:id/notifications`), an admin log
(`/groups/:id/log`), soft delete with `POST /groups/:id/restore` inside 30
days and an hourly sweeper (`messaging-sweep.service.ts`) that purges
messages and media after, `seq` on every message, names cleaned by
`cleanGroupName()` (no posing as the platform), 32 call seats and no ring
past 32 members (`call:started` + a quiet push instead). System rows the
client must render: `group.pinned/unpinned/slowmode/disappearing/
restricted/unrestricted/restored`, `group.renamed` with `from`,
`group.left` with `accountDeleted`, `group.history` with `share`. **Web UI (2026-09-24, Phase 4):** `PeoplePicker` (follows
as suggestions, server search from two characters) is shared by
`GroupCreateModal` and the group sheet; the gateway's per-person answer
(`groupOutcomes` / `OUTCOME_WORDS`) is shown after every create or add,
even a refused one (`postJsonDirect` now returns the failure body as
`data`). `GroupSheet` reads `GET /groups/:id` and acts by
`me.permissions`: views for members (row actions), settings, links, bans,
past, log, leave (quiet, hand over), delete (typed name, restorable).
`InviteCard` is the invite thread; `JoinRequestsSheet` answers requests
and withdraws invites; the Requests banner counts both. Thread: `PinsBar`,
`CallJoinBar` (`callManager.joinCall`, no ring), `PollBubble`,
`GroupInviteBubble`, tombstones, "edited", the message menu (Pin, Seen by,
Edit, Delete for me, Delete for everyone within 48h), `ThreadSearchSheet`
(messages, photos, voice, links) behind the header's search button,
`PollComposer` from the attach menu, mentions sent as ids, and
`app/join/[code]` as the link landing. The phone app and Xstream have
none of this yet; `poll` and `group_invite` bubbles exist on the web only.

**No margins at the edge of a virtuoso item** (2026-09-21, the long-chat
bounce). A message row is the first child of virtuoso's item wrapper, so a
top or bottom MARGIN on it collapses out of the wrapper and the list
measures the row short. `mt-2` / `mt-[2px]` on `MessageBubble` and `my-2`
on `CallLogRow` cost 2 to 8px per row; the error grows with the thread,
and scrolling a long one made virtuoso re-correct its offsets again and
again, which the owner saw as the scroll bouncing. Spacing between rows is
PADDING on the row. Margins inside a row are fine.

## Presence: who is online (added 2026-08-27)

One global Ably channel, `presence`, entered once on connect by
`components/providers/PresenceSync.tsx`. The token mints `clientId` as the
profile id, so the presence set IS the set of online profiles — no payload.
Read it anywhere through `onlineIdsAtom` (a `Set<string>`).

Presence on `conversation:<id>` still exists and still answers a different,
narrower question: is this person in THIS thread right now. It is not a
substitute — using it alone is why the chat header said "offline" about
someone plainly using the app in another tab.

One global set is right at this size and will not stay right: every client
holds every online member. Shard on a hash of the profile id when it hurts.

## Onboarding (rebuilt 2026-08-26)

Five steps: identity → **region** → interests → **"The Space has a new look"**
→ follow. Built on adaptive glass over `.ambient-field` (see the glass rules
above), so it follows light/dark.

- **Region is its own step and its own axis.** Ten ids from `REGIONS`
  (`src/data/categories.ts`), posted as `region`. Geography is deliberately
  orthogonal to interests — a post is `football-soccer` + `africa`, never
  "African football". That separation is what keeps 100 categories
  worldwide-viable instead of exploding into region-specific buckets.
- **Interests use the real taxonomy**, via
  `components/onboarding/InterestPicker.tsx`: 100 categories grouped under the
  14 `VERTICALS`, with search matching BOTH label and classifier `keywords`
  (so "afro" finds Afrobeats). `MIN_INTERESTS` 3 / `MAX_INTERESTS` 20, and
  **ids cross the wire, never labels** — they are permanent algorithm keys.
  The old flat `src/data/onboarding.ts` INTERESTS list is deleted; don't
  resurrect it.
- The picker's list cap is a **height budget, not taste**: the card also
  carries lockup, progress, heading, caption, search, count and two buttons.
  Above ~32dvh the CTA the step exists to reach falls below the fold.
- **You cannot preview this while signed in.** `proxy.ts` redirects anyone
  with a profile away from `/onboarding`, decided from the DB sync result and
  not the cookie. To eyeball it, add a throwaway route under a name that does
  NOT start with `/onboarding`, and never click "Create profile" there — it
  POSTs to the real `/api/users/onboard` and overwrites the live profile.
- `isOnboardingPath` in `proxy.ts` is an **exact match** plus `/onboarding/`.
  It used to be `startsWith("/onboarding")`, which silently swallowed any
  sibling route. Same bug class as the `/live` vs `/live-now` nav guard.
- Copy is only **partly translated** — `useT` is wired but most strings
  (headings, the WHATS_NEW blurbs) are still English literals.

## Local dev = real Clerk, real gateway

There is no mock/fixture mode. The former `MOCK_AUTH` machinery (Turbopack
`resolveAlias` Clerk shims in `src/mocks/`, `NEXT_PUBLIC_MOCK_AUTH`, and the
per-action fixture guards) was **removed 2026-08-03** — don't resurrect it
from git history. Local dev requires real Clerk keys for the instance the
gateway trusts (see `.env.example`); without them every route 404s, by design.

One survivor worth knowing: `x-user-data` is an HTTP header, so it must be
**ASCII** — non-ASCII in a profile would throw `Cannot convert argument to a
ByteString` when `proxy.ts` sets it.

## Content taxonomy (added 2026-08-25)

`src/data/categories.ts` is the shared vocabulary between the client and the
ranking algorithm: **100 categories across 14 verticals**, plus a separate
`REGIONS` axis (10 regions). `src/lib/categories.ts` holds the pure helpers.

- **`ContentCategory.id` is a permanent algorithm key.** User interest vectors,
  post tags and engagement counters on the gateway are stored against it. Never
  rename or reuse an id — retire a category by deleting the entry and adding a
  row to `LEGACY_CATEGORY_ALIASES`. `label` is display-only and free to reword.
- **Geography is orthogonal.** A post is `football-soccer` + `africa`, never
  "African football" — that is what keeps 100 categories worldwide-viable
  instead of exploding into region-specific buckets.
- **`sensitive: true`** (politics, law-justice, religion-faith, sports-betting,
  mental-health, medical-health) means opt-in: `defaultCategoryIds(interests)`
  excludes them unless the user explicitly selected them.
- **`videoFirst`** (47 of the 100) is a video-feed ordering hint only — every
  category is valid for both posts and videos.
- `classifyText()` is best-effort client-side pre-tagging (hashtags, cashtags,
  phrases, keywords) with a confidence floor of 3, so one generic word does not
  produce a tag. It seeds suggestions; the ranking service stays authoritative.
- **Ids, never labels, cross the wire.** The old flat 10-string
  `src/data/onboarding.ts` `INTERESTS` list is deleted. Old profiles are
  migrated on read by `normalizeCategoryIds()`.

Where it is wired (every category surface in the app):

| Surface | What it does |
| --- | --- |
| `components/ui/CategoryPicker.tsx` | THE topic picker — grouped chips + search, shared by the two places interests are edited. Don't fork it. |
| Onboarding step 2 | `CategoryPicker`; requires `MIN_INTERESTS` (3), caps at `MAX_INTERESTS` (20); posts ids to `/api/users/onboard`. |
| EditProfileModal → Topics | Same picker, so interests are editable after signup instead of a one-shot; appends `interests` (JSON ids) to the profile FormData. |
| PostComposer | `suggestCategories()` on a 250ms-debounced draft; matches render as removable chips and ride along as `categories` (JSON ids). Suggestions are DERIVED — `removedTopics` is the only state, so a dismissed topic never re-appears while typing. |
| StoryStudio publish | `classifyText(caption)` → `categories`, no chip UI (one-line caption). |
| Explore → Browse topics | Vertical selector + category chips; a chip sets the search query, so browse and search share one path. |
| Explore + RightSidebar trends | `resolveCategoryLabel(trend.category)` renders gateway strings as taxonomy labels, unknown values passing through unchanged. |

`categories`/`interests` are sent as JSON strings on existing FormData payloads
— the same forward-compatible seam as `imageAlts`: the gateway ignores unknown
body fields today, so the transport is ready before the post model grows the
column.

## Delivery, phase 0 (2026-09-25)

The CDN plan's code-only phase (research: no edge in front of either
host, web on OVH London, gateway on Contabo France, a cold request from
Lagos pays three round trips before the first byte). What is in place:

- `next.config.ts` `headers()`: HSTS on everything; `/wallpapers` a year
  immutable (names never change, files are only added); `/images` and
  `/icons` a week with stale-while-revalidate; the manifest an hour.
  `/sw.js` and `/offline.html` stay at `max-age=0` on purpose so a worker
  kill lands. Next cannot stop the origin gzipping images; that is the
  proxy on the box and goes away with an edge.
- Heavy code is lazy: emoji-picker-react is `dynamic()` in all five
  composers (`Theme` is a type import; the enum's string values are used
  so the runtime enum never enters the chunk); PostHog loads on idle
  through `src/lib/analytics.ts`, which queues capture and identify until
  then (the first pageview used to be dropped); LiveKit was already lazy
  (`loadLiveKit()` in call-manager). The three Story Studio faces (Archivo
  Black, Bebas Neue, Caveat) live in `story/story-fonts.ts` and ride the
  studio's root, not `<html>`; the studio redeclares the three font
  tokens on its root because a custom property resolves where declared.
- **The shared read cache persists per account** (`src/lib/cache.ts`):
  `setCacheScope(profileId)` is called DURING JotaiHydrator's render (an
  effect there runs after the pages' own effects, one beat too late) and
  hydrates `localStorage["ws-cache-v1:<id>"]`; writes persist debounced,
  a day old is dropped, one entry over 200 KB is never written, the file
  stays under 1 MB. `useCachedResource` consumers get the warm start for
  free; Explore seeds its atoms from `cacheKeys.exploreData()` when cold.
  Never store anything personal to another account under a key: the
  scope is the account.
- Gateway (same day, `d5f9e3e`): every API answer is `private, no-store`;
  openapi and the root are public an hour; keep-alive 65s (past the
  proxy's 60s idle); R2 objects written `immutable`; `presignRead` signs
  from the start of the UTC day with a two-day window, so a private URL
  is the same all day and the browser, the worker and a CDN can hold it
  (the shortest a private URL now lives is a day); the profile sync no
  longer ships the follower, following, blocked or push-token arrays.

## Posts open in a layer, not a route (owner 2026-09-29)

"The flow from feed to comment is terrible ... when a user taps back it
glitches." Opening a post was a route change: the feed and /post/[id] are
siblings, so the feed UNMOUNTED and back rebuilt it, every card
re-measuring from its 420px `content-visibility` guess while the scroll
restore aimed at the old offset, so back landed short and the column
jumped. The open also waited on the route's server payload (through
proxy.ts) before the replies even started.

- `components/feed/PostLayer.tsx`: `useOpenPost()` pushes a history entry
  WITHOUT changing the URL and puts the id on `postLayerStackAtom`;
  MainShell draws `PostLayer` over the column (`absolute inset-0` next to
  `#ws-main-scroll`, which is `inert` while covered). Back pops the entry
  and the layer; the feed never moved. Every PostCard open path (tap, the
  action row gaps, the reply icon, See more, the quoted original) goes
  through it.
- The URL stays put on purpose: a manual pushState to /post/<id> is synced
  into Next's router through a queued update that in-flight router work (a
  server action) overwrites, writing the old URL back. Entries carry
  Next's `__NA` and tree, set explicitly, or back onto them RELOADS.
- A /post/<id> URL (shared link, notification, refresh) renders the real
  route in the same frame. Both are header / own scroller / reply box as
  the foot of a flex column: never a sticky reply box (it floated above
  the tab bar's height on a page where the tab bar is hidden).
- The post and its replies are separate reads, each shown as it lands.
  The fetch waits for Clerk's `isLoaded`: on a full load the first effect
  had no token and the page said the post did not exist.
- The document can hold a second, hidden copy of MainShell; the layer
  renders only in the visible one and finds its column as a sibling.

## Space Voice redesign (owner 2026-10-14)

Concepts and the signed-off prototype: https://claude.ai/artifact/HEqtcB596FHduy3JhjxVKA
(three directions) and https://claude.ai/artifact/5PeztJyq1ST5tdPnqL1UGA (The Signal,
the pick, with the motion spec).

- **No colour themes for rooms.** Every room wears the house look,
  `public/images/spaces/house-{dark,light}.webp` (generated on Higgsfield FLUX 3; the
  light one was re-lit from the dark one so the composition matches), through
  `--ws-space-house` in `src/styles/spaces.css`. An uploaded `coverImage` wins; a
  room made with a swatch `cover` before the ruling keeps its colour (owner: "keep
  their color"). `spaceBackground()` and `SpaceArt` in SpaceCard.tsx are the one door.
- **/voice takes the right rail too** (MainShell `fullCanvas`, like /settings):
  Layout B, Now (the Your room bar, live cards with stage faces) beside Later (a
  timeline with a countdown). One shared clock drives every timer: `useNow`.
- **Setup is "The Signal".** One wire morphs per step through `SignalArt`, ONE mounted
  driver for the whole sheet; never key or remount it per step. The engine is
  `src/lib/morph/` (each change propagates along the wire, clock hands turn in polar,
  live carriers at rest, paints read from probe paths so both themes blend); its eases
  and timings are `EASE_MORPH*` and `MORPH` in motion-presets.
- **Audience at scale**: a room goes to up to three communities (`communityIds`;
  `community` stays as the first for older readers). The picker pages
  `GET /api/communities/mine` 40 at a time; never load "all communities" into a list
  (the v2 sheet read the platform's top 60 and hid most of a big joiner's).
- **Empty states are composed drawings, not morphs** (owner 2026-10-14: the morphs
  "aren't looking nice ... check how the xtream did theirs"). The house art kit,
  `src/components/ui/art/` (ported from Xtream's components/app/art), draws an object
  on a faint disc with specks, 2px lines over solid cards, one accent, one entrance and
  one slow idle. `SpaceEmptyState` kinds live (a mic waiting to go on air), upcoming,
  search, offline. Reach for the kit for any new empty state; never bend a wire into
  a symbol.
- **The room** follows the owner's mock, and FOLLOWS THE THEME (owner 2026-12-05:
  "I'm currently on light mode, but this page is still dark mode"; supersedes "fixed
  dark in both themes"). The root wears `.ws-room` (styles/spaces.css): in the dark it
  pins the night stage's values (the former `.ws-on-dark` ladder, so dark is
  unchanged), on paper the light tokens stand and `--ws-space-house` gives the day
  picture under a paper veil (`--ws-room-veil-*`). Parts use tokens (`bg-primary
  text-page` for the solid key, `bg-raised` behind faces, `bg-surface` for sheets);
  what has no token is a `--ws-room-*` variable. Never put a literal colour back. Stage
  faces with
  role lines in sentence case, "In the room" paged 40 at a time with hands first, a
  Chat | Vivid panel, a bottom bar with Space to mute. Parts live in
  `src/components/voice/room/`. Vivid shows an honest "not taking notes" state until
  a notes service exists; `VividPanel` takes `notes` when it does.
- **Recaps after a space ends**, WorldMeet's model (its source is GitHub
  Worldstreet-team/worldcall: `lib/server/recap.ts`, `lib/server/notes.ts`, `worker/`).
  In-app plus push to everyone who attended; prefs `spaces.recaps` and
  `spaces.sendRecap`, both on by default, in Settings → Notifications → Spaces and in
  `SpaceVoiceSettingsSheet` (the gear on /voice). `SpaceRecapSheet` opens from the
  notification and from `?recap=<id>` on /notifications and /voice.

## Gotchas

**`--ws-fs` is derived; never write it directly** (found 2026-09-16, shipped
broken since 09-10). JS sets `--ws-fs-app` (pre-paint script + preferences)
and `--ws-fs-chat`; `globals.css` derives `--ws-fs: var(--ws-fs-app)` on
`:root` and `calc(var(--ws-fs-app) * var(--ws-fs-chat))` under
`.ws-chat-scale`. The old `--ws-fs: calc(var(--ws-fs) * ...)` was a custom
property cycle: CSS discards the property, every `calc(Npx*var(--ws-fs))`
inside Messages went invalid, and the whole inbox rendered at the browser's
16px regardless of the spec or the user's text-size setting. A custom
property may never reference itself, even from a more specific selector.

**Turbopack's persistent dev cache can replay stale CSS.** A `globals.css`
edit that never reaches the served chunk (same content after touch AND a
server restart, `curl` of the chunk shows the old rule) is
`.next/dev/cache/turbopack` replaying an old compile. Stop the server,
`rm -rf .next/dev/cache/turbopack`, start again. TSX edits still hot-reload
fine while this is happening, which is what makes it confusing.

**Backend URL is unified through `src/const.ts`.** `BACKEND_URL` is
`process.env.NEXT_PUBLIC_API_URL ?? <Render gateway>`, and every API module
resolves through it (the actions import `BACKEND_URL`; conversation actions,
RealtimeProvider, CallProvider and MessageBox read
`NEXT_PUBLIC_API_URL` with `BACKEND_URL` as fallback — same value either way).
Repoint the whole app by setting `NEXT_PUBLIC_API_URL` in `.env.local`; never
hardcode a URL in `const.ts` again.

**Deploys are Coolify on a VPS, not Vercel/Render (moved 2026-08-30).**
The client serves at `social.worldstreetgold.com`, the gateway at
`social-api.worldstreetgold.com` — both auto-deploy from `main` via Coolify.
The old Render instance (`worldstreetsocialmedia-gateway-f55k.onrender.com`)
still answers against the SAME Atlas DB, so a probe there mutates prod data —
always target `social-api`. `src/const.ts` falls back to the VPS host.

**Media NEVER rides a server action** (root-caused 2026-08-30). A file
through an action travels twice (browser → Next container → gateway) and the
whole trip must fit one invocation — big mobile uploads died app-wide as
bare "Server error". Every file upload goes browser → gateway via
`src/lib/upload-direct.ts` (`sendFormDirect`, fresh Clerk token, action-shaped
return): posts with media, stories, avatar/banner, community avatars, space
covers, DM attachments, BM creatives. Text-only writes stay on actions. If a
new surface uploads a file, wire it through `sendFormDirect` — never a new
`"use server"` multipart hop. The direct profile update must also set the
`profile_stale=1` cookie itself (non-httpOnly by design).

**Deployment skew kills open tabs** (2,499 errors in one Coolify log,
2026-08-31): each push replaces the Next container and every open tab's
server-action ids die ("Failed to find Server Action"). Two defenses, keep
both: `DeploymentSkewRecovery` in the root layout reloads a stale tab once
when it trips, and MONEY paths (post unlock via `postJsonDirect`) call the
gateway directly so they work even from a stale tab. Put any new
must-not-fail write on `postJsonDirect`, not a server action.

**Ably auth is token-based, not key-based.** `RealtimeProvider` uses an
`authCallback` that pulls `window.Clerk.session.getToken()` and hits
`/api/messages/auth/token`. There is no `ABLY_API_KEY` in this app.

**`/explore` `searchParams` violation — fixed 2026-08-02.**
`app/explore/page.tsx` now awaits `searchParams` (Next 15+ makes it a
Promise). Keep the `await` if the page is touched again.

**Stale `.bak` files — deleted 2026-08-03** (`MessageBox.tsx.bak`/`.bak2`,
`Explore.dac`, unused `theme-toggle.tsx`). Don't resurrect them from git history.

**`console.log` in `proxy.ts` — stripped 2026-08-03.** It used to print the user
id and full JWT on every request; don't add request-level logging back.

## Conventions

- Server actions in `src/lib/*.actions.ts`, one file per domain, `"use server"` at top.
- Actions return `{ success: boolean, data?, message? }` rather than throwing.
- `axios` for actions, `fetch` for middleware/provider calls — both are in use.
- **`npm run lint` is currently red on pre-existing files.** `biome.json` declares
  `indentStyle: "space"`, `indentWidth: 2`, but almost all of `src/` is written
  with tabs, so every file fails the format check. Running `npm run format` would
  reformat the entire codebase in one commit — decide deliberately, don't do it
  as a drive-by. Newer files (e.g. `CommandPalette.tsx`) follow the config: 2-space.
- `src/const.ts` uses 4-space indent (inconsistent with both); leave it.
