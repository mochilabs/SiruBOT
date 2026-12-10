---
name: dashboard-ui
description: >
  Implementation reference for SiruBOT dashboard visual work (tokens, primitives,
  Discord-style UI, scroll/motion).
---

# Dashboard UI

Related: `dashboard-conventions` skill; `apps/dashboard/DESIGN.md` (token tables).

## Design tokens

Single source: `apps/dashboard/src/app/globals.css` (Tailwind v4, `@theme inline`, sections marked by `/* ... */` headers — `.dark` overrides propagate via runtime vars). Token utilities only; no hardcoded hex/rgb. shadcn: `components.json` (`style: "base-nova"`), `cn()` in `src/lib/utils.ts`. NEVER install the `cn` npm pkg; NEVER run `shadcn init`; after `shadcn add` fix the cn import and install `@base-ui/react` manually. Full token tables (semantic, `--surface-1/2/3`, Discord `--discord-*`, radius, shadows, status, typography, motion): `apps/dashboard/DESIGN.md` (frontmatter + Colors/Typography/Elevation/Shapes) — consume tokens, do not copy values.

- Key consumption rules: accent text = `text-primary-text` (NEVER `text-primary`, too light); solid CTA = `bg-primary-control` + `text-primary-control-text` (`--brand` is source-only); `--card`/`--popover`/`--secondary`/`--muted`/`--input` alias `--surface-*`/`--border` — edit originals only; `bg-discord-embed` only for mock frames; `bg-secondary → hover:bg-surface-3` is the official neutral hover step. Selected state (active nav indicator, selected option/chip) is always `bg-accent` + `text-accent-foreground`; translucent `bg-primary-control/10–15` is hover-only, never selection (it mixes with the surface and every screen gets a different pink).
- Controls are borderless: `shadow-control-boundary` (inset 1px `var(--border-strong)`), inputs `border-0 bg-input shadow-control-boundary` + `focus-visible:ring-2 ring-ring`; invalid → `shadow-control-boundary-invalid`. Shadows = elevation only (sm hairline / md card / lg floating / 2xl menu-modal).
- Dark mode: next-themes `attribute="class"`, `defaultTheme="dark"`, `enableSystem={false}` (`src/components/Providers.tsx`); CSS var overrides only, no new `dark:` variants (exception: raw status colors like `text-emerald-600 dark:text-emerald-400`). Toggle via View Transitions API (`navbar.tsx`).
- Radius tokens only: `rounded-control` (0.625rem, buttons/inputs), `rounded-menu` (0.75rem), `rounded-card` (1rem), `rounded-dialog`, `rounded-guild` (30%, Discord server icons only). No `rounded-lg` in new code; `rounded-full` only badges/chips/status dots/pills.
- Type: `font-sans` = Pretendard → Pretendard JP → Twemoji → system. `text-2xs`=11px, `text-3xs`=8px only. Page title via `PageHeader` (`text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.02em]`, kept well above card titles on mobile; no gradient); numbers `font-bold tabular-nums text-foreground` (accent only on the one number that matters); headings never above 700, no negative tracking on small text; descriptions `text-sm font-medium text-muted-foreground/80`; section labels via `SectionLabel` only.
- Utilities: `transition-control` (splits Effects Fast for color/shadow and Spatial Fast for transform/scale), `duration-{fast,base,slow}` / `duration-{spatial,effects}-{fast,default,slow}` (numeric durations forbidden), `ease-standard` / `ease-{spatial,effects}-{fast,default,slow}`, `animate-page-in`, `animate-savebar-in`, `scrollbar-none`. Removed — do not recreate: `glass-panel`, `glass-overlay`, `InteractiveGlow`, `panel`, `text-title-gradient`, `animate-shimmer-sweep`. Glass is restrained: only the `glass-chrome` utility, only on edge chrome (scrolled navbar, mobile dock, now-playing compact bar, mini player); never on cards, menus, popovers, forms or dialog content. Other blur/transparent/gradient surfaces: only the dialog/sheet backdrop `bg-black/60 backdrop-blur-sm` and the dock scrim; `custom-scrollbar` is an undefined no-op.
- After token changes run `python3 apps/dashboard/scripts/wcag-contrast-audit.py` → `Unexpected failures: 0`. Hardcode exceptions: Discord `#5865F2`, user-input embed/accent colors, Discord role colors (int → `#rrggbb`).

## Primitives / overlays / layout

`apps/dashboard/src/components/`: `ui/` — shadcn base-nova on **`@base-ui/react`** + `cva` (button, card, input, input-group, textarea, label, badge, tabs, avatar, skeleton, slider, switch, select, dialog, sheet, dropdown-menu, command, table, toast); `primitives/` — only empty-state, field, section-label, segmented-control, status-dot; `overlay/` — `Portal` + `usePopoverCoords` (`overlay/portal`), global-command-palette (⌘K, in `app/layout.tsx`); `discord/` — embed-preview, channel-message, permission-list, role-select; `layout`/`data`/`feedback/` — page-header, data-table, stat-card, tag-input, notification; root — container, navbar, footer, error-panel (page chrome). Showcase: `src/app/design/page.tsx` (`/design`).

Compose these; never reinvent same-role components, never write one-off style strings (add variants instead), never overwrite `ui/*` classNames (kills cva) or replace whole shadcn files. Most are `"use client"` + `lucide-react` + framer-motion `m`/`AnimatePresence` (**`m` only, never `motion`**).

- `Button` (`ui/button`): variants `default|primary|secondary|ghost|danger|destructive|outline|link|icon|state-toggle|cta`; sizes `default|sm|md|lg|xs|icon|icon-xs|icon-sm|icon-lg` (md h-9, sm h-8, lg h-10, xs h-6); `loading`, `active` (state-toggle), `icon`, `type` (default "button"). `danger`≡`destructive`; new code uses `danger`. No new variants/primitives.
- Raw `<button>`: classify-then-convert only — action→`Button`, icon→`variant="icon"` (aria-label required), toggle→`state-toggle`; keep raw for selectors/menus (`role="option|combobox|menuitem|radio"`), route links, Discord mocks. No bulk sed. Raw `<input>`: plain text inputs → `Input`/`Field`; popover/palette/chip search fields stay raw.
- `Card` (`ui/card`): variant `default|muted|raised|interactive`, padding `none|sm|md|lg` (md=p-5); CardHeader/CardTitle/CardDescription/CardAction/CardContent/CardFooter; borderless `rounded-card`.
- `Input`/`Textarea` (`ui/input`, `ui/textarea`): icons via `InputGroup`/`InputGroupAddon` (`ui/input-group`), not `pl-9` hacks.
- `Field` (`primitives/field`): `label`, `description`, `error` (role="alert"), `required`, `htmlFor`, children or render-prop `({ id, describedBy, invalid })` for label↔control wiring. `hint`→`description`; plain `<label>`→`ui/label`'s `Label`.
- `Badge` (`ui/badge`): variants `default|primary|secondary|success|warning|danger|destructive|info|discord|outline|ghost|link`; sizes `sm|md`; `dot`. Colors `text-*` on `bg-*/10`. No StatusBadge — use `StatusDot`.
- `StatusDot` (`primitives/status-dot`): `status ready|idle|connecting|disconnected|errored`, `size sm|md|lg`, `pulse` (default only connecting/errored), `label`. Owns `toneStyles` map (`neutral|primary|success|warning|destructive|info|discord` → `{badge,dot,text}`) — don't define these colors elsewhere.
- `EmptyState` (`primitives/empty-state`): `icon`, `title`, `description`, `action`, `secondaryAction`, `size sm|md`.
- `SegmentedControl<T>` (`primitives/segmented-control`): form value switcher (`role="radiogroup"`, roving tabindex, `rounded-control bg-surface-2 p-0.5`, active `bg-surface-3 font-semibold text-foreground`, `pointer-coarse:min-h-11`); put selected-value description in `Field.description`.
- `Tabs` (`ui/tabs`): `Tabs > TabsList(variant "line"|default) > TabsTrigger` + `TabsContent`; `value`/`onValueChange`. In-page panels only — not routes/filters/radios.
- `Avatar` (`ui/avatar`): `src`, `alt`, `fallback`, `size xs|sm|md|lg` (32/40/56/80px), `ring`, `status online|idle|dnd|offline`. CDN: `discordGuildIconUrl` in `@/lib/discord-cdn` (server-safe).
- `Skeleton` (`ui/skeleton`): `Skeleton`/`SkeletonLine`/`SkeletonCircle`/`SkeletonCard`; `bg-muted animate-pulse`.
- `Slider` (`ui/slider`): `value`/`defaultValue`/`min`/`max`/`step`/`onChange`/`disabled`/`label`/`showValue`/`formatValue` — all range inputs.
- `Switch` (`ui/switch`): `checked`/`defaultChecked`/`onChange`/`disabled`/`label`/`labelPosition left|right`/`size sm|md`; off `bg-secondary`+`shadow-control-boundary`, on `bg-primary-control`.
- `Select` (`ui/select`): Trigger(h-9, sm h-7)+`SelectValue` > Content > Group/Label/Item. Base UI `SelectValue` shows raw value unless `items` on Root or render-function children.
- `Dialog`/`Sheet`/`DropdownMenu`/`Command` (`ui/*`): standard compound; `Command` uses cmdk.
- `Toast` (`ui/toast`): `toast.success/error/warning/info(message, description?)`; `<Toaster/>` mounted once in `Providers.tsx`.
- `SearchableSelect` (`components/servers/searchable-select`): `SearchableOption { value, label, icon?, group?, disabled? }`; `options, value, onChange, multiple?, searchable?, placeholder, searchPlaceholder, disabled`.
- `Container` (default export, `@/components/container`, max-w-7xl) + `PageHeader` (`title`, `description`, children action slot, borderless).
- `StatCard` (`data/stat-card.tsx`): `icon?, label, value, sub?, trend? up|down|neutral, trendValue?, countUp?` (`countUp` defaults `false`; opt-in only for profile attendance).
- Pane layouts: `layout/list-detail-layout` (`list`, `detail`, `compactView`) and `layout/supporting-pane-layout` (`main`, `support`, `stickySupport`) split at `expanded:` (840px) using `--pane-*` tokens; new pages use them, not hand-rolled sidebar grids. Window class in JS: `useWindowClass`/`useMinWidth`/`useMaxWidth` (`hooks/use-window-class`), values from `lib/breakpoints`; no raw px in `useMediaQuery` (`breakpoints.guard.test.ts`). Page side padding is `px-(--page-margin)`.
- No shared Sidebar — build per-domain (`playlists/playlist-sidebar.tsx`, `servers/server-feature-sidebar.tsx`). Removed: `overlay/modal·drawer·dropdown·select·command-palette·date-picker`, `feedback/toast`, `SelectOption`. `rounded-full` only for badges/chips/status dots/pills. Icon buttons need aria-label; toggles need labels.

## Discord-style UI (`src/components/discord/`)

Discord colors only via `--discord-*` tokens; accept raw Discord API shapes (bitmasks, role color ints); `next/image` only with hosts in `next.config.ts` `remotePatterns`: `cdn.discordapp.com`, `i.ytimg.com`, `i.scdn.co`, `*.sndcloud.com`, `api.dicebear.com` (add host before new CDN); URL builders in `@/lib/discord-cdn`; GIF avatars (`a_` hash) use `.gif` + `?size=`. Never `dangerouslySetInnerHTML` or HTML conversion for `**bold**` (JSX split or regex replace as text nodes).

- Channel mock frame (class convention, not a component; used by `home/command-list-section.tsx`, `home/previews/*`, and `home/discord-command-animation.tsx` (hero)): `rounded-card border border-border-subtle bg-discord-embed`; rows `border-discord-btn-active px-4 py-2.5` + `text-2xs text-discord-text-muted`. `bg-discord-embed` ONLY for mock frames — inner panels use `bg-surface-2`+`rounded-control` (no card-in-card). Bubbles `flex gap-2.5` + 36px avatar; top-aligned always. Cursors: `TypingText` (`-ml-px`, `fit` reserves widest width) / `StreamingTypeText` (inline `marginLeft: "1px"`); shape `inline-block h-[0.9em] w-[2px] align-baseline`.
- `GuildCard` (`servers/guild-card.tsx` + `guild-card.types.ts`): `EnrichedGuild extends DiscordGuild { isManageable, isInstalled }`, `{ guild, inviteUrl }`. Icon `cdn.discordapp.com/icons/${id}/${icon}.png` (no size param), fallback initial in `bg-surface-2`. `ShieldCheck` installed indicator (hidden mobile). Actions branch on `isInstalled`/`isManageable` (Settings2/Play/ExternalLink/UserPlus). Responsive classes only; `pointer-coarse:min-h-11`.
- `SearchableSelect` channels via `buildChannelOptions` (category exclusion, `SELECTABLE_CHANNEL_TYPES`, `parentName` grouping).
- `RoleSelect` (`role-select.tsx`): thin wrapper over `SearchableSelect` + `buildRoleOptions` (Discord order). `roles: DiscordRoleSummary[] | null` (`null` = loading/failed → disabled), `keepMissing?` (default true), `noneLabel?`, `multiple?`.

## Flat layout and mobile rules

Derived from the player page (`components/player/`, `app/player/[id]/`); apply to every dashboard page. Check at 375px and 1280px.

Nesting
- One card level. Sections inside a card are divider groups (`flex flex-col gap-4 border-t border-border-subtle pt-5`), never a tinted rounded box inside the card. Exceptions: a single hero block (now-playing), dialogs, Discord mock frames, and previews or editor canvases inside a feature screen, which all use `PREVIEW_BOX_CLASS` (`feature-layout.tsx`) so every inner box looks the same.
- List rows: no resting background. `rounded-row px-3 py-2.5 transition-colors duration-fast hover:bg-surface-2`, rows spaced `space-y-0.5` (or `divide-y divide-border-subtle` for table-like rows).
- Buttons inside a boxed area or row are `ghost`; keep `secondary`/`primary` for page-level actions and form submits. Rare or destructive actions (reset, clear) go inside `FeatureAdvanced` or an overflow menu, not on their own row.
- Server feature screens and the feature hub use the page layout of every other page: a page title (`PanelHeader page`, with the toggle on its right) above one card (`FeaturePageFrame`), on every breakpoint. The title stays while a screen loads; the loading skeleton and errors render inside the card through `FeaturePage`. Outer padding and width come from the server page layout; screens add none (`feature-page.guard.test.ts`).
- Every page has the same mobile inset: `Container` padding (16px, no `className` override) + card padding from the `Card` `padding` variant (`sm`/`md`/`lg` are all 16px on mobile, `md` 24px and `lg` 28px from `sm`). Cards stay on every breakpoint; never add `max-sm:` / `max-md:` padding or background overrides to a Card. `layout-inset.guard.test.ts` enforces it.

Mobile flows
- Add/search flows become a bottom `Sheet` (`side="bottom"`, fixed `h-[85dvh]`, `rounded-t-dialog`, `pb-[max(1.25rem,env(safe-area-inset-bottom))]`) opened from a trigger row inside the page. Render the body once, switched by `useMediaQuery` (`@/hooks/use-media-query`), not twice with CSS `hidden` (duplicate ids and state).
- While loading, show a `Skeleton` of the final shape and keep the sheet height stable; never unmount results so focus or scroll jumps down.
- Conditional status or error notices go above the control they affect, rendered only when present. Reorder across breakpoints with `order-*` and `max-lg:contents`, not duplicated markup.
- Settings screens never collapse sections, on any breakpoint: flat `FeatureSection`s (`components/servers/feature-layout.tsx`) plus at most one `FeatureAdvanced` ("고급", closed by default, no stored state) at the bottom. A switched-off feature keeps its settings visible and editable under an off notice. Item editors and dialogs may keep their own expanders. Other long panels (filters, player side panels) may start collapsed on mobile only if the collapsed header shows the current state (active filters as `rounded-full bg-surface-3 text-primary-text` chips, or "꺼짐").
- Save rules: settings `Switch`es save immediately (`InstantSwitch` + `useInstantToggle` + `notifyUndoable` undo toast); value inputs save through `SaveBar` (`blockedReason` locks save when a required field is missing during pending enable, and in-flight instant saves lock submit); multi-value on/off sets use `Button variant="state-toggle"` chips instead of `Switch`.
- Keep page descriptions to one short sentence.

Touch and hierarchy
- Touch targets `pointer-coarse:min-h-11 pointer-coarse:min-w-11`. A hover-revealed control rests at `pointer-fine:opacity-60 pointer-fine:group-hover/row:opacity-100`; on touch it is always fully visible, so columns stay symmetric.
- List text hierarchy: title `text-base font-semibold text-foreground`, meta `text-xs text-muted-foreground/70`. Hero artwork `h-24 w-24`; control rows `gap-x-3 gap-y-4`.
- Icon controls on a tinted surface use `ghost` with `text-foreground` (readable); only `disabled` dims, so active and disabled never look alike.

