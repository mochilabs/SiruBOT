# Dashboard API route contract

> **As of**: 2026-12-12 · Verified against `apps/dashboard/src/app/api/**/route.ts`.

Higher-level flows are in `./architecture.md` (4.3 apps/dashboard, 6.2 Redis request/reply). Paths below are relative to `apps/dashboard/src/` unless they start with `apps/` or `packages/`.

## Layers

Browser → **API route** (session, role, rate limit, zod) → **database, data-api, shardmanager or storage**.

Service keys are server-only and must never reach the client bundle (`lib/data-api/client.ts`). The dashboard never talks to the bot: bot-bound work goes through data-api.

Sign-in is next-auth with Discord OAuth (`lib/auth.ts`): scope `identify guilds`, JWT sessions lasting 24 hours, issuer pinned to `https://discord.com`.

## Roles

Routes are built with `createGuildApiHandler` (`lib/api-handler.ts`), which runs the role check, the rate limit and the zod schema before the handler. The checks themselves live in `lib/api-guards.ts`.

| Role | Requirement | Failure |
|---|---|---|
| `manage` | Signed in and can manage the guild in the path | 401, 403, or 502 when Discord cannot be reached |
| `member` | Signed in and a member of the guild in the path | 401, 403, or 502 |
| `user` | Signed in | 401 |
| `admin` | Signed in and listed in `DASHBOARD_ADMIN_IDS`. Unset blocks everyone (fail-closed, `lib/admin-ids.ts`) | 401 or 403 |
| public | No session needed. Five routes call `publicReadLimit` directly instead of using the handler | |

A Discord outage (429, 5xx, network) is reported as `unavailable` and answered with 502, so it is never mistaken for "no permission".

## Route groups

All paths are under `/api`. `[id]` is the guild id.

| Group | Routes | Role | Backend |
|---|---|---|---|
| Auth (1) | `auth/[...nextauth]` | | next-auth handler |
| Servers (1) | `servers` | user | The caller's guilds from the Discord API, matched against guilds where the bot is installed |
| Active player (1) | `me/active-player` | user | For the mini player, `READ_RATE`. Guild ids come only from the caller's cached Discord guild list; data-api keeps the ones with a track on, then up to 5 are asked for the voice context. Returns `{ guildId, leftGuildIds }` |
| Favorites (1) | `favorites` | user | Database |
| Playlists (6) | `playlists`, `playlists/search`, `playlists/import`, `playlists/[id]`, `playlists/[id]/tracks`, `playlists/[id]/reorder` | user | Database (`playlists/search` proxies data-api `GET /v1/youtube/search`). `playlists/import` (POST `{ link, playlistId? }`, `HEAVY_WRITE_RATE`, up to 50 s) goes data-api → bot |
| Profile (3) | `profile/birthday`, `profile/tts`, `profile/tts-voices` | user | Database; `tts-voices` reads the voice catalog through data-api |
| Guild settings (6) | `servers/[id]/settings`, `summary`, `channels`, `roles`, `stats`, `bot-profile` | manage | Database; `channels`, `roles`, and `stats` member enrichment go through data-api (`stats` combines DB playback stats with member info); `bot-profile` reads/sets per-guild bot nickname/avatar/banner through data-api (`PUT`/`GET`). `summary` (GET, `READ_RATE`, `Cache-Control: no-store`) aggregates existing database settings/counts and the data-api social subscriptions GET (3s timeout) with `Promise.allSettled` for feature-list status lines, returning `null` only for features whose source failed and omitting channel names |
| Onboarding (1) | `servers/[id]/onboarding` (GET, PATCH) | manage | Database (`GuildLifecycle`: `intents`, `checklistDismissedAt`). GET (`Cache-Control: no-store`) returns `{ intents, dismissed, botPresent }`. PATCH takes either `{ intents: string[] }`, sanitized to `music`, `community`, `ai` and `alerts` and saved with `intentsSetAt`, or `{ dismiss: true }`. After an intents save the route notifies data-api `POST /v1/guilds/{guildId}/onboarding/intents`; a notify failure is logged and does not fail the request |
| AI (2) | `servers/[id]/ai`, `ai/history` | manage | Database |
| Custom commands (4) | `servers/[id]/custom-commands`, `custom-commands/draft`, `custom-commands/refine`, `custom-commands/[cmdId]` | manage | Database; `draft` and `refine` call the data-api LLM routes. A command's execution method cannot change after creation |
| Greeting (5) | `servers/[id]/greeting`, `greeting/background`, `greeting/layer-image`, `greeting/status`, `greeting/test` | manage | Images and the test send go through data-api |
| Join-to-create (1) | `servers/[id]/jtc/setup` | manage | data-api → bot (creating the marker channel needs the bot token) |
| Live state (2) | `servers/[id]/live`, `live/stream` | member | data-api; `live/stream` relays SSE (`MAX_STREAMS_PER_USER = 3` concurrent streams per user, returning 429 when exceeded) |
| Lyrics (1) | `servers/[id]/lyrics?title=&artist=&durationMs=&source=&videoId=` | member | data-api `GET /v1/lyrics` (`videoId` enables YouTube caption fallback); 404 when no lyrics are found. Returns plain, synced (LRC) and word-synced lines (the panel uses line timing only), plus the Korean `translation` (`ready`, `pending` while data-api translates in the background, or `none`) |
| Player (10) | `servers/[id]/player`, `player/charts/[chartId]`, `player/command`, `player/favorite`, `player/filter-presets`, `player/play`, `player/play-chart`, `player/play-playlist`, `player/search`, `player/voice-context` | member | `player/favorite` checks/updates the caller's Favorites playlist directly in the DB (`GET`/`POST`/`DELETE`); the other player routes proxy data-api request/reply (`filter-presets` manages custom EQ presets via `GET`/`POST`/`DELETE`) |
| TTS (1) | `servers/[id]/tts` | member | Database: the caller's own voice for that guild |
| Assets (2) | `servers/[id]/assets`, `assets/[assetId]` | manage | The dashboard uploads to and deletes from the storage public bucket directly |
| Social alerts (6) | `servers/[id]/social/subscriptions`, `subscriptions/[subId]`, `social/youtube/resolve`, `social/twitch/resolve`, `social/chzzk/profile`, `social/chzzk/search` | manage | data-api, which proxies to notifier |
| Security (4) | `servers/[id]/security` (+ `status`, `trap`, `gate`) | manage | GET/PUT settings and custom messages in the database (`SecuritySettings`); `trap` (create, use, repost, off), `gate` (verification on, repost, off) and `status` (permissions the bot lacks) go data-api → bot |
| Starboard (1) | `servers/[id]/starboard` | manage | GET/PUT settings in the database (`StarboardSettings`); a save broadcasts the guild-settings invalidate so the bot drops its cache |
| Birthday (3) | `servers/[id]/birthday` (GET, PUT, manage), `servers/[id]/birthday/optin` (PUT, member), `profile/birthday-guilds` (GET, user) | manage / member / user | Database. `PUT servers/[id]/birthday` validates the card with the greeting schema, stores `BirthdaySettings`, sets `activeFrom` to tomorrow (KST) when the feature is turned on, and inserts or moves the `birthday_daily` job directly (the bot reads the database; no broadcast). `optin` writes the caller's own `BirthdayOptIn` row for a guild the bot is in; `birthday-guilds` lists the caller's opted-in guilds |
| Giveaways (2) | `servers/[id]/giveaways` (+ `[giveawayId]`) | manage | GET from the database (`Giveaway` with entry counts): all running giveaways and the 50 most recently ended or cancelled; the page filters them by status. POST starts a giveaway (`channelId`, `prize`, `winnerCount`, `endsAt` as KST `YYYY-MM-DD HH:mm`, `conditions`); `[giveawayId]` POST takes `{ action: end \| cancel \| reroll, count? }`. Both relay to the bot through data-api `/v1/internal/giveaway/manage` (the card and the announcement need the bot token), so the bot's `/나눔` command and the dashboard share one `GiveawayService` |
| Scheduled messages (3) | `servers/[id]/scheduled-messages`, `scheduled-messages/[seriesId]`, `scheduled-messages/settings` | manage | Database (`ScheduledJob` with kind `scheduled-message` and `ScheduledMessageSettings`); validates body, caps and channel cooldowns with `@sirubot/utils/scheduledMessage` |
| Tickets (4) | `servers/[id]/ticket`, `ticket/post`, `ticket/tickets`, `ticket/[ticketId]/transcript` | manage | Settings and ticket listing (`ticket/tickets` GET) in the database; `ticket/tickets` POST validates `{ ticketId, reason? }` with Zod and relays force-close via data-api `/v1/internal/ticket/close`; posting goes data-api → bot; transcripts through the data-api storage proxy |
| Role panels (3) | `servers/[id]/role-panels`, `role-panels/[panelId]`, `role-panels/[panelId]/post` | manage | Database for list, create, update and delete (create and update ask the bot to validate the roles; update refreshes the posted message); posting goes data-api → bot. Every read, write and post checks that the panel belongs to guild `[id]` |
| Operator (11) | `admin/overview`, `admin/usage`, `admin/incident-notice`, `admin/guilds`, `admin/guilds/[id]`, `admin/users`, `admin/users/[id]`, `admin/social`, `admin/social/[subId]`, `admin/bot-control`, `data-api` | admin | `bot-control` delegates to data-api `bot-admin`; `data-api` proxies data-api status; `incident-notice` (GET, POST, DELETE) reads, sets and clears the outage notice through data-api `/v1/internal/incident-notice` (body: `message` up to 200 characters on one line, `expiresInMinutes` required, 1 to 10080; the bot appends it to unexpected-error screens and playback failure alerts); `usage` reads `FeatureDailyUse` and `GuildLifecycle` (summary math in `src/lib/usage-summary.ts`) |
| Public (5) | `shards`, `tracks`, `voice-servers`, `voice-servers/history`, `ohaasa/history` | public | Shard status from shardmanager; the track chart from the database, grouped by `Recording` with `period` `today`, `week` (default), `month` or `all` (`lib/track-chart.ts`); Lavalink stream counts and player history (`hours` 1-720) from the Lavalink console `GET /api/public/stats` and `/api/public/stats/history` (`LAVALINK_STATS_URL`); Ohaasa rank history (`days` 1-365) from data-api `GET /v1/ohaasa/history` |
| Member verification (2) | `verify/status`, `verify/[token]` | public; the one-time token in the link is the credential | `status` tells the bot whether the Turnstile keys are set. POST `[token]` checks the Turnstile answer with Cloudflare, claims the `VerifySession` once, and asks the bot (data-api → bot) to give the role; a failed grant releases the link |

## Rate limits

Rules are defined in `lib/rate-limit.ts`. All windows are one minute.

| Rule | Limit | Used for |
|---|---|---|
| `READ_RATE` | 30 | Most reads |
| `WRITE_RATE` | 12 | Most writes |
| `PLAYER_CONTROL_RATE` | 40 | Web player control commands (`servers/[id]/player/command`) |
| `HEAVY_WRITE_RATE` | 5 | Channel creation (`jtc/setup`, `security/trap`), LLM calls (`custom-commands/draft`, `refine`), greeting image uploads |
| `UPLOAD_RATE` | 10 | Asset uploads |
| `GUILD_ACCESS_RATE` | 300 | All guild-scoped requests of one user, counted before the Discord permission check |
| `PUBLIC_RATE` | 120 | Anonymous requests to public routes, per client IP when `CLIENT_IP_HEADER` is set, otherwise in one shared bucket. Signed-in callers get `READ_RATE` per user |

- The limiter is a Redis sliding window. Server time is read inside the Lua script with `TIME`, which removes clock skew between instances.
- If the Redis script fails, the limiter fails open and logs a warning.
- Public routes read the client IP only from the header named in `CLIENT_IP_HEADER` (IPv6 is grouped by /64). The front proxy must always overwrite that header, because a client can forge it otherwise. Unset, or with a value that is not an IP, the request falls into the shared bucket.
- `live/stream` has no rate limit on purpose: it is one long-lived connection, bounded instead by `MAX_STREAMS_PER_USER` (`3` per server instance, `429` when exceeded).

## Request bodies

- `createGuildApiHandler` counts bytes while the body is read and answers `413` past the limit, whatever `Content-Length` says (`lib/limited-body.ts`). The default is 1 MB; upload and greeting card routes set `maxBodyBytes`.
- A greeting or birthday card may hold at most 3.6 million characters of images in total (`GREETING_IMAGES_MAX_LENGTH`), so that it fits the 4 MB data-api render limit. The check runs on save only; larger cards stored earlier still load.

## Writes need the bot in the server

`manage` routes other than `GET` and `DELETE` answer `409` when the bot is not in the server. Presence means a `GuildLifecycle` row with `leftAt` null, which the bot writes on join and backfills at startup (`apps/bot/src/services/guildLifecycle.ts`).

## Validation

- Schemas are in `lib/schemas.ts`. Snowflakes match `^\d{17,20}$`.
- Guild settings enums, numeric ranges and defaults come from `packages/utils/src/guildSettingsContract.ts` (subpath `@sirubot/utils/guildSettingsContract`), the same contract the bot uses. The volume ceiling follows `@sirubot/utils/playerLimits` (`lib/player-constants.ts`).
- `canPlay` in the `player/voice-context` response is required. The bot always sends it; a response from an older bot without it is rejected by data-api's schema validation, which is accepted during a rolling deploy.

## SSE proxy

`live/stream` authorizes the caller and then relays data-api's SSE stream unchanged (`app/api/servers/[id]/live/stream/route.ts`). Both "not configured" and "upstream failed" return 502, so the client falls back to polling. The data-api client sets no `AbortSignal.timeout` on the stream, because a timeout would cut the whole connection (`lib/data-api/client.ts`).

## `SHARD_MANAGER_AUTH_KEY`

There is no fallback. When it is unset the client throws and `fetchShards()` returns null (`lib/shard-api.ts`). Do not confuse this with the data-api key, which falls back to `AUTH_KEY`.
