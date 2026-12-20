<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Before writing code, always read

1. **Context7 docs** — for any library, framework, SDK or API the task touches (including Next.js itself), fetch the current docs via the Context7 MCP tool first. Training data may be stale; the docs are the source of truth.
2. **Skills** — `dashboard-conventions` for pages, API routes, hooks and stores; `dashboard-ui` for visual work.

## Dashboard-only rules

- Import `@sirubot/utils` by subpath only (eslint enforces; see `packages/utils/AGENTS.md`).
- Bot-bound work goes through data-api (root `AGENTS.md`, cross-app communication). Server-only env lives in `src/lib/env.ts` and never reaches the client bundle.
- `SHARD_MANAGER_AUTH_KEY` has no fallback key. API reference: `docs/api-dashboard.md`.

## Flat layout and mobile rules

Apply to every page; check at 375px and 1280px. Full recipes: `dashboard-ui` skill ("Flat layout and mobile rules").

- Cards: a feature screen's page title sits on the page, and each `FeatureSection` is one card whose header row holds the title on the left and any switch on the right, with a full-width divider under it, so the order reads page title → section title → field label. Elsewhere keep one card level: inner sections are divider groups (`border-t border-border-subtle pt-5`), not tinted boxes. Rows have hover-only background; buttons inside a box or row are `ghost`. Feature page headers show the feature's one-line description from `feature-registry.tsx` under the title, and the header switch always shows its state text (켜짐/꺼짐). On desktop a `Field` grows to 480px at most.
- One inset on every page: `Container` owns the outer padding (16px on mobile) and pages never override it; cards keep their background on every breakpoint and take their padding from `Card` `padding` (`md`/`lg` are 16px on mobile). Never drop a card or change its padding per breakpoint (`layout-inset.guard.test.ts`). Server feature screens go through `FeaturePage`.
- Two-pane pages use `ListDetailLayout` / `SupportingPaneLayout` (`components/layout/`, split at `expanded:` 840px, `--pane-*` tokens), not custom sidebar grids. Width checks in JS use `useMinWidth`/`useMaxWidth`/`useWindowClass`, never a raw px string in `useMediaQuery` (`breakpoints.guard.test.ts`); side padding is `--page-margin`.
- Add and search flows are a bottom `Sheet` on mobile; render the body once via `useMediaQuery`. Loading shows a `Skeleton`, never unmounts results.
- Settings screens don't collapse sections. Each feature screen is flat `FeatureSection`s with at most one `FeatureAdvanced` ("고급") at the bottom for rare or destructive options. Switches save instantly; other inputs go through the `SaveBar`. A switched-off feature keeps its settings visible and editable, with no off banner: the header switch already shows the state.
- Touch targets `pointer-coarse:min-h-11`; hover-revealed controls are always visible on touch.
- List title `text-base font-semibold`, meta `text-xs text-muted-foreground` (no alpha: `/70` drops under 4.5:1 in light).
- Floating UI goes through `Portal`; never make a tall multi-section card `sticky` (use a compact bar triggered by `IntersectionObserver`).
- Below `md` the bottom nav is a floating glass dock; floating bars sit above it at `bottom-(--float-bottom)`, never inside it (only the `SaveBar` row goes in). Glass only via `glass-chrome` on edge chrome; selection is `bg-accent` + `text-accent-foreground`.

## Run and test

- Dev server: `yarn dev` from the root (or `yarn workspace @sirubot/dashboard dev`) on port 3000, with Turbopack (webpack used about 3x the memory). `.claude/launch.json` has the same `dashboard` entry for the preview pane. `turbopack.root` in `next.config.ts` is pinned to the repo root. A change can still pass `dev` and fail `build` (`yarn workspace @sirubot/dashboard build`).
- Minimum env: `DATABASE_URL`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`. `NEXT_PUBLIC_*` values are inlined at build time.
- Most pages need Discord sign-in; server pages also need you to manage that guild. Channel, role and player features need data-api and a bot that owns the guild.
- Lint is eslint (`--max-warnings=0`), not prettier. Tests use `apps/dashboard/vitest.config.ts`, not the root config. Its default environment is `node`; a file that needs the DOM opts in with a `// @vitest-environment happy-dom` comment. Example: `yarn workspace @sirubot/dashboard test src/components/servers/music-settings.test.tsx`.