Fixed and sticky UI
- Floating UI renders through `Portal` (a transformed ancestor breaks `fixed`). Below `md` the bottom nav is a floating dock (`navbar/mobile-tab-bar.tsx`) that publishes its real height as `--dock-h`; floating bars sit 8px above it with `bottom-(--float-bottom) inset-x-(--dock-inset) z-(--z-float) rounded-card glass-chrome` (from `md` they pick their own width; `--float-bottom` becomes 0.75rem). Page bottom padding uses `--bottom-chrome` (0 from `md`). Never merge other bars into the dock; the only thing inside it is the `SaveBar` row (portaled into `#dock-save-slot`, `h-11` buttons, `text-sm`).
- Do not make a tall multi-section card `sticky` (flex children shrink and squash; row height equals card height). When a key card or `PanelHeader` scrolls away, show a compact bar instead: `IntersectionObserver` with `rootMargin: -<navbar px> 0 0 0`, shown when `!isIntersecting && boundingClientRect.top < <navbar px>` (navbar is h-16, so 64), rendered through `Portal`. See `now-playing-card.tsx`. Server pages below `lg` have no extra bar: the page title becomes a "☰ + title" button (`OpenFeatureMenu` context, `PanelHeader`) that opens the desktop sidebar's nav list in a left `Sheet`, with the server selector at the top of that drawer. Below `md` a signed-in navbar shows only the logo and a search icon; the avatar is the dock's last tab, and theme/admin/logout live in the 계정 section of `/profile`. On `lg` the title shows the active nav item's own icon (`PanelNavIcon`).

## Scroll & motion effects

Tools (installed; GSAP/Lenis/locomotive forbidden): CSS first (sticky/snap/keyframes); framer-motion `m` + LazyMotion + `MotionConfig reducedMotion="user"` (`Providers.tsx`); `react-intersection-observer` `useInView`. Use M3 Expressive Spatial (position/scale, subtle overshoot) vs Effects (color/opacity, critically damped, zero overshoot) via `M3_SPRING` / `M3_EASE` (`components/motion/tokens.ts`) and CSS `duration-{spatial,effects}-*` / `ease-{spatial,effects}-*` tokens (`motion.guard.test.ts` enforces no `transition-all`, no numeric durations, no inline `type: "spring"`). JS timers check `useReducedMotion()`.

Existing helpers — reuse: `src/components/motion/reveal.tsx` (`RevealGroup` stagger 0.08 + `RevealItem`); `@/components/typing-text.tsx` (`TypingText`, jamo via `@/lib/hangul`), `@/components/streaming-type-text.tsx` (`StreamingTypeText`); `src/hooks/use-count-up.ts` (`useCountUp({ end, start?, durationMs? })` → `{ ref, value, inView }`; used in `data/stat-card.tsx`, `app/profile/profile-view.tsx`); scrollspy in `src/app/design/page.tsx` (active when `rect.top <= 160`).

Effect recipes (grouped; compose from these — never new packages):
- On-enter (fade/slide/blur-in): `m.div whileInView={{opacity:1}} viewport={{once:true, margin:"-80px"}}` (+`x`/`y` offset, or `filter: blur(8px)→0`). Lists: `RevealGroup`/`RevealItem` (stagger 0.08). Headlines: per-word `m.span` (inline-block) stagger. Images: mask reveal `clipPath: inset(0 100% 0 0)→0 0 0 0`, ease `[0.16,1,0.3,1]`.
- Text/motion specials: typewriter → `TypingText`/`StreamingTypeText`; count-up → `useCountUp`; SVG draw → `pathLength` 0→1; long-copy fill → per-word `useTransform(progress, [start,end], [0.15,1])` with memoized word array.
- Scroll-linked (`useScroll({target, offset:["start end","end start"]})` + `useTransform`): parallax (y % speeds), scroll zoom (`scale`), background transition (`backgroundColor`, token classes only), text fill.
- Sticky/scroll patterns: sticky nav `sticky top-24` (navbar h-16) + `scroll-mt-*`; pin+scrub without GSAP = sticky inner + `useScroll` x-translate over `h-[300vh]`; scrollytelling = sticky visual + steps, active index `useInView({threshold: 0.5, onChange})`; stacking cards = sticky per card `top: calc(4rem + i*1.5rem)` height `calc(100vh - 8rem)`; scroll snap `snap-x snap-mandatory overflow-x-auto scrollbar-none` (carousels only, no page-wide snap-y); hide-on-scroll header = direction listener → `-translate-y-full` + `duration-base` (passive); scrollspy = active when `getBoundingClientRect().top <= 160`.
- Heavy/rare (agree spec first): image sequence from `public/images/scroll-sequence/`; horizontal-scroll panels (pin+scrub variant).

Forbidden: hardcoded colors/spacing/durations, `custom-scrollbar`, `motion` import, new animation packages.