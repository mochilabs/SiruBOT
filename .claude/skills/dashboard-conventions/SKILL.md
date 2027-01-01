---
name: dashboard-conventions
description: apps/dashboard (Next.js 16 App Router) conventions — SWR/fetcher, zustand, zod-validated API routes, next-auth, security rules; load before touching dashboard pages, API routes, hooks, or stores.
---

# Dashboard Conventions (apps/dashboard)

- Next.js **16** App Router, React 19, TS, Tailwind v4. UI strings Korean. Server data → SWR, UI state → zustand, session → next-auth.
- UI components and design tokens follow the `dashboard-ui` skill. Imports use `@/` alias.

## SWR — src/lib/swr.ts

- Never raw `useSWR` for authed data; use `src/lib/swr.ts` hooks:
  - `useAuthedSWR<T>(key, callbackUrl)` — key `null` until `useSession()` is `authenticated`; login redirect on `unauthenticated`.
  - `useGuildResource<T>(guildId, path, { fetcher, enabled?, refreshInterval? })` — reads `/api/servers/:id<path>` with an `ApiError` fetcher; 401 → redirect to `/servers/:id`, keeping the current query (`?tab=`); `enabled: false` closes the key; `refreshInterval` only for polling; derive write URLs from `guildUrl` (the SWR key).
  - `createApiFetcher<T>(fallbackMessage, { sessionRetry? })` — JSON GET fetcher throwing `ApiError` (`@/lib/api-error`) with the server `{ error }`; `sessionRetry` = one session-cookie refresh on 401.
- SWRConfig (`src/components/Providers.tsx`): `revalidateOnFocus: false, dedupingInterval: 5000, errorRetryCount: 3`. Single `<Toaster />` there — no per-page toasters. Feedback: `toast.success/error/info/warning` (`@/components/ui/toast`).
- Mutations: `fetch` + `res.ok` + toast. Optimistic: `mutate(newData, { revalidate: false })` → server call → `await mutate()` (`src/hooks/use-playlists.ts`).
- Settings forms & instant switches:
  - Instant switches: `useInstantToggle` + `InstantSwitch` (`src/components/servers/instant-switch.tsx`) with `notifyUndoable` (`src/lib/notify.ts`), updating baseline + draft via `commitExternal` so unrelated draft fields stay intact.
  - Draft forms: `useResourceForm<T, S>` (`src/hooks/use-resource-form.ts`; `useSettingsForm` wraps it) paired with `SaveBar` (`src/components/servers/settings-shared.tsx`), supporting `reset()` and `blockedReason`.
- Server Components needing data: `await fetch(..., { cache: "no-store" })`.

## Client state — zustand (src/store/)

- File `use-<name>-store.ts`, hook `use<Name>Store` (`use-ui-store.ts`, `use-search-store.ts`). NEVER store server data in zustand (SWR territory); UI flags/focus/menu state only.

## API Routes (src/app/api/**/route.ts)

Every route, in order:
1. Guild gate (`@/lib/api-guards`): `authorizeGuildManage(id)`/`authorizeGuildMember(id)` → `{ ok, token, userId } | { ok: false, status: 401|403|429|502 }`; on failure return `deniedGuildManage(authz)`/`deniedGuildMember(authz)` — never call `auth()`/`canManage()` directly. Manage gate checks guild management permission only (DJ/control is the bot's call); `502` = Discord unreachable, not a disguised 403.
2. Rate limit: `guardRateLimit(rateKey(name, authz.userId, guildId), RULE)` (`@/lib/rate-limit`), return the 429 response if limited. `WRITE_RATE` 12/min, `READ_RATE` 30/min, `HEAVY_WRITE_RATE` 5/min, `PLAYER_CONTROL_RATE` 40/min, `UPLOAD_RATE` 10/min, `PUBLIC_RATE` 120/min; the guards also count every guild request per user (`GUILD_ACCESS_RATE` 300/min) before calling Discord. Redis sliding window (Lua); when Redis is unavailable the limit still applies from process memory (per replica), with a rate-limited warning.
2. Request origin and body type: `createGuildApiHandler` rejects state-changing requests whose `Origin`/`Sec-Fetch-Site` is not this origin (403), and a body that is not JSON (415) — set `bodyType: "multipart"` on routes that read `request.formData()`. Send every JSON body with `Content-Type: application/json`; in tests add the header to `new Request(...)` too.
3. Body size: `createGuildApiHandler` caps it at 1 MB (413); uploads and card routes raise it with `maxBodyBytes`. `manage` writes other than DELETE need the bot in the server (409).
4. Zod v4: `bodySchema.safeParse(await request.json().catch(() => null))` → 400 `{ error }` (Korean). Shared schemas in `@/lib/schemas`; queries via `z.coerce.number().int().min(1)`.
5. Logic in `try`; `console.error` server-side only; 500 `{ error }` Korean. Never leak stacks.

- Mutations use POST/PUT/PATCH/DELETE; GET read-only. Codes: 401 / 403 / 400 / 413 / 415 / 429 / 502 upstream / 500.
- Client on 401: `router.push("/api/auth/signin?callbackUrl=...")`; avoid redirect loops (`login/page.tsx`).
- Admin-only infra routes (`api/data-api/route.ts`, `api/admin/*`): `isDashboardAdmin` from `DASHBOARD_ADMIN_IDS`, **fail-closed** — unset blocks everyone.
- Refs: `api/servers/[id]/channels/route.ts`, `api/servers/[id]/settings/route.ts`.

## data-api proxy — src/lib/data-api/ (`client.ts` plus one file per feature)

- Bot-scope Discord data (channels, roles, members, player, JTC) goes through data-api. The user OAuth token is only for user-scope Discord calls: `users/@me/guilds` (`lib/guild-permissions.ts`, `api/servers`), token refresh (`lib/discord-token.ts`), and greeting-preview guild meta.
- Env: `DATA_API_URL` (default `http://localhost:3002`) + `DATA_API_AUTH_KEY` (falls back to `AUTH_KEY`). No dashboard key → skip call (null/503); data-api refuses to start without a key (fail-closed). `Authorization` = raw key, no `Bearer` (sha256+timingSafeEqual, `apps/data-api/src/plugins/auth.ts`).
- Helpers: `fetchDataApi`/`postDataApi`/`forwardDataApi*`/`openDataApiStream`; hub: `requestPlayerSearch/Play/Control`, `fetchPlayerVoiceContext`, `requestJtcSetup`, `notifyGuildSettingsChanged`.
- Channel/role lookups (`/v1/guilds/:id/channels`, `/roles`) use Redis request/reply (`sirubot:guild-data:*`); 3s timeout, no reply = 502 `bot_timeout`.
- Timeouts: 10s JSON, 30s image render (`forwardDataApiImage`); NEVER timeout SSE (`openDataApiStream`). Pass through data-api's Korean errors; wrap bodyless failures as 502. data-api's own 401 (service key rejected) becomes 502 in `readForwardFail`: a 401 reaching the client reads as an expired login and loops through sign-in.

## Auth — next-auth v5 (src/lib/auth.ts)

- DiscordProvider: `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET` (not old `AUTH_DISCORD_*`), `issuer: "https://discord.com"` (required), scope `identify guilds`; JWT maxAge 24h; session callback exposes only `session.user.id`.
- Server: `await auth()`. Client: `useSession()`. `signIn("discord")`, `signOut()`.

### Security — Discord accessToken is server-only
- `session.accessToken` is never exposed; do not reference it. Tokens only via server-side `getSessionAccessToken()` (`src/lib/session-token.ts`, both session cookies, `AUTH_SECRET`). Never pass/render tokens in client components; no client-side Discord API calls.
- Token refresh lives in server callbacks (`token-store.ts`); clients never retry expiry.
- Secrets (`AUTH_SECRET`, `SHARD_MANAGER_AUTH_KEY`, `DATA_API_AUTH_KEY`, DB/Lavalink passwords) only via `process.env`; never in code/bundles/logs (only `NEXT_PUBLIC_*` reaches clients).

## Security checklist (per PR)
- `guardRateLimit` applied; infra routes gated by `isDashboardAdmin` (fail-closed).
- No secrets/internal hosts/accessToken in client bundle (grep). Never hardcode internal addresses in clients — use `/api/...` or `src/lib/*` wrappers (`shard-api.ts` server-only).
- Mutations: correct method + zod + range re-validation (e.g. volume 0–100).
- Every route enforces server-side authorization at entry (gate above); never rely on client-side checks alone.
- External/user content rendered as text, never `dangerouslySetInnerHTML`.

Verify: `yarn workspace @sirubot/dashboard lint && ... typecheck` (lint = eslint `--max-warnings=0`, NOT prettier); `... dev` to run.