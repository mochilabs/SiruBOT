# data-api HTTP contract

> **As of**: 2026-12-25 · Verified against the route files under `apps/data-api/src/routes/`.

Shared channels and flows are in `./architecture.md` (5.2 Redis pub/sub channel map, 6.2 Redis request/reply, 6.3 External provider caching). This page lists the HTTP routes as they exist in code. Paths in the tables are relative to `apps/data-api/src/`.

## Authentication

- The key is `DATA_API_AUTH_KEY ?? AUTH_KEY`. With neither set, data-api **refuses to start** (fail-closed).
- `GET /api/health` and the static `GET /dashboard` HTML shell are the unauthenticated paths, matched exactly (`plugins/auth.ts`). Calling `GET /v1/status` from `/dashboard` requires the auth key.
- Keys are compared as sha256 digests with `timingSafeEqual` (`packages/app-kit/src/auth.ts`).
- Callers send the **raw key** in `Authorization`, with no `Bearer` prefix (`apps/dashboard/src/lib/data-api/client.ts`). The bot, the dashboard and data-api share the key.
- Without the key the dashboard skips every call, so channel, role and player features look like 502s.

## Endpoints

Routes are registered from `routes/index.ts`, one file per domain.

### Service

| Route | Description | Notes | File |
|---|---|---|---|
| GET `/api/health` | Health check | Unauthenticated | `routes/index.ts` |
| GET `/v1/status` | Operational metrics: cache, circuit breakers, hubs. Lyrics breakers and outbound routes are on crawler's own `/v1/status` | | `routes/index.ts` |
| GET `/dashboard` | Built-in monitoring page (HTML shell unauthenticated; prompts for the key to poll `/v1/status`) | Polls every 5 s | `routes/dashboard.ts` |

### Cached external providers

| Route | Description | Cache TTL | File |
|---|---|---|---|
| GET `/v1/ohaasa` | Daily horoscope, translated | 7 days | `routes/ohaasa.ts` |
| GET `/v1/ohaasa/history?days=30` | Daily rank of each sign over the last `days` (1-365), from the `OhaasaRank` table | none | `routes/ohaasa.ts` |
| GET `/v1/lyrics?q=` or `?title=&artist=&durationMs=&source=&videoId=&refresh=1&translation=cached` | Lyrics. `title` looks up the playing track: LRCLIB is asked first, and when it is slow (0.8 s) or has no synced lyrics for that length, YouTube captions (needs `videoId`), Netease and Lrcmux are asked at the same time. The whole search ends within 7 s. A YouTube track is searched by two names: the song and artist split from the video title (`splitNames` in `@sirubot/utils/trackNames`), then the cleaned title with the channel name; the second is skipped once the first finds synced lyrics with a matching length and artist. Every candidate must match the title, version (live, remix, cover and so on), artist and length (names in different scripts, such as 뉴진스 and NewJeans, are compared by sound within 3 s; when they do not sound alike either, the length must be within 1 s for a Latin title and 2 s for others); synced lyrics win, then a matching length, then a matching artist, then the order above. crawler does the search (`apps/crawler/src/providers/lyricsSearch.ts`); data-api keeps the cache and translation. A provider rests for 5 minutes after 3 failures in a row and for 10 minutes (or its `Retry-After`) after 401, 403 or 429, and `LYRICS_{LRCLIB,CAPTIONS,NETEASE,LRCMUX}_ENABLED=false` on crawler switches one off, including its stored results (data-api asks crawler for the enabled list once a minute). `q` is a free search that takes the first LRCLIB or Netease result without checking the track. `refresh=1` skips the stored result, at most once per 10 minutes per track. The response has `trackName`, `artistName`, `plainLyrics`, `syncedLyrics`, `durationSec`, `hasWordSync`, `wordSync` (lines with `startMs`, `text`, `words[].startMs`, from the LRCLIB `lyricsfile`), `matchKind`, `provider` and `timing` (`exact` within 3 s, `near` within 10 s, `unknown` when a length is missing and only plain lyrics are returned), plus `translation` (`{ status: 'ready' | 'pending' | 'none', lines }`, `lines` maps an original line to its Korean translation). The translation is not part of the cached body: each request looks it up in the `LyricsTranslation` table and, when missing, starts a background translation (`pending`; ask again later). `translation=cached` never starts one, so a caller that asks for every song (the bot's player card) only gets translations that already exist. Korean lyrics, a missing LLM key or no `DATABASE_URL` give `none`. No lyrics anywhere is `404 lyrics_not_found` | 1 year for synced lyrics; 1 day for plain or `near` lyrics; 6 hours for `404`; 15 minutes for plain lyrics or a `404` while a provider did not answer | `routes/cache-providers.ts`, `providers/crawlerClient.ts`, `services/lyricsTranslation.ts` |
| GET `/v1/weather?location=&scope=` | Geocoding, forecast and air quality (Open-Meteo). `scope` is `now`, `today`, `tomorrow` or `week` | 15 minutes | `routes/cache-providers.ts` |
| GET `/v1/delivery/track?carrier=&number=` | Parcel tracking | 5 minutes | `routes/cache-providers.ts` |
| GET `/v1/delivery/carriers?q=` | Carrier list | | `routes/cache-providers.ts` |
| GET `/v1/sponsorblock/segments?videoId=` | SponsorBlock skip segments in milliseconds | 24 hours; 1 hour when empty; a positive result is served stale for 7 days on upstream failure | `routes/cache-providers.ts` |
| POST `/v1/embed-fix/metadata` | Embed-repair metadata for X (`fxtwitter`), Instagram, BOOTH, TikTok (`tnktok`), Reddit (`vxreddit`), Pixiv (`phixiv`), and Threads (`fixthreads`) links, with optional `translateTo` card translation | Provider cache | `routes/embed-fix.ts` |
| GET `/v1/tts/voices?lang=&user_id=` | Siru TTS Router v3 voice catalog proxy (`items` with backend, availability, VOICEVOX credit). `user_id` adds that user's private Voice Lab voices. Hides leftover recordings of the removed voice cloning. 503 without `SIRU_TTS_URL` | 5 minutes, in memory; none with `user_id` | `routes/tts.ts` |

### Playback and live player

| Route | Description | Notes | File |
|---|---|---|---|
| GET `/v1/youtube/search?query=&limit=` | YouTube search through Lavalink REST (`limit` 1-30, default 8) | Not cached. 503 when Lavalink REST is not configured | `routes/player.ts` |
| GET `/v1/playback/errors/:guildId` | One guild's last 10 playback errors plus the last 10 node errors, for `/디버그` | In memory | `routes/player.ts` |
| POST `/v1/playback/events` | Playback event ingestion from the bot | | `routes/player.ts` |
| GET `/v1/player/:guildId` | Live player state | Unknown guilds return `player: null` plus hub status, not 404 | `routes/player.ts` |
| GET `/v1/player/:guildId/stream` | Live player state as SSE | Keepalive comment every 15 s | `routes/player.ts` |
| GET `/v1/player/:guildId/voice-context?userId=` | The requester's voice and permission state | Request/reply | `routes/player.ts` |
| POST `/v1/internal/player/active` | Of up to 200 `guildIds`, those with a track playing or paused, for the dashboard mini player | In memory | `routes/player.ts` |
| POST `/v1/internal/player/search` | Web player search | Request/reply | `routes/player.ts` |
| POST `/v1/internal/player/play` | Web player play | Request/reply | `routes/player.ts` |
| POST `/v1/internal/player/play-playlist` | Queue a saved playlist or a picked subset (max 500 tracks, first batch awaited and the rest queued in the background) | Request/reply | `routes/player.ts` |
| POST `/v1/internal/playlists/import` | Import a YouTube playlist or a Spotify playlist/album into a user's playlist. Body: `userId`, `link`, optional `playlistId` (absent: a new playlist named after the source). Returns `result` with `playlistId`, `playlistName`, `created` and the counts `added`, `duplicates`, `missing`, `overLimit` | Request/reply, 45 s. Rejection codes include `link_mix`, `link_private`, `source_unsupported`, `playlist_empty` and `import_busy`. After a timeout the bot may still finish | `routes/playlist-import.ts` |
| POST `/v1/internal/player/play-chart` | Queue the top `count` songs of a chart (`chartId` from `@sirubot/utils/charts`) | Request/reply | `routes/player.ts` |
| GET `/v1/charts/:id` | A chart's songs, read from crawler | Not cached (crawler keeps it). 502 when crawler has none | `routes/player.ts` |
| POST `/v1/internal/player/control` | Web player control | Request/reply | `routes/player.ts` |
| GET `/v1/internal/player/:guildId/filter-presets`, POST/DELETE `/v1/internal/player/filter-presets` | List, save and delete custom EQ filter presets | Request/reply | `routes/player.ts` |

### Image rendering

| Route | Description | Notes | File |
|---|---|---|---|
| POST `/v1/image/profile` | Profile card PNG, preset `dashboard` (`dark` is an alias), `light`, `aura` or `ticket` (Takumi; a render failure returns 500) | Dedup key `img:card:` | `routes/render.ts` |
| POST `/v1/image/member-card` | Greeting card, kind `welcome`, `goodbye` or `birthday`. Rendered with Takumi from the same `greetingCard` node as the dashboard preview (`packages/cards`). Returns `image/png`, or a looping animated `image/webp` (20 fps, at most 5 s, at most 2 renders at once) when any visible layer has an `animation` or the background is an animated GIF; callers pick the file extension from the response content type. Colored emoji in the text render natively through the Twemoji font | Dedup key `img:greeting:`; body limit 4 MB | `routes/render.ts`, `renderers/greeting/greetingCard.ts` |
| POST `/v1/image/member-card/background` | Normalize an uploaded background to JPEG (longest side 1600 px, at most 900 KB). An animated GIF stays a GIF: kept as is when it is at most 900 KB, 1200 px wide, 100 frames and 5 s, otherwise scaled down, cut to 5 s and re-encoded (size and fps lowered step by step until it fits). A still GIF becomes a JPEG. A GIF background makes the greeting card render as animated WebP | Body limit 8 MB | `routes/render.ts` |
| POST `/v1/image/member-card/layer-image` | Normalize an uploaded sticker layer to PNG | Body limit 8 MB | `routes/render.ts` |
| POST `/v1/image/nowplaying` | Now-playing card. No app calls it since the player card became text (#393) (artwork-tinted backdrop, 300 px thumbnail, progress bar with elapsed/total/live/paused state, source badge, active filter/EQ chips, queue preview, variable height). Rendered with Takumi | Dedup key `img:nowplaying:` plus a hash of the payload including quantized progress bucket (`NOTIFIER_CARD_PROGRESS_STEP_MS`, default 30 s; `0` disables progress quantization), queue and filters | `routes/render.ts`, `renderers/now-playing/nowPlayingCard.tsx` |
| POST `/v1/image/ohaasa` | Horoscope card for one zodiac sign (rank, lucky item and key, date). The bot shows the description as text below it and falls back to text only when rendering fails | Dedup key `img:ohaasa:` | `routes/render.ts` |
| POST `/v1/image/ohaasa/top` | Horoscope top 3 card (rank and sign only) for the lookup without a sign | Dedup key `img:ohaasa-top:` | `routes/render.ts` |
| POST `/v1/image/weather` | Weather card (now, today, tomorrow, week strip). The bot falls back to a text card when rendering fails | Dedup key `img:weather:` | `routes/render.ts` |
| POST `/v1/image/playlist-cover` | Playlist cover for the bot's library screen: four album images as a 2x2 grid, or one image alone (`playlistCoverSchema`). `404 artwork_unavailable` when none of them loads | Dedup key `img:playlist-cover:`; prepared images in memory | `routes/render.ts`, `renderers/playlist-cover/playlistCover.tsx` |
| POST `/v1/image/voice-server` | Two line charts of one Lavalink node, response time and playing guilds, from the samples the bot recorded (`voiceServerCardSchema`, 2 to 180). `null` values are drawn as gaps. The bot shows text only when rendering fails | Dedup key `img:voice-server:` | `routes/render.ts`, `renderers/voice-server/voiceServerCard.tsx` |
| POST `/v1/image/captcha` | Bent letters for the image verification (`captchaImageSchema`, 4 to 8 letters). Never cached: each picture is different | `routes/render.ts` |
| POST `/v1/image/wrapped` | Personal music Wrapped card (Takumi). Aggregates the user's requests from the database for `period` (`month`, `year`, `all`), one guild or all guilds. Shows a "top N%" rank among users who requested in the same period and scope, overall and for the top artist, hidden when fewer than 5 users are in the pool | 503 without `DATABASE_URL`. Currently used only by the dev-guild command | `routes/render.ts`, `services/wrapped.ts`, `renderers/` |
| POST `/v1/image/flight` | Flight status card PNG rendered with Takumi from `flightStatusSchema` | Dedup key `img:flight:` | `routes/render.ts`, `renderers/flight/flightCard.tsx` |

### Guild data and bot-bound work

| Route | Description | Notes | File |
|---|---|---|---|
| GET `/v1/guilds/:guildId/channels` | Channel list | Reads the Redis copy the bot keeps (`services/guildMirror.ts`), else request/reply | `routes/guild-data.ts` |
| GET `/v1/guilds/:guildId/roles` | Role list | Same as channels | `routes/guild-data.ts` |
| GET `/v1/guilds/:guildId/members?userIds=` | Member display info from the bot's cache | Comma-separated ids, at most 10. Members the bot cannot find are omitted | `routes/guild-data.ts` |
| GET `/v1/bot-profile/:guildId` | Read and refresh the bot's per-guild profile | | `routes/guild-data.ts` |
| POST `/v1/internal/bot-profile/set` | Apply a bot profile: body goes to a pending key, then a broadcast triggers the bot (returns `409 bot_profile_pending_conflict` if a previous update is still pending) | Pending TTL 120 s; body limit 8 MB | `routes/guild-data.ts` |
| POST `/v1/internal/greeting/send` | Send a greeting test message (returns `409 greeting_pending_conflict` if a previous test is still pending) | Pending TTL 120 s | `routes/guild-data.ts` |
| GET `/v1/greeting/state/:guildId` | Poll the greeting test result | | `routes/guild-data.ts` |
| POST `/v1/guilds/:guildId/onboarding/intents` | Save the purposes an admin picked during onboarding. Body `{ intents: string[] }` (at most 8 items, each at most 32 chars). Fire-and-forget publish of `onboardingIntentsSetEvent`; replies `204` | `guildId` must be 17–20 digits; 503 without Redis | `routes/guild-data.ts` |
| POST `/v1/internal/guild-settings/invalidate` | Broadcast a guild settings cache invalidation | 503 without Redis | `routes/guild-data.ts` |
| POST `/v1/internal/jtc/setup` | Create the join-to-create marker channel | Request/reply | `routes/guild-data.ts` |
| POST `/v1/internal/security` | Create, pick, repost or remove the honeypot channel or the verification message, give the role to a member who passed the web page, or read which permissions the bot lacks | Request/reply | `routes/guild-data.ts` |
| POST `/v1/internal/giveaway/manage` | Ask the bot to start, end, cancel or reroll a giveaway. Body: `guildId`, `userId`, `action` (`start`, `end`, `cancel`, `reroll`) and the action's fields (`channelId`, `prize`, `winnerCount`, `endsAt`, `conditions` / `giveawayId` / `count`). The bot's rejection reason comes back as a 400 with a Korean message | Request/reply | `routes/giveaway.ts` |
| POST `/v1/internal/panel/post` | Ask the bot to post a ticket or role panel. Body: `guildId`, `type` (`ticket` or `rolePanel`), optional `panelId`, `channelId`, `refresh` | Request/reply | `routes/panel.ts` |
| POST `/v1/internal/role-panel/validate-roles` | Check before saving that the bot can grant the roles. Body: `guildId`, `roleIds`; returns `invalidRoleIds` | Request/reply | `routes/panel.ts` |
| POST `/v1/internal/ticket/close` | Force-close an open ticket from the dashboard (`guildId`, `ticketId`, `userId`, optional `reason`) | Request/reply | `routes/ticket.ts` |
| POST `/v1/internal/bot-admin` | Operator controls: `nodes-status`, `node-reconnect`, `node-disconnect`, `emojis-list`, `emojis-sync`, `reload-stores` | Request/reply | `routes/bot-admin.ts` |
| GET, POST, DELETE `/v1/internal/incident-notice` | Outage notice. POST body: `message` (max 200 characters, one line) and `expiresInMinutes` (required, 1 to 10080); it overwrites the previous notice. Writes the signed JSON to Redis key `sirubot:incident-notice` with TTL = expiry, and the bot reads it with a 30-second cache. 503 without Redis (the in-memory fallback cannot reach the bot) | Redis key | `routes/incident-notice.ts` |

### AI

| Route | Description | Notes | File |
|---|---|---|---|
| POST `/v1/ai/custom-command-draft` | Draft a custom command spec from natural language | 503 when the provider is not configured, 502 when it fails | `routes/ai.ts` |
| POST `/v1/ai/custom-command-refine` | Revise a spec from the current spec, an instruction and recent turns | 503 when the provider is not configured, 502 when it fails | `routes/ai.ts` |

### Proxies to notifier and storage

| Route | Description | File |
|---|---|---|
| GET, POST `/v1/guilds/:guildId/social/subscriptions` | List and create social alert subscriptions (notifier) | `routes/social.ts` |
| PATCH, DELETE `/v1/guilds/:guildId/social/subscriptions/:id` | Update and delete a subscription (notifier) | `routes/social.ts` |
| POST `/v1/social/youtube/resolve`, POST `/v1/social/twitch/resolve` | Resolve a channel identifier (notifier) | `routes/social.ts` |
| POST `/v1/social/chzzk/profile`, GET `/v1/social/chzzk/search` | Chzzk profile lookup and search (notifier) | `routes/social.ts` |
| PUT, GET `/v1/storage/transcripts/*` | Upload and download ticket transcripts in the private bucket, encrypted at rest with `DATA_ENCRYPTION_KEY`. The key must match `{guildId}/{ticketId}.json.gz`; upload limit 16 MB | `routes/storage.ts` |
| DELETE `/v1/guilds/:guildId/data` | Purge all data of a guild: storage files, social subscriptions (via notifier) and DB rows | `routes/data-retention.ts` |

## Error mapping

Every relay to the bot uses the same mapping (`routes/common.ts`):

| Reason | HTTP | `error` code |
|---|---|---|
| `redis_unavailable` | 503 | `redis_unavailable` |
| `timeout` (the bot did not answer, or no bot owns the guild) | 502 | `bot_timeout` |
| `bot_error` (the bot rejected the request) | 400 | The bot's rejection code, passed through |

All relay routes (including `guild-data`) share `replyBotRelayFailure` (`routes/common.ts`), so `bot_error` maps to `400` alongside `503` and `502`.

## Schedulers

- **Horoscope**: daily at 06:50 KST (`OHAASA_REFRESH_AT`, default in `config/env.ts`; scheduler in `services/ohaasaScheduler.ts`). When the upstream is down, `GET /v1/ohaasa` serves the last good result (`routes/ohaasa.ts`). Every complete ranking (12 signs, each rank once) is also stored in `OhaasaRank` (`services/ohaasaHistory.ts`); on start the scheduler backfills the days still in the Redis cache.
- **Memory tidy**: runs only with `DATABASE_URL`, a configured translation provider and `MEMORY_TIDY_ENABLED` (default true). Defaults are daily at 00:00 Korea time (`MEMORY_TIDY_AT`) with a batch of 40 (`MEMORY_TIDY_BATCH_SIZE`) (`services/memoryTidy.ts`, `config/env.ts`).
- **ISRC enrichment**: every 10 minutes when `DATABASE_URL` is set and `ISRC_ENRICH_ENABLED` is not `false`. Each run looks up `ISRC_ENRICH_BATCH` tracks (default 25) without an ISRC on Deezer and MusicBrainz (`packages/isrc`), needs no keys, and merges chart recordings that share an ISRC (`services/isrcEnricher.ts`, `services/recordingMerge.ts`). `MUSICBRAINZ_USER_AGENT` is optional and must not carry personal contact details.
- **Data retention**: daily at 04:00 KST (`DATA_RETENTION_AT`, default in `config/env.ts`; `services/dataRetention.ts`) when `DATABASE_URL` is configured. Purges data for guilds the bot left 30+ days ago (storage files, notifier social subscriptions, and DB rows) and deletes idle `ChannelChatHistory` rows older than 90 days, `SecurityIncident` rows older than 7 days and expired `VerifySession` rows. It also prunes `SocialEventLog` rows delivered 30+ days ago and finished (`done`/`failed`) `ScheduledJob` rows older than 30 days, 5,000 rows per batch. One run at a time holds the `sirubot:data-retention:lock` Redis lock.
