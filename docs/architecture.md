# SiruBOT Architecture

> **As of**: 2026-12-25 · Verified by reading the source files cited in each section.
> Code wins. Citations give file paths only, never line numbers (they drift as soon as code changes).
> Each app is an independent process; they talk only through the "shared contracts" below (Redis channels, HTTP auth, WS protocol).

---

## Contents

1. [Overview](#1-overview)
2. [System context](#2-system-context)
3. [Monorepo dependencies](#3-monorepo-dependencies)
4. [Apps — bot / data-api / dashboard / shardmanager / storage / notifier / crawler](#4-apps)
5. [Shared contracts — WS protocol · Redis channel map · auth](#5-shared-contracts)
6. [Runtime flows](#6-runtime-flows)
7. [Bot boot and shutdown](#7-bot-boot-and-shutdown)
8. [Persistence](#8-persistence)
9. [Build, deploy, CI](#9-build-deploy-ci)
10. [Environment variables](#10-environment-variables)

---

## 1. Overview

SiruBOT is an all-in-one Discord bot for Korean communities (music, AI chat, server management): one monorepo with 6 independent process apps and 6 shared packages. Workspaces are `apps/*` and `packages/*` (`package.json`), orchestrated by Turborepo (`turbo.json`), on Node ≥ 22 and Yarn 4 (Corepack).

| Kind | Target | One-line definition | Runtime |
|---|---|---|---|
| App | `apps/bot` | Discord gateway, slash commands, Lavalink audio, AI chat, TTS, tickets, emoji maker, flight tracker | Sapphire (discord.js) + lavalink-client |
| App | `apps/dashboard` | Guild management web dashboard (player, settings, stats, social alerts, tickets, operator panel) | Next.js 16.4 App Router + React 19 |
| App | `apps/data-api` | Gateway: external provider cache, Redis hubs, image rendering (Takumi), LLM batch jobs, ISRC enrichment, notifier/storage proxy | Fastify 5 (port 3002) |
| App | `apps/shardmanager` | Shard assignment and health aggregation WS server for bot processes | Fastify 5 + @fastify/websocket (port 3001) |
| App | `apps/storage` | Object storage — authenticated upload, public GET (Discord embed assets), private bucket (ticket transcripts) | Fastify 5 (port 3003) |
| App | `apps/notifier` | Social alerts — YouTube (WebSub + RSS), Twitch (EventSub), Chzzk (polling) → Discord webhooks | Fastify 5 (port 3004) |
| App | `apps/crawler` | Everything read from other people's sites: Melon, Genie and Apple Music charts, YouTube captions, chapters and suggestions, lyrics providers, FlightStats, the raw horoscope | Fastify 5 (port 3005) |
| Package | `packages/prisma` | PostgreSQL schema + Prisma client (36 models) | Prisma 7 + PrismaPg |
| Package | `packages/cards` | Runtime-independent Takumi card nodes (tokens, artwork helpers, `greetingCard`) shared by data-api (PNG / animated WebP) and the dashboard (PNG preview via `@takumi-rs/wasm`). Root export has no node-only imports | Takumi nodes |
| Package | `packages/isrc` | ISRC lookup for a track (Deezer, MusicBrainz). Pure module: no env reads, `fetch` injected; data-api owns scheduling | fetch |
| Package | `packages/shardclient` | WS client for shardmanager (retry and backoff built in) | ws |
| Package | `packages/utils` | Redis channel constants, signed envelopes, zod contracts, shared utilities | zod |
| Package | `packages/app-kit` | Shared auth hooks, env validation, logger, error handler, circuit breaker, in-flight dedup and semaphore for the Fastify apps | Fastify |

Default ports come from each app's `PORT` default in `config/env.ts` (dashboard 3000 is the Next default).

---

## 2. System context

```mermaid
graph LR
    subgraph EXT["Outside world"]
        users["Discord users"]
        providers["External APIs<br/>weather · delivery<br/>SponsorBlock · embed metadata<br/>Deezer · MusicBrainz (ISRC)"]
        social["Social platforms<br/>YouTube · Twitch · Chzzk"]
        llm["OpenAI-compatible LLM"]
        side["Side servers<br/>siru-tts · siru_moji · SearXNG"]
    end

    subgraph DIS["Discord · audio"]
        gw["Discord API · gateway"]
        lavalink["Lavalink audio nodes"]
    end

    subgraph INFRA["Infrastructure"]
        pg[("PostgreSQL")]
        redis[("Redis")]
    end

    subgraph APPS["SiruBOT processes"]
        bot["apps/bot"]
        dataapi["apps/data-api :3002"]
        dashboard["apps/dashboard :3000"]
        sm["apps/shardmanager :3001"]
        storage["apps/storage :3003"]
        notifier["apps/notifier :3004"]
    end

    users <-->|"commands · voice"| gw
    users -->|"browser"| dashboard
    gw <--> bot
    gw -->|"embed image fetch (public URL)"| storage
    bot <-->|"lavalink-client"| lavalink
    bot <-->|"WS identify/heartbeat"| sm
    bot <--> redis
    bot --> pg
    bot -->|"HTTP + shared key"| dataapi
    bot -->|"AI chat"| llm
    bot --> side
    dashboard --> pg
    dashboard -->|"HTTP + shared key"| dataapi
    dashboard -->|"REST + key"| sm
    dashboard -->|"asset upload/delete + key"| storage
    dashboard -->|"user OAuth"| gw
    dataapi <--> redis
    dataapi --> pg
    dataapi -->|"REST search proxy"| lavalink
    dataapi --> providers
    dataapi -->|"translation · memory tidy · command drafts"| llm
    dataapi -->|"social subscription proxy"| notifier
    dataapi -->|"private bucket proxy"| storage
    notifier <--> redis
    notifier --> pg
    notifier <-->|"WebSub · EventSub · polling"| social
    notifier -->|"webhook delivery"| gw
```

Boundary rules:

- **Reading other people's sites belongs to crawler; our own data, the bot relay, LLM and rendering stay in data-api.** crawler reads the charts, YouTube captions, chapters and suggestions, the lyrics providers, FlightStats and the raw horoscope. data-api keeps weather, delivery tracking, SponsorBlock, embed metadata, Lavalink search, ISRC lookups (`packages/isrc`) and LLM batch jobs (horoscope translation, memory tidy, custom-command drafts); for lyrics and the horoscope it calls crawler and keeps the Redis cache, translation and history. The bot calls crawler directly for charts, chapters, suggestions and flight status (`apps/bot/src/services/crawlerClient.ts`). The bot has no local fallback: without `DATA_API_URL`, `dataApiClient.gatewayGet` fails immediately (`apps/bot/src/services/dataApiClient.ts`). Exceptions the bot calls directly: the AI chat LLM (`features/ai-chat/chatConfig.ts`; the emoji maker reuses the same LLM settings to translate prompts and read attached images, `features/emoji-maker/emojiMakerConfig.ts`), the TTS server (siru-tts), the emoji generator (siru_moji, `features/emoji-maker/application/mojiClient.ts`), and web search (SearXNG with a DuckDuckGo fallback). The full list is `./3rdparty.md` §3.
- **The dashboard never talks to the bot directly.** It reads and writes the DB via Prisma. Anything needing the bot's cache or bot token (channel/role lists, player control, JTC, bot profile, operator control) goes through data-api's Redis request/reply hubs (§6.2). The user OAuth token is only for user-scope calls: `users/@me/guilds`, token refresh, and guild metadata for the greeting preview.
- **data-api, storage, notifier, and crawler refuse to start without an auth key (fail-closed).** Exempt routes: data-api `/api/health` and the static `/dashboard` shell (the page itself calls `/v1/status` with a user-supplied key); storage `/health` and public GETs (`ticket-transcripts/` is always rejected on public GET); notifier `/health` and platform callbacks (`/pubsub/youtube`, `/eventsub/twitch`, each signature-verified).
- **Production key strength & separation.** In `NODE_ENV=production`, `assertStrongKey` (`packages/app-kit/src/auth.ts`) and `resolveRedisSigning` (`packages/utils/src/redisEnvelope.ts`) enforce non-placeholder keys of 32+ characters, `assertPrivateDataKey` (`packages/utils/src/privateData.ts`) enforces `DATA_ENCRYPTION_KEY` (32+ chars and distinct from auth keys), and `assertTokenEncryptionKey` (`apps/dashboard/src/lib/token-store.ts`) enforces `TOKEN_ENCRYPTION_KEY` (32+ chars and distinct from `AUTH_SECRET`).
- **Redis messages are signed.** bot, data-api, and notifier wrap them in an HMAC envelope keyed by `REDIS_AUTH_KEY ?? AUTH_KEY` (`packages/utils/src/redisEnvelope.ts`). A side with a key drops unsigned messages, so keys must match across deploys. The v2 envelope also signs the channel and the time to stop replays; `REDIS_ENVELOPE_MODE` moves a running deployment from v1 to v2 (steps in `./runbook-production.md`).

---

## 3. Monorepo dependencies

```mermaid
graph BT
    prisma["@sirubot/prisma"]
    sc["@sirubot/shardclient"]
    utils["@sirubot/utils"]
    ak["@sirubot/app-kit"]
    isrc["@sirubot/isrc"]
    cards["@sirubot/cards"]
    bot["@sirubot/bot"]
    da["@sirubot/data-api"]
    dash["@sirubot/dashboard"]
    sm["@sirubot/shardmanager"]
    storage["@sirubot/storage"]
    notifier["@sirubot/notifier"]

    bot --> prisma
    bot --> sc
    bot --> utils
    da --> prisma
    da --> utils
    da --> ak
    da --> isrc
    da --> cards
    isrc --> utils
    cards --> utils
    dash --> prisma
    dash --> utils
    dash --> cards
    sm --> sc
    sm --> utils
    sm --> ak
    storage --> utils
    storage --> ak
    notifier --> prisma
    notifier --> utils
    notifier --> ak
```

Source: `@sirubot/*` dependencies in each app's `package.json`. shardmanager depends on shardclient to share the WS contract types (ops/payloads) (`packages/shardclient/src/client.ts`). The dashboard imports utils through subpaths only, because of the client bundle (`apps/dashboard/eslint.config.mjs`).

---

## 4. Apps

### 4.1 apps/bot

**Boot chain**: `src/index.ts` → `setup()` (`.env`, Sentry; `core/setup.ts`) → `main()` (`core/bootstrap.ts`, a short step list). The steps live in `core/{shardIdentity,botClient,healthServer,lavalinkSetup,shutdown,redisSubscribers,pieceRoots}.ts`; assembly methods live in `core/botApplication.ts`.

**Config**: bot env values are parsed once into a typed Config in `lib/config.ts` (`loadConfig`, `getConfig()`); `process.env` is read nowhere else (`core/environment.ts` only loads `.env`). `features/*/application/` receives values through deps (for example `emptyGraceMs` for temp voice), and tests pass a Config (`makeTestConfig` in `lib/config.testing.ts`, `setConfigForTesting`).

**Shard identify** (`core/shardIdentity.ts`):

| Mode | Behavior |
|---|---|
| Dev (`NODE_ENV != production`) | Standalone, `shards: [0]` |
| Production | Exits immediately without `SHARD_MANAGER_URL` or `AUTH_KEY`. Gets shards from `ShardClient.identify()`; on `NoShardsAvailableError` retries forever at the retry interval (rolling updates) |

**Assembly order** (`core/bootstrap.ts`): `setupStore()` for each root in `PIECE_ROOTS` (`core/pieceRoots.ts`: `features/music/discord`, `discord` (src/discord), then the `features/*/discord` roots) → `setupDatabase()` (PrismaPg) → `setupServices()` → `setupRedis()` (on failure **keeps booting memory-only**; queue and sessions become volatile) → `startRedisSubscribers()` over `container.redisSubscribers`, which holds one shared Redis subscription for all responders and event listeners (start never throws; it reconnects with backoff) → Discord login → `setupLavalink()` (`parseLavalinkHosts` → `setupAudio()` → register `LavalinkHandler` + connect nodes) → health server.

**Code layout**: `discord/` (the bot-wide shell, formerly `modules/general`) holds the shared Sapphire pieces. Feature folders `features/<name>/` (`ai-chat`, `birthday`, `bot-profile`, `counting`, `custom-commands`, `dashboard-bridge`, `debug-report`, `embed-fix`, `emoji-maker`, `flight`, `games`, `giveaway`, `greeting`, `role-panels`, `scheduled-messages`, `security`, `starboard`, `temp-voice`, `tickets`, `tts`, `usage-metrics`, `user-data`, plus `music` with the application layer, the Lavalink layer and the web player responder) each have `index.ts` (public surface), `application/` (use cases, no Sapphire/views/config; collaborators arrive through a `deps` object and rendering goes through ports implemented in `discord/`), `discord/{commands,listeners,interaction-handlers,views}` and, where needed, `inbound/` (Redis responders and event listeners). Other code imports a feature only through its `index.ts`. Import rules and the Sapphire piece inventory are guarded by `src/architecture.test.ts` and `core/pieceInventory.test.ts` (allowlists may only shrink). The import rules in `src/architecture.test.ts` are: no runtime cycles beyond `ALLOWED_CYCLES`; `services/` and `lib/` reach `src/discord/` only through their allowlists; `src/discord/` reaches `core/` only through `ALLOWED_DISCORD_TO_CORE`; a feature's `application/` imports no Sapphire, views or Sapphire pieces (`APPLICATION_LAYER_DEBT`), and no `src/discord/` at all (`ALLOWED_APPLICATION_TO_DISCORD`, empty); other `features/` files import `src/discord/` only for the edges in `ALLOWED_FEATURE_TO_DISCORD` (empty); a feature's `application/` imports `services/guildSettings/` only for the edges in `ALLOWED_APPLICATION_TO_GUILD_SETTINGS` (empty — settings reach it through ports); and cross-feature imports go through `index.ts`. Each allowlist fails on new edges and on entries whose edge no longer exists.

Discord objects in services and application code are passed as narrow port types rather than whole discord.js objects. Shared ones live in `lib/discordPorts.ts` (`MemberPermissionPort`, built from a real member by `memberPermissionPort()`). Others are interfaces next to their service, such as `ActorMemberSource` in `features/music/application/actor.ts`, `TranscriptChannelPort` in `features/tickets/application/ticketTranscript.ts` and `CustomCommandGuildSource` in `features/custom-commands/application/context.ts`. Discord objects still structurally satisfy these, and the adapter (a piece, responder or `botApplication.ts`) passes them in. Services that drive Discord (creating channels, sending messages, setting presence) keep the discord.js types, because the port would only restate the client.

**Music application layer** (`features/music/application/{actor,access,control}.ts`, exposed as `container.music`): `setVolume`, `pause`, `resume`, `setRepeat`, `seek`, `stop`, `skipNow`, `previous`. Slash commands, controller buttons, the dashboard web player responder and AI tools are adapters over it, under one policy in `access.ts`: same voice channel as the bot plus "DJ role or alone"; Administrator, ManageGuild and DJ-role holders (`hasRemoteControl`) are exempt from both and may control from outside voice. Adding tracks follows `canAddTracks` (same voice channel for anyone; remote controllers from anywhere while the bot is in a channel), and the dashboard's `canPlay`/`canControl` flags are computed with the same functions. Vote-skip (`/건너뛰기`) is its own use case, `createVoteSkip` in `features/music/application/voteSkip.ts` (`container.voteSkip`: `request`, `castVote`, `closeVote`): it decides immediate skips (forced with DJ rights, skip-to, requester's own track, bot or related track, alone in the channel) or opens a vote, keeps the open votes in the instance, and performs the skip through `container.music.skipApproved` (the same mixer skip as `skipNow`, without a second access check). Discord only renders the vote message in `features/music/discord/managers/voteSkip.ts`. Adding tracks is its own use case, `createMusicPlay` in `features/music/application/play.ts` (`container.musicPlay`: `search`, `preview`, `play`, `enqueue`, `startPlayback`); `/재생`, the song search form, the command channel, AI `music_play` and the web player call it, and `AudioService` keeps only the playback mechanics. Use cases throw `AppError` (`lib/appError.ts`); `lib/errorPresenter.ts` renders it in both central error listeners. The music volume limit is shared with the dashboard via `@sirubot/utils/playerLimits`. Guild-setting enums, numeric ranges and defaults that both the bot and the dashboard use live in `packages/utils/src/guildSettingsContract.ts` (`@sirubot/utils/guildSettingsContract`); the dashboard zod schema builds on them. The voice-context `canPlay` flag is required in `packages/utils/src/playerWeb.ts`.

**Service inventory** (`src/services/` unless a feature path is shown; container assignment in `BotApplication.setupServices`, `core/botApplication.ts`):

| Group | Services | Role |
|---|---|---|
| Domain | `guildService` (+ split stores in `guildSettings/`) `trackService` `playlistService` `audioService` `mixerService` `features/temp-voice/application/tempVoiceService` `features/tickets/application/ticketService` `features/role-panels/application/rolePanelService` | Guild settings cache (60 s TTL), tracks/playlists, audio, mixer (AutoMix), temp voice channels (JTC), tickets, role panels |
| AI | `features/ai-chat/application/` (`aiChatService` + `aiChat/` agent loop, summarizer, token budget, memory promotion; `aiTools/`; `aiMemoryService`) | Mention-triggered AI chat (`features/ai-chat/discord/listeners/mentionReply.ts`), tool calls, long-term memory |
| Voice | `features/tts/application/` (`ttsService` `ttsUserSettings` `ttsPronunciation` `chatTts`) | siru-tts synthesis, per-user voice settings, per-guild pronunciation dictionary, read-aloud of chat |
| Emoji maker (`container.emojiMaker`) | `features/emoji-maker/application/` (`emojiMaker` + `mojiClient` `promptTranslator` `imageReader` `emojiName`) | `/이모지만들기`: translate the description (or read an attached image with the vision model, refusing NSFW), draw pixel art on siru_moji with progress updates, then register it as a guild emoji (`features/emoji-maker/discord/emojiRegistration.ts`) |
| Debug codes (`container.debugReports`) | `features/debug-report/application/` (`debugReports` + `debugReport` `debugSections`) | `/디버그`: snapshot playback, filters, permissions, settings and connections into Redis for 7 days under a `DBG-` code (one per minute per user and server, ten per day per user, no user ID in the snapshot; `/개인정보` clears the per-user count). Bot owners open it from `/개발` → 디버그 코드 열기 (`discord/interaction-handlers/debugCodeForm.ts`) |
| Playback helpers | `sponsorBlockService` `playlistPlayback` `trackData` | SponsorBlock segment skipping (via data-api), playlist playback |
| Playlist import | `playlistImport` (`features/music/application/playlistImport.ts`) | Copies a public YouTube playlist or Spotify playlist/album into a user's playlist. `/플레이리스트` and the dashboard both use it (§6.2) |
| Redis responders and listeners (one shared subscription in `container.redisSubscribers`) | Built with `createRedisResponder` / `createGlobalRedisResponder` / `createRedisEventListener` (`lib/redisResponder.ts`) and published through `RedisPublisher` (`lib/redisPublisher.ts`). Handlers: `features/dashboard-bridge/inbound/{guildData,botAdmin,socialWebhook,panelPost,guildSettingsInvalidation}.ts`, `features/bot-profile/inbound/botProfile.ts`, `features/music/inbound/{playerWeb,playlistImport}.ts`, `features/temp-voice/inbound/jtcSetup.ts`, `features/security/inbound/securityRequest.ts`, `features/role-panels/inbound/{roleValidation,rolePanelPost}.ts`, `features/tickets/inbound/ticketPanelPost.ts`, `features/greeting/inbound/memberGreetingSend.ts`. State owners stay in `features/bot-profile/application/botProfileService.ts` and `features/greeting/application/memberGreetingService.ts` (built with deps in `setupServices`) | Answer hub requests or consume broadcasts (§5.2) |

Services are built by `BotApplication.setupServices` with explicit `deps` (db, `AppLogger`, narrow service types, config values, lazy getters for `redisStore`, `client`, `audio`, `playerNotifier` and for services that reference each other such as `mixerService`) and stay reachable as `container.<name>`. They never import `container` (guarded by `SERVICES_CONTAINER_ALLOWED` in `architecture.test.ts`, which is empty). The audio playback services (`features/music/application/{audioService,mixerService,sponsorBlockService,playlistPlayback}.ts` and `features/music/application/playbackReporter.ts`) are wired the same way and exposed as `container.audioService`, `container.mixerService`, `container.sponsorBlockService`, `container.playbackReporter` and `container.playlistPlayback`. They take config values as plain deps (`mixerService` gets `callTimeoutMs`), and `sponsorBlockService` takes a `messages` render port implemented in `features/music/discord/playbackMessages.ts`. The Lavalink layer (`features/music/lavalink/`) does not read `container` either: its handlers, `PlayerNotifier`, the Redis stores and the player-state publisher take a `LavalinkDeps` object (`features/music/lavalink/deps.ts`) that `setupServices` builds once as `container.lavalink`. Values created later in boot (`audio`, `client`, `redisStore`, `playerNotifier`, `shardInfo`) are getters; the publish tracker (`playerStatePublishTracker`) and the in-flight related-track guard (`relatedFetchInFlight`) are instances owned by that deps object, not module-scope state. Helpers that touch services take `deps` as their first argument. The application services that call those helpers (`mixerService`, `audioService`, `sponsorBlockService`) receive the same object as `lavalink`, and the SponsorBlock outro arm gets `handleMixerNeedNext` injected instead of a dynamic `import()`. `LAVALINK_CONTAINER_ALLOWED` in `architecture.test.ts` is empty. The mixer REST types and `MixerRequestError` live in `features/music/lavalink/mixerProtocol.ts`, so `mixerService` and the mixer handlers do not import each other; the vote-skip use case (`features/music/application/voteSkip.ts`) is wired in `BotApplication.setupVoteSkip` and exposed as `container.voteSkip`; the music Sapphire pieces and Lavalink handlers call them through `container`. Logger-dependent data-api calls live in `container.dataApi` (`createDataApiClient`), the channel webhook cache in `container.webhookRelay`, the AI chat entry points in `container.aiChat` (`createAiChat`) and the AI tool registry comes from `createAiTools(deps)` (`features/ai-chat/application/aiTools/index.ts`). The AI music tools reach the music feature only through the `MusicToolPort` type (`features/music/application/musicToolPort.ts`), which `createMusicToolPort` (`features/music/discord/musicToolPort.ts`) implements and `setupServices` passes in as `musicPort`.
| Integrations | `dataApiClient` `playbackReporter` `webhookRelay` `appEmojiManager` | data-api HTTP client (horoscope, storage upload), playback event reports, webhook relay, app emojis (the shard 0 process uploads the PNGs and GIFs in `resources/emoji_replacement` that are not registered yet when it becomes ready; a changed picture needs a re-upload, `./runbook-production.md`) |
| Single-owner features (`container.botProfileService`, `container.countingState`) | `features/bot-profile/application/botProfileService` `features/counting/application/countingState` `features/embed-fix/application/embedFixGateway` `features/user-data/application/userDataService` | Bot nickname/avatar apply and state publish, counting game state (Redis write-behind), embed metadata gateway (takes `logger`, `baseUrl` and `authHeaders` through deps, so it stays out of `getConfig()`), `/개인정보` view and delete (`features/user-data/discord/commands/privacy.ts`) |
| Feature (`container.customCommandStore`, `container.customSlashRegistry`) | `features/custom-commands/application/{store,interpreter,slashRegistry}` + `features/custom-commands/discord/listeners/{customCommandPrefix,customCommandSlash}.ts` | Custom commands. Spec contract in `packages/utils/src/customCommand.ts`; spec is zod-revalidated before running. `prefix` method = "prefix+name" trigger (`!도움말` reserved); `slash` method = guild command, ID-based incremental sync |

**Audio event path**: the bot publishes snapshots on `sirubot:player:{guildId}`; data-api `playerHub`, the only subscriber, relays them to the dashboard over SSE (§6.1). Lavalink session restore lives in `features/music/lavalink/handlers/sessionRestore.ts`. Queue list view state (page, selected index) is carried in custom IDs (`features/music/discord/utils/queueViewId.ts`, handler `features/music/discord/interaction-handlers/queueViewButton.ts`), not on the player.

**Player card** (`features/music/discord/views/controller.ts`, sent and edited only by `PlayerNotifier`): the same view draws two shapes.

| | Pinned panel (`Guild.panelChannelId`) | Normal card (the channel the song was started from) |
|---|---|---|
| Buttons | Playback row and sound row under the lyrics, then the 더 보기 menu and a menu that opens one queued track (`interaction-handlers/queuePickMenu.ts`) | One row; its last button, 더 보기, opens a private button screen (`views/playerMenu.ts`) |
| Up next | 5 tracks a page with the 대기열 button beside them. The page buttons and a page number form turn the page for everyone (`CustomPlayer.panelQueuePage`); a new track goes back to page 1 | 3 tracks with the 대기열 button beside them |
| Chapters | Select menu under the sound row | Select menu under the button row |
| Last row | Page buttons (from 6 tracks), a button with the Lavalink node name that opens a private status screen with graphs (`views/voiceServer.ts`; samples from `VoiceServerHistory`, one a minute for 2 hours, in memory), and the dashboard link | None |
| Live lyrics | On when the server setting `Guild.panelLyrics` is on | Off until a listener turns them on in 더 보기 (`CustomPlayer.cardLyrics`), then on until the player ends |

- **Song and artist names** come from the first source that has them: the ISRC-verified `Recording` names (`CustomPlayer.verifiedNames`, returned by `TrackService.recordPlay` once the track has started), then `splitNames` (`@sirubot/utils/trackNames`, also used by data-api to look up lyrics). `splitNames` changes YouTube tracks only: it collects every way to split the video title (quotes, `-`, `/`, `|`, the channel name at either end), scores each by the pattern it came from and by how well the artist matches the channel, and takes the best. When nothing fits, the cleaned title stays and the channel is the artist, except for subtitle, label and broadcast channels (`AGGREGATOR`, `SUBTITLED` in `trackNamesLexicon.ts`), where the artist line is left out. Videos over 20 minutes and live streams (`isLongVideo`) are not split: the card shows the original title, cut at a wider width than other titles and ending in `...`. Only the card uses these names; the queue, search and playlist screens show the original title.
- **Requester**: the Lavalink server does not send it back, so `CustomPlayer.requesters` (`lavalink/player/requesterMemory.ts`) remembers who added each track and `buildServerTrack` (`lavalink/requester.ts`) restores it. An unknown requester stays empty instead of becoming the bot.
- The voice channel name is a link, not a mention.

**Custom IDs**: every button, select menu and modal ID in the bot is declared once with `defineCustomId` (`lib/customId.ts`) next to its owner (`features/music/discord/customIds.ts`, `discord/customIds.ts`, `features/*/discord/customIds.ts`, `lib/confirmationId.ts`). The format is `{namespace}:v{version}:{action}[:{field}...]` with typed fields that cannot contain the delimiter. Views call `encode`, interaction handlers call `decode` in `parse()` and return `none()` for anything the declaration does not recognise, so IDs from messages posted before a format change simply stop working. Worst-case length is checked against Discord's 100-character limit when the declaration is created, and `lib/customId.namespaces.test.ts` asserts that namespaces are unique.

### 4.2 apps/data-api

**Assembly order** (`src/server.ts`):

1. Connect the shared-cache Redis + **start 12 hubs** from one array in `server.ts`: `playerHub`, `botProfileHub`, `memberGreetingHub`, `guildDataHub`, `playerWebHub`, `playlistImportHub`, `jtcSetupHub`, `securityHub`, `botAdminHub`, `panelHub`, `giveawayHub`, `ticketHub`
2. Preload the Takumi card renderer and fonts (`getCardRenderer()` in `renderers/shared/takumiKit.tsx`)
3. Two OpenAI-compatible providers — translation (`TRANSLATION_MODEL`; without it, raw horoscopes are served) and custom-command drafts (`CUSTOM_COMMAND_DRAFT_MODEL ?? TRANSLATION_MODEL`)
4. Shared error handler (`app-kit`) → auth hook → route registration (Lavalink REST, notifier, and storage addresses/keys injected)
5. Start the horoscope scheduler (`services/ohaasaScheduler.ts`)
6. Connect DB + nightly memory-tidy scheduler (`MEMORY_TIDY_*`; only with DB and a provider)
7. ISRC enrichment scheduler (`services/isrcEnricher.ts`, every 10 minutes; only with DB and `ISRC_ENRICH_ENABLED` not `false`). It looks up tracks without an ISRC through `@sirubot/isrc` and merges chart recordings that share one (`services/recordingMerge.ts`)
8. Data retention scheduler (`services/dataRetention.ts`, daily at `DATA_RETENTION_AT`; purges left guilds after 30 days and idle channel chat histories after 90 days and security incidents after 7 days when DB is available)

Shutdown: stop the four schedulers → stop the 11 hubs → cache Redis → DB → Fastify.

**Layers**:

```mermaid
graph TB
    R1["routes/<br/>index · cache-providers · ohaasa · embed-fix · render · ai · tts<br/>player · guild-data · panel · giveaway · ticket · social · storage · data-retention · bot-admin · incident-notice · dashboard"] --> P["providers/<br/>weather · delivery · sponsorblock<br/>lavalinkSearch · embedFix · translate · crawlerClient"]
    R1 --> S["services/<br/>11 hubs · ohaasaScheduler · memoryTidy · isrcEnricher · dataRetention<br/>recordingMerge · playbackStore · wrapped · db"]
    R1 --> RD["renderers/ (TSX, one folder per card)<br/>profile · now-playing · wrapped · ohaasa · weather · greeting · flight"]
    P --> U["utils/<br/>cache · breaker · metrics · hubCorrelate · requestReplyHub"]
    S --> U
```

**Bot relay failure mapping** (`routes/common.ts` `replyBotRelayFailure`; shared by guild-data, player-web, playlist-import, jtc-setup, bot-admin, panel):

| Reason | HTTP | Meaning |
|---|---|---|
| `redis_unavailable` | 503 | Redis not connected |
| `timeout` | 502 | No bot owns the guild, or it didn't answer |
| `bot_error` | 400 | Validation rejection or error returned by the bot |

**Endpoints** (route files in `src/routes/`, registered in `routes/index.ts`):

| Endpoint | Description | Cache TTL |
|---|---|---|
| `GET /api/health` | Health check (unauthenticated) | — |
| `GET /dashboard` · `GET /v1/status` | Built-in monitoring shell (`GET /dashboard` HTML is auth-exempt; the page prompts for the key to poll `GET /v1/status` metrics) | — |
| `GET /v1/ohaasa` · `GET /v1/ohaasa/history` | Ohaasa horoscope (raw from crawler) + LLM Korean translation · daily rank history from `OhaasaRank` | 7 days (prefilled by scheduler) · none |
| `GET /v1/lyrics` | Lyrics found by crawler + background Korean translation | 1 year synced, 1 day plain, 6 h negative, 15 min when a provider was down |
| `GET /v1/weather` | Geocoding + forecast + air quality (Open-Meteo) | 15 min |
| `GET /v1/delivery/track` · `/carriers` | Parcel tracking (tracker.delivery) | 5 min |
| `GET /v1/youtube/search` | YouTube search through Lavalink REST | not cached |
| `GET /v1/tts/voices` | siru_tts voice catalog proxy | 5 min, in memory |
| `GET /v1/sponsorblock/segments` | SponsorBlock skip segments | 24 h, empty result 1 h, positive stale copy 7 days |
| `POST /v1/embed-fix/metadata` | Social link embed-fix metadata (+ auto translation) | constants in `providers/embedFix.ts` |
| `POST /v1/image/{profile,member-card,nowplaying,ohaasa,ohaasa/top,weather,wrapped,flight}` · `POST /v1/image/member-card/{background,layer-image}` | Card rendering (all cards render with Takumi; PNG, or animated WebP for `member-card` when layers are animated or background is an animated GIF; no fallback renderer) · greeting upload normalization | — |
| `POST /v1/ai/custom-command-{draft,refine}` | Custom command draft/refine (503 without a key) | — |
| `POST /v1/playback/events` | Collect shard playback events (`services/playbackStore.ts`) | — |
| `GET /v1/player/:guildId` (+ `/stream` SSE, `/voice-context`) · `POST /v1/internal/player/{search,play,play-playlist,play-chart,control}` · `GET`/`POST`/`DELETE /v1/internal/player/(?:guildId/)filter-presets` | Web player and custom EQ presets | — |
| `GET /v1/guilds/:guildId/{channels,roles,members}` | Guild data from the bot's cache | — |
| `POST /v1/internal/{guild-settings/invalidate,jtc/setup,security,bot-profile/set,greeting/send,bot-admin,panel/post,role-panel/validate-roles,giveaway/manage,ticket/close}` · `GET /v1/bot-profile/:guildId` · `GET /v1/greeting/state/:guildId` · `GET`/`POST`/`DELETE /v1/internal/incident-notice` · `DELETE /v1/guilds/:guildId/data` | Dashboard → bot relays, broadcasts, outage notice, and guild data retention purge | — |
| `/v1/guilds/:guildId/social/subscriptions` (CRUD) · `/v1/social/{youtube,twitch}/resolve` · `/v1/social/chzzk/{search,profile}` | notifier proxy | — |
| `PUT`/`GET /v1/storage/transcripts/*` | storage private-bucket proxy (ticket transcripts, encrypted at rest with `DATA_ENCRYPTION_KEY`) | — |

### 4.3 apps/dashboard

Stack (`package.json`): Next.js 16.4 (React 19), next-auth 5 beta (**Discord OAuth**), SWR + zustand, zod (API route validation), Tailwind v4, framer-motion, `@sentry/nextjs`.

**Data access** — browser → (SWR/fetcher) → **Next API route (zod, rate limit, permission check)** → { DB (Prisma directly) | data-api | shardmanager | storage | Discord (user OAuth) }:

```mermaid
graph LR
    br["Browser<br/>SWR · zustand"] --> route["API routes<br/>zod · rate-limit · api-guards"]
    route --> prisma["PostgreSQL<br/>settings · playlists · custom commands · tokens"]
    route --> da["data-api<br/>guild data · player · images · social · operator"]
    route --> sm["shardmanager<br/>shard status"]
    route --> st["storage<br/>guild image assets"]
    route --> oauth["Discord<br/>OAuth · users/@me/guilds"]
```

- **API routes** (`src/app/api/**/route.ts`, 82; grouped with roles in `./api-dashboard.md`):
  - General: `auth/[...nextauth]` · `playlists` (+ `[id]`, `reorder`, `tracks`, `search`) · `favorites` · `tracks` · `ohaasa/history` · `servers` · `shards` (**public**; anonymous requests are limited per client IP, or share one bucket without `CLIENT_IP_HEADER`) · `voice-servers` (+ `history`) · `profile/{birthday,birthday-guilds,tts,tts-voices}` · `data-api` (operator-only generic proxy)
  - Guild (`servers/[id]/`): `settings` `summary` `onboarding` `channels` `roles` `stats` `player` (+ `play`/`play-playlist`/`command`/`favorite`/`filter-presets`/`search`/`voice-context`) `live` (+ `stream` SSE) `lyrics` `greeting` (+ `test`/`status`/`background`/`layer-image`) `jtc/setup` `bot-profile` `ai` (+ `history`) `assets` (+ `[assetId]`) `custom-commands` (+ `[cmdId]`, `draft`, `refine`) `social/*` `security` (+ `status`, `trap`, `gate`) `starboard` `birthday` (+ `optin`) `giveaways` (+ `[giveawayId]`) `scheduled-messages` (+ `settings`, `[seriesId]`) `ticket` (+ `post`, `tickets`, `[ticketId]/transcript`) `role-panels` (+ `[panelId]`, `[panelId]/post`) `tts`
  - Operator (`admin/*`, `DASHBOARD_ADMIN_IDS`, fail-closed): `overview` `usage` `incident-notice` `guilds` (+ `[id]`) `users` (+ `[id]`) `social` (+ `[subId]`) `bot-control`
- **Pages**: home (static landing with 5-minute cached live ISRC top-5 preview tracks in `src/lib/home-top-tracks.ts`), `servers` (+ `[id]`, `[id]/onboarding`), `player/[id]`, `playlists`, `profile`, `shards` (public), `admin`, `track` (public chart by `Recording`, periods `today`/`week`/`month`/`all`, `src/lib/track-chart.ts`), `ohaasa`, `invite` (+ `redirect`, `complete`), `contributors`, `licenses`, `privacy`, `terms`, `design` (+ `dashboard`, `player`, `customcommand`, `messageBuilder`, `welcome`), `embeds/[name]` (link-preview embeds), `login`, `error`.
- **Layout & runtime**: M3 pane layouts (`src/components/layout/list-detail-layout.tsx`, `supporting-pane-layout.tsx`, window classes in `src/lib/breakpoints.ts`), floating mobile glass dock, and `experimental.preloadEntriesOnStart: false` in `apps/dashboard/next.config.ts` so route bundles load on demand instead of inflating startup heap.
- **Client contracts**: data-api (`src/lib/data-api/` — `client.ts`, `player-web.ts`, `jtc.ts`, `guild-members.ts`), shardmanager (`src/lib/shard-api.ts`, `SHARD_MANAGER_AUTH_KEY` with no fallback), storage (`src/lib/storage.ts`, `STORAGE_AUTH_KEY ?? AUTH_KEY`, 15 s timeout). All three send the raw key in `Authorization` (no Bearer). `openDataApiStream` sets no `AbortSignal.timeout` because it's a long-lived SSE connection.
- Library layer (`src/lib/`): `api-handler.ts` (`createGuildApiHandler`, `role: "manage"` permission) · `api-guards.ts` · `rate-limit.ts` · `guild-permissions.ts` · `token-store.ts` (`UserToken` AES-256-GCM with `TOKEN_ENCRYPTION_KEY`, required in production; the session secret only decrypts legacy rows) · `discord-token.ts` · `admin-ids.ts` · `schemas.ts`, and more.

### 4.4 apps/shardmanager

- Fastify + `@fastify/websocket`, shared error handler, auth plugin, routes autoload (`src/server.ts`).
- Core: `ShardRegistry(shardCount, shardsPerProcess)` — the shard ↔ process assignment ledger — and `DiscordNotifier` (webhook) for failure alerts.
- Endpoints: REST `/api/health` · `/api/shards` · `/api/shards/:id`, WS `/ws` (`src/routes/`).
- The auth key is `AUTH_KEY`. The dashboard sends `SHARD_MANAGER_AUTH_KEY`, so the two values must match.
- Startup grace: for `ALLOCATION_GRACE_MS` (default 90 s, never below `SHARD_HANDOVER_MS`) after boot, brand-new shard allocation is deferred (`NoShardsAvailableError` on the client) while re-identify claims of existing shards are still accepted. This keeps a new process from taking shards that bots still in reconnect backoff are about to reclaim after a manager restart. With `REDIS_URL` set, `ShardLedger` (`src/core/shardLedger.ts`) records each assignment in Redis before the bot learns of it, and a restarted manager resumes from that record without the grace: recorded shards stay held for their owner, all others are free.
- Client liveness: `ShardClient` terminates the socket and reconnects when a HEARTBEAT gets no `HEARTBEAT_ACK` within one interval, so a half-open connection can't leave a bot believing it still owns shards the manager already released.
- Graceful stop: registry destroy → last ledger refresh → Fastify close → Redis.

### 4.5 apps/storage

- Fastify 5, no DB — files on a local volume (`STORAGE_DATA_DIR`; in the container `/data` = the `storage-data` volume).
- Auth: refuses to start without `STORAGE_AUTH_KEY ?? AUTH_KEY`. Exempt: `/health` and public object GETs (`src/plugins/auth.ts`). The private bucket (`ticket-transcripts/`) returns `401` on public GET (`GET /files/*` authenticates via `requireAuth` in `routes/objects.ts`).
- `STORAGE_PUBLIC_URL` (required) is the public https address Discord embeds fetch from, and it's **snapshotted into issued URLs** — changing the domain means bulk-rewriting existing asset URLs. The schema only checks URL format.
- Consumers: dashboard `src/lib/storage.ts` (guild image assets; metadata in `GuildAsset`), and the bot's ticket transcripts (`features/tickets/application/ticketTranscript.ts` → via data-api `/v1/storage/*`).

### 4.6 apps/notifier

- Fastify 5 social alert worker — stores subscriptions (DB), receives/polls, and posts Discord webhooks. Wiring in `src/index.ts`, routes in `src/server.ts`.
- Three sources:
  - YouTube: `youtubeScheduler` (WebSub lease renewal + RSS audit polling) + callback `routes/pubsub.ts`. Without `NOTIFIER_PUBLIC_URL` and `YOUTUBE_HUB_SECRET`, only the RSS audit runs.
  - Twitch: `twitchScheduler` compares active sources with Twitch's own subscription list every hour, recreating revoked subscriptions and deleting unused ones, + EventSub callback `routes/eventsub.ts`. Enabled only with client ID/secret, EventSub secret, and public URL all set.
  - Chzzk: `chzzkPoller` (adaptive: 2 min live / 5 min offline). Off when `CHZZK_POLLING_ENABLED=false`.
  - Shared polling skeleton: `services/pollingLoop.ts` (5 consecutive failures → 30 min block).
- Delivery: `services/dispatcher.ts` dedupes (`SocialEventLog`), marks a subscription `FAILED` after 5 consecutive delivery failures, and posts straight to the webhook. Creating the webhook in the target channel when a subscription is added needs the bot token, so it's requested through `services/webhookHub.ts` → Redis `sirubot:social:webhook-create:*` → bot `features/dashboard-bridge/inbound/socialWebhook.ts` (§5.2).
- Stored secrets such as webhook tokens are encrypted by `services/secretStorage.ts` with `DATA_ENCRYPTION_KEY` (required in production). Rows sealed with an older key or with `AUTH_KEY` are re-sealed at startup.
- Optional dependencies: without `DATABASE_URL` the social worker is disabled (`services/db.ts`); without Redis it falls back to process memory (single-replica assumption, `services/redis.ts`).

---

### 4.7 apps/crawler

Reads outside sites. It has no database or Redis, so everything it remembers is in memory and lost on restart. Every route except `GET /health` needs `CRAWLER_AUTH_KEY ?? AUTH_KEY`. Route files are in `src/routes/`, response schemas in `packages/utils/src/crawlerContract.ts` and `charts.ts`.

| Endpoint | Caller | Cache in crawler |
|---|---|---|
| `GET /v1/charts/:id` | bot | Refreshed on a schedule; requests never reach the chart sites |
| `GET /v1/chapters?videoId=&durationMs=` | bot | 12 h, empty result 1 h |
| `GET /v1/youtube/suggestions?q=` | bot | 10 min |
| `POST /v1/flight/status` | bot | 90 s departed, 30 min settled, 5 min missing |
| `GET /v1/lyrics` · `GET /v1/lyrics/providers` | data-api | None; data-api stores the result |
| `GET /v1/ohaasa/raw` | data-api | None; data-api stores the result |
| `GET /v1/status` | operator | Circuit breakers, outbound routes, enabled lyrics providers |

YouTube caption and chapter lookups leave through `OUTBOUND_PROXY_URLS` (`src/utils/proxyPool.ts`). No other site uses that pool.

---

## 5. Shared contracts

### 5.1 bot ↔ shardmanager WS protocol

`packages/shardclient/src/client.ts` is the client; shardmanager is the server. Ops: `HELLO`, `IDENTIFY`, `IDENTIFY_ACK`, `STATS`, `STATUS`.

```mermaid
sequenceDiagram
    autonumber
    participant P as Bot process
    participant SC as packages/shardclient
    participant SM as apps/shardmanager

    P->>SC: identify()
    SC->>SM: WebSocket connect
    SM-->>SC: HELLO - shardCount · shardsPerProcess · heartbeat
    SC->>SM: IDENTIFY - token · hostname
    SM-->>SC: IDENTIFY_ACK - shardIds · shardCount
    alt shardIds empty
        SC--xP: NoShardsAvailableError
        Note over P: bootstrap retries at its interval<br/>waiting for a slot during rolling updates
    else normal
        SC->>SM: periodic heartbeat
    end
    Note over SC,SM: on disconnect, exponential backoff reconnect - 1s→2s→...→10s cap<br/>re-identify with current shardIds
```

Source: `client.ts` (10 s ACK timeout, empty shardIds → `NoShardsAvailableError`, initial `identify()` retries up to 10 attempts with 1 s–30 s equal-jitter backoff, dropped-connection reconnect uses 1 s to 10 s equal-jitter backoff and re-identifies), bot `core/shardIdentity.ts` (outer retry interval and `AUTH_KEY` passed on the WS connection).

### 5.2 Redis pub/sub channel map

Constants live in one place: `packages/utils/src/redisChannels.ts`; `packages/utils/src/redisContract.ts` bundles them with their schemas into RPC and event contracts that the bot responders and the data-api hubs both import. Every message is wrapped in a signed envelope (`redisEnvelope.ts`, `signed: true`).

| Channel | Publisher | Subscriber | Purpose · notes |
|---|---|---|---|
| `sirubot:guild-settings:invalidate` | data-api · bot | **every bot** | After a settings save (from the dashboard or bot `/설정`), each bot process drops that guild's cache (settings and custom commands) and re-syncs slash-type custom commands (`signed: true`) |
| `sirubot:bot-profile:set` · `:refresh` | data-api | owning bot | Apply nickname/avatar, or re-request state. Body lives in the `sirubot:bot-profile:pending:{guildId}` key (avatar data URIs are large) |
| `sirubot:bot-profile:state:{guildId}` | bot | data-api | Apply result |
| `sirubot:member-greeting:send` | data-api | owning bot | Send a test greeting card. Body in the `sirubot:member-greeting:pending:{guildId}` key |
| `sirubot:member-greeting:state:{guildId}` | bot | data-api | Test result |
| `sirubot:onboarding:intents-set` | data-api | owning bot | The purposes picked during web onboarding; the bot redraws its welcome message (`discord/onboarding/intentsSetListener.ts`) |
| `sirubot:player:{guildId}` | bot | data-api **playerHub only** | Live player snapshot (schema `packages/utils/src/playerState.ts`), relayed via SSE |
| `sirubot:guild-data:request` / `:response` | data-api / owning bot | every bot / guildDataHub | Member lists, and channel and role lists the Redis copy (6.2) does not have |
| `sirubot:player-web:request` / `:response` | data-api / bot | owning bot / playerWebHub | Web player `search`, `play`, `control`, `voice-context` (voice channel and DJ checks need the bot's cache) |
| `sirubot:playlist-import:request` / `:response` | data-api / bot | the bot process that owns shard 0 / playlistImportHub | Import a YouTube or Spotify playlist into a user's playlist. Playlists belong to a user, not a guild, so the request carries no `guildId` |
| `sirubot:jtc-setup:request` / `:response` | data-api / bot | owning bot / jtcSetupHub | Create/move the JTC marker channel (bot-token work) |
| `sirubot:bot-admin:request` / `:response` | data-api / bot | bot / botAdminHub | Operator panel actions such as node reconnect and player control |
| `sirubot:giveaway-manage:request` / `:response` | data-api / bot | owning bot / giveawayHub | Start, end, cancel or reroll a giveaway from the dashboard (needs the bot token) |
| `sirubot:panel-post:request` / `:response` | data-api / bot | owning bot / panelHub | Post or refresh a ticket/role panel message (needs the bot token) |
| `sirubot:role-validation:request` / `:response` | data-api / bot | owning bot / panelHub | Check that a role can be granted (not managed, within hierarchy, not @everyone) |
| `sirubot:ticket-close:request` / `:response` | data-api / bot | owning bot / ticketHub | Force-close an open ticket from the dashboard (upload transcript, delete channel, close DB row) |
| `sirubot:social:webhook-create:request` / `:response` | notifier / bot | owning bot / notifier webhookHub | Create a webhook in the target channel once, when a social subscription is added |

Every request/response pair uses `requestId` correlation plus a timeout (§6.2).

### 5.3 HTTP auth

Every header is `Authorization: <raw key>` (no Bearer). Server-side checks come from `packages/app-kit` (`createKeyAuthHook`/`createKeyPreHandler`, timing-safe comparison).

| Path | Key | Notes |
|---|---|---|
| bot · dashboard → data-api | `DATA_API_AUTH_KEY ?? AUTH_KEY` | Same key in all three apps. The dashboard skips every call without one |
| dashboard → storage, data-api → storage | `STORAGE_AUTH_KEY ?? AUTH_KEY` | |
| data-api → notifier | `NOTIFIER_AUTH_KEY ?? AUTH_KEY` | |
| bot · data-api → crawler | `CRAWLER_AUTH_KEY ?? AUTH_KEY` | |
| dashboard → shardmanager | dashboard `SHARD_MANAGER_AUTH_KEY` = shardmanager `AUTH_KEY` | No fallback on the dashboard side |
| bot → shardmanager (WS) | `AUTH_KEY` (connection header) + Discord token in IDENTIFY | `client.ts`, bot `core/shardIdentity.ts` |
| Redis message signing | `REDIS_AUTH_KEY ?? AUTH_KEY` | Shared by bot, data-api, notifier |

---

## 6. Runtime flows

### 6.1 Music playback → live dashboard

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant D as Discord
    participant B as Bot audio module
    participant L as Lavalink
    participant R as Redis
    participant DA as data-api playerHub
    participant W as Web dashboard

    U->>D: slash command - play
    D->>B: Sapphire interaction - deferReply
    B->>L: resolve · play track (lavalink-client)
    L-->>B: trackStart/Update/End/Stuck events
    B->>R: PUBLISH sirubot:player:{guildId} snapshot
    R-->>DA: received - playerHub is the only subscriber
    DA-->>W: SSE relay - /api/servers/[id]/live/stream
```

Source: `redisChannels.ts`, `apps/dashboard/src/app/api/servers/[id]/live/stream/route.ts`, `apps/data-api/src/services/playerHub.ts`. Separately, the bot's `features/music/application/playbackReporter.ts` reports start/end/disconnect/error to data-api `/v1/playback/events`, stored in `services/playbackStore.ts`.

### 6.2 Redis request/reply: the standard "ask the bot" pattern

Channel and role lists are answered from a Redis copy first, so they stay readable while the bot restarts. The bot (`features/dashboard-bridge/application/guildMirror.ts`) keeps one hash per shard and kind, `sirubot:guild-mirror:{shardCount}:{shardId}:{channels|roles}`, with a signed field per guild. It rewrites the shard's hashes on `shardReady`, drops a guild's fields as soon as its channels or roles change and writes them again a second later, and extends the 10-minute TTL every minute. data-api (`services/guildMirror.ts`) falls back to request/reply when a field is missing. Keys and schema: `packages/utils/src/guildMirror.ts`. The copy is for display; the bot still checks channels and permissions itself before acting.

guild-data, player-web, playlist-import, jtc-setup, bot-admin, panel-post, giveaway-manage, role-validation and ticket-close (published by data-api) and social webhook-create (published by notifier) all use this pattern. In data-api, `utils/requestReplyHub.ts` (`createRequestReplyHub`, which takes the same RPC contract object the bot responder uses from `packages/utils/src/redisContract.ts`) backs `guildDataHub`, `playerWebHub`, `playlistImportHub`, `jtcSetupHub`, `botAdminHub`, `panelHub`, `giveawayHub` and `ticketHub` on top of `utils/hubCorrelate.ts` and `ManagedRedisSubscriber` (`packages/utils/src/redisSubscriber.ts`).

```mermaid
sequenceDiagram
    autonumber
    participant W as Dashboard API route
    participant DA as data-api hub
    participant R as Redis
    participant B as Bot responder

    W->>DA: GET /v1/guilds/:id/channels
    DA->>R: PUBLISH ...:request - signed envelope · requestId · guildId · kind
    R-->>B: received - verify signature · only the owning process handles it
    B-->>R: PUBLISH ...:response - correlated by requestId - result
    R-->>DA: wait · correlate by requestId
    DA-->>W: 200 JSON
    Note over DA: timeout=502 · Redis down=503 · bot rejection=400
```

Why it exists: a user OAuth token can't read guild channel/role lists or voice state, and can't do bot-token work, so "the bot that owns the guild answers instead".

**Playlist import** follows the same path without a guild. `parsePlaylistLink` (`packages/utils/src/playlistImport.ts`) accepts only `https` links on the YouTube and Spotify hosts (or a `spotify:` URI) and rebuilds a clean URL from the parsed id; mixes (`list=RD...`) and private lists (`WL`, `LL`, `LM`) get their own message. The bot loads that URL through a connected Lavalink node whose `sourceManagers` include the source (`AudioService.loadPlaylist`, 25 s), so Spotify needs the LavaSrc plugin (`docs/3rdparty.md`). It then writes in one transaction under the same `playlist:<id>` advisory lock as every other playlist write: songs already in the target are skipped, order is kept, and at most 10,000 songs fit. Only one import per user runs at a time in a process. How much of a long list arrives is set by the node's page limits (`playlistLoadLimit`, 600 songs in the LavaSrc example config). The rest is counted as not loaded for Spotify, where LavaSrc reports the total; YouTube gives no total, so a cut there is not visible.

### 6.3 External provider caching (serveCached + dedup + breaker)

```mermaid
flowchart LR
    req["route request"] --> cache{"sharedCache lookup"}
    cache -->|"HIT"| hit["cached response"]
    cache -->|"MISS"| dedup["dedup - single flight<br/>no duplicate upstream calls per key"]
    dedup --> breaker{"breaker check"}
    breaker -->|"open"| guard["lastGood value<br/>or immediate error"]
    breaker -->|"allowed"| up["provider call"]
    up --> save["store in cache · record metrics"] --> res["response"]
```

Source: `apps/data-api/src/utils/{cache,breaker,metrics}.ts`, `packages/app-kit/src/{breaker,dedup}.ts`, `routes/serveCached.ts`. TTLs in the §4.2 table. The horoscope is prefilled by a scheduler (`services/ohaasaScheduler.ts`, `OHAASA_REFRESH_AT`).

### 6.4 Dashboard settings save → bot cache invalidation

Dashboard API route saves to the DB → `notifyGuildSettingsChanged` (`src/lib/data-api/client.ts`) calls data-api `/v1/internal/guild-settings/invalidate` → data-api publishes `sirubot:guild-settings:invalidate` → **every** bot process drops that guild from its cache → the next read hits the DB. If the broadcast is missed, the change still lands when the 60 s cache TTL expires. This invalidation is **the only external write path into the bot's data cache**.

### 6.5 Social alerts (notifier → Discord)

```mermaid
sequenceDiagram
    autonumber
    participant W as Dashboard
    participant DA as data-api
    participant N as notifier
    participant R as Redis
    participant B as Bot
    participant P as YouTube · Twitch · Chzzk
    participant D as Discord webhook

    W->>DA: POST /v1/guilds/:id/social/subscriptions
    DA->>N: proxy (NOTIFIER_AUTH_KEY)
    N->>R: PUBLISH social:webhook-create:request
    R-->>B: create webhook in target channel (bot token)
    B-->>R: response - webhook id · token
    R-->>N: correlated → save SocialSubscription (token encrypted)
    P-->>N: WebSub · EventSub callback, or polling detects
    N->>N: dedupe via SocialEventLog
    N->>D: webhook POST (bypasses the bot)
```

Source: `apps/data-api/src/routes/social.ts`, `apps/notifier/src/{routes/social.ts,services/webhookHub.ts,services/dispatcher.ts}`, bot `features/dashboard-bridge/inbound/socialWebhook.ts`. Subscription contract: `packages/utils/src/social.ts`. Delivery uses webhooks, so alerts keep flowing even while the bot is down.

---

## 7. Bot boot and shutdown

```mermaid
flowchart TD
    A["index.ts: setup() + main()"] --> B["setup.ts · load .env · Sentry handlers"]
    B --> C{"NODE_ENV"}
    C -->|production| D["ShardClient.identify()<br/>retry on NoShardsAvailable<br/>exit without SHARD_MANAGER_URL"]
    C -->|dev| E["shards = [0] standalone"]
    D --> F["create BotApplication"]
    E --> F
    F --> G["setupStore per PIECE_ROOTS → setupDatabase<br/>→ setupServices → setupRedis (memory on failure)<br/>→ start the shared Redis subscriber"]
    G --> H["Discord login → setupAudio<br/>→ LavalinkHandler · connect nodes · resume sessions"]
    H --> I["SIGINT / SIGTERM"]
    I --> N["refuse new interactions → close health server → save node sessions to Redis<br/>→ clean up Lavalink listeners → stop the shared subscriber<br/>→ stop state owners in container.stoppables (flush pending saves, clear timers; 3 s bound)<br/>→ flush pending journal → DB and gateway<br/>→ destroy shardClient → release shards in Redis → Redis → Sentry flush"]
```

Source: `index.ts`, `core/bootstrap.ts`, `core/shutdown.ts` (re-entry guard in `createShutdownHandler`; if Redis is down, session save is skipped and logged as a failure), `core/botApplication.ts`. State owners (`container.stoppables`, contract in `lib/lifecycle.ts`) run their `stop()` in parallel after the Redis subscribers stop and before the journal flush, Redis and DB are closed; a failing `stop()` is logged without blocking the others and the step is capped by `STOPPABLES_TIMEOUT_MS`. The gateway is closed with a resumable code by `core/voiceKeepingStrategy.ts`: Discord removes the bot from its voice channels at once on 1000 or 1001, which would end the voice connection Lavalink plays on. Lavalink players are left running for the next process. Reordering shutdown loses sessions — read `.claude/skills/bot-ops/SKILL.md` before changing it.

During rolling updates the new process retries identify until a shard slot frees up; after connecting, shardclient self-heals WS drops with backoff and re-identifies with its current shardIds (`client.ts`).

---

## 8. Persistence

**PostgreSQL + Prisma 7 (PrismaPg adapter)** — `packages/prisma/src/schema.prisma`. Clients are created in bot `core/botApplication.ts`, data-api `services/db.ts`, notifier `services/db.ts`, dashboard `src/lib/db.ts`. The `mysql2` resolution in the root `package.json` is a leftover (the real provider is postgresql).

**36 models** (including `UserEqPreset` and `Guild.flightEnabled` alongside the table below):

| Area | Model | Role · main writer |
|---|---|---|
| Guild | `Guild` | Server settings ledger (volume, controller, DJ, JTC, mixer, AI chat scope, …) — dashboard, bot |
| | `CustomCommand` | Custom command spec (JSON) + method (`prefix`/`slash`, immutable after creation) + slash registration ID — dashboard |
| | `GuildAsset` | Metadata for guild images uploaded to storage — dashboard |
| | `RolePanel` / `RolePanelButton` | Role self-assignment panels (button or reaction mode) and their buttons — bot, dashboard |
| | `TicketConfig` / `Ticket` | Ticket system config (one per guild) / individual ticket state and history — bot, dashboard |
| | `SecuritySettings` · `SecurityIncident` | Spam, honeypot and custom message settings per guild; deleted messages kept 7 days, sealed with `DATA_ENCRYPTION_KEY` (contract `packages/utils/src/security.ts`) — bot, dashboard, data-api |
| | `VerifySession` | One link to the dashboard `/verify/[token]` page: 10 minutes, one use, stored as the SHA-256 of the token. The bot creates it, the dashboard claims it — bot, dashboard, data-api (cleanup) |
| | `StarboardSettings` · `StarboardEntry` | Starboard config per guild and posted-entry map (contract `packages/utils/src/starboard.ts`) — bot, dashboard |
| | `ScheduledMessageSettings` | Per-guild scheduled-message limits and cooldowns (contract `packages/utils/src/scheduledMessage.ts`) — bot, dashboard |
| Music | `Track` · `GuildTrackHistory` | Track metadata · per-guild play history — bot |
| | `Recording` · `RecordingDailyPlay` | One row per song across uploads and sources (linked by ISRC, else by recording key and length ±3 s; rules in `@sirubot/utils/trackIdentity`) · daily plays per guild for the period charts. Linked on play by the bot (`features/music/application/recordingLink.ts`); ISRCs added and duplicates merged by data-api (`services/isrcEnricher.ts`, `services/recordingMerge.ts`, one-off `scripts/backfillRecordings.ts`); read by the dashboard chart (`src/lib/track-chart.ts`) |
| | `Playlist` / `PlaylistTrack` | Custom playlists — bot, dashboard |
| | `UserEqPreset` | Saved per-user audio filter/EQ presets — dashboard (`GET`/`POST`/`DELETE`) |
| User | `User` · `UserToken` | Users · dashboard Discord OAuth tokens (AES-256-GCM encrypted) |
| | `GameRecord` | Game records — bot |
| | `Checkin` | Daily check-ins per server and member — bot |
| | `TtsUserSetting` | Chat TTS user settings (per-guild opt-in, voice preset) — bot, dashboard |
| | `TtsPronunciation` | Per-guild TTS pronunciation dictionary (term → reading) — bot (`features/tts/application/ttsPronunciation.ts`) |
| AI | `ChannelChatHistory` · `UserMemory` | Channel chat history · user long/short-term memory (tidied nightly by data-api) — bot, data-api |
| Social | `SocialSubscription` · `SocialEventLog` | Alert subscriptions (contract `packages/utils/src/social.ts`) · dedupe log — notifier |
| Metrics | `GuildLifecycle` | Bot join/leave, onboarding message and first-use times per guild (kept after the bot leaves, no foreign key) — bot |
| | `FeatureDailyUse` | Anonymous daily feature use totals (KST day × feature key from `@sirubot/utils/modules`: count only, no guild or user IDs in DB or Redis) — bot; read by dashboard `/admin` |
| Scheduling | `ScheduledJob` | Per-guild job queue (`pending`/`running`/`done`/`failed`, index `(status, runAt)`; no foreign key). The bot's `services/guildJobScheduler.ts` (`Stoppable`, `container.guildJobScheduler`) claims due jobs of the guilds it owns every 15 s with `FOR UPDATE SKIP LOCKED`, so two processes never run one job twice; handlers are registered per `kind`, failures retry at 30 s / 2 min and stop as `failed` on the third, jobs stuck in `running` for 5 min return to `pending`. Recurring jobs: the handler inserts the next row (`nextRunAt()` in `packages/utils/src/jobRecurrence.ts`, Asia/Seoul) — bot; dashboard may insert rows directly |
| | `BirthdaySettings` · `BirthdayOptIn` · `BirthdayRoleGrant` | Birthday celebration (contract `packages/utils/src/birthdayCelebration.ts`). `BirthdaySettings.config` is a greeting-card `GreetingConfig` (template, channel, image layers with the `birthday` preset background, layout, accent colour), next to `sendTime` (KST, default 09:00), `roleId`, `activeFrom` (first day to celebrate, set to tomorrow when turned on) and `lastCelebratedOn`. `BirthdayOptIn(guildId, userId)` is the per-guild consent (D-17); the birthday itself stays in `User.birthMonth/birthDay` and no age is stored. `BirthdayRoleGrant` records who got the birthday role so the next day's run revokes exactly that. Job kind `birthday_daily`, one pending row per guild: the handler revokes old roles, inserts the next day's row first, then celebrates everyone who opted in today (Feb 29 on Feb 28 in non-leap years), skipping members who left, in one message and one card — bot (`features/birthday/`; the opt-in is toggled from `/프로필`); dashboard reads and writes settings and opt-in |
| | `Giveaway` · `GiveawayEntry` | Giveaways (contract `packages/utils/src/giveaway.ts`): the entry card message, extensible `requirements` JSON (`{ version: 1, conditions: [...] }`: required roles, blocked roles, minimum join days, minimum account age; re-checked at end time), status `running`/`ended`/`cancelled`, drawn `winnerIds`, `announcedAt` (empty means the end handler still has to announce). `GiveawayEntry` has the composite primary key `(giveawayId, userId)`, so a double entry is rejected by the database. The end is a `ScheduledJob` of kind `giveaway_end` with payload `{ giveawayId }`; the handler is idempotent (the `running` → `ended` update succeeds once) and draws with `crypto.randomInt` — bot (`features/giveaway/`); the dashboard reads it and manages it through the `giveaway-manage` request/reply |
| | `LyricsTranslation` | Korean lyric translations keyed by `sourceHash` (sha256 of the unique original lines), `lines` JSON `{ original: translation }` — data-api (`services/lyricsTranslation.ts`) writes and reads it; the bot and dashboard get it through `GET /v1/lyrics` |
| | `OhaasaRank` | One row per zodiac sign per Ohaasa broadcast day (`date`, `zodiacCode`, `rank`, `source`) — data-api (`services/ohaasaHistory.ts`) writes it on each refresh and serves `GET /v1/ohaasa/history`; the dashboard `/ohaasa` page charts it |
| | `MusicChart` · `ChartTrack` | Last good copy of each outside music chart — crawler (`services/chartDb.ts`) · YouTube match of a chart song, searched once when it is first played and searched again after 30 days (1 day when nothing matched) — bot (`features/music/application/chartTracks.ts`) |

**Redis** uses: ① Lavalink node sessions and queue persistence (`features/music/lavalink/redisStore.ts`), ② §5.2 channels and pending keys, ③ data-api shared cache (`utils/cache.ts`), ④ dashboard rate limits and token storage (`src/lib/redis.ts`), ⑤ notifier audit state and failure counters.

**Files**: storage local volume (§4.5).

---

## 9. Build, deploy, CI

- **Turborepo** (`turbo.json`): `build` = `^typecheck ^generate ^build`, `typecheck` = `^build ^generate`, `test` = `^generate ^build`. Prisma client generation (`yarn generate`) is a prerequisite.
- **CI** (`.github/workflows/lint.yml`): Node 22, `yarn install --immutable` → lint → typecheck → build → test. A second job checks that the migrations build the schema from an empty database. Beta and release images wait for both. Images: `docker-publish.yml`, `docker-beta.yml`, `docker-branch.yml` (PR test images, `docker-build` label).
- **Docker**: the root `Dockerfile` builds 7 targets: bot, dashboard, shardmanager, data-api, storage, notifier, crawler. Compose file (local dev): `docker/docker-compose.yml`. Swarm deploy lives in a separate repository.
- **Tests**: shared root `vitest.config.ts` (the dashboard has its own config). prisma has no tests.

---

## 10. Environment variables

**Each app's zod schema is the single source of truth.** Check variable lists, defaults, and required flags there.

| App | Schema |
|---|---|
| bot | `apps/bot/src/lib/config.ts` |
| dashboard | `apps/dashboard/src/lib/env.ts` (+ next-auth `src/lib/auth.ts`) |
| data-api | `apps/data-api/src/config/env.ts` |
| storage | `apps/storage/src/config/env.ts` |
| notifier | `apps/notifier/src/config/env.ts` |
| crawler | `apps/crawler/src/config/env.ts` |
| shardmanager | `apps/shardmanager/src/config/env.ts` |

This section lists only values that **must match across apps** or are required to boot. Never commit values.

| Variable | Used by | What must match · behavior |
|---|---|---|
| `AUTH_KEY` | all | Shared fallback when the app-specific keys below are unset. Required for the production bot and shardmanager |
| `DATA_API_AUTH_KEY` | bot · dashboard · data-api | Same in all three. data-api refuses to start without it (or `AUTH_KEY`) |
| `STORAGE_AUTH_KEY` | dashboard · data-api · storage | Same. storage refuses to start without it |
| `NOTIFIER_AUTH_KEY` | data-api · notifier | Same. notifier refuses to start without it |
| `CRAWLER_URL` | bot · data-api | Crawler address. data-api defaults to `http://localhost:3005` and needs it for lyrics and the horoscope. Without it the bot has no charts, chapters, search suggestions or flight lookup, and help hides the chart command |
| `CRAWLER_AUTH_KEY` | bot · data-api · crawler | Falls back to `AUTH_KEY`. crawler refuses to start without either |
| `SHARD_MANAGER_AUTH_KEY` | dashboard | Same value as shardmanager's `AUTH_KEY`. No fallback |
| `REDIS_AUTH_KEY` | bot · data-api · notifier | Redis message signing. A mismatch drops messages with only a warning in the log. `REDIS_AUTH_KEY_PREVIOUS` is accepted for verification during a rotation |
| `REDIS_ENVELOPE_MODE` | bot · data-api · notifier | `compat`, `v2` or `strict`. Unset means `strict` in production and `compat` elsewhere. Set `v2` on all three apps before a rollout, then move them to `strict` one step at a time (`./runbook-production.md`) |
| `DATA_API_URL` · `STORAGE_URL` · `NOTIFIER_URL` · `SHARD_MANAGER_URL` | callers | Inter-app addresses. Without `DATA_API_URL` the bot's gateway features fail immediately; the production bot requires `SHARD_MANAGER_URL` |
| `STORAGE_PUBLIC_URL` | storage | Required. Public https address, baked into issued URLs |
| `NOTIFIER_PUBLIC_URL` | notifier | Callback address for YouTube WebSub and Twitch EventSub. Without it, those pushes are off |
| `DATABASE_URL` | bot · dashboard · data-api · notifier · crawler | Same DB. Without it, data-api (memory tidy) and notifier (social worker) only lose those features |
| `SHUTDOWN_TIMEOUT_MS` | bot · data-api · notifier | Total shutdown time, default 9000. Keep it below `stop_grace_period` |
| `SHARD_SELF_STOP_MS` | bot · shardmanager | Same in both, default 60000. `SHARD_HANDOVER_MS` (shardmanager, default 90000) must be more than 20 s longer |
| `REDIS_URL` | bot · dashboard · data-api · notifier · shardmanager | Same Redis. Missing or failing mostly falls back to memory (single-process assumption); the shardmanager then waits out its startup grace after every restart |
| `DISCORD_TOKEN` | bot · shardmanager | Same bot token |
| `LAVALINK_HOSTS` / `LAVALINK_REST_URL` · `LAVALINK_PASSWORD` | bot / data-api | Same Lavalink. The bot zod-parses the `id_host_port[_password]` list and stops booting on failure |
| `OPENAI_COMPATIBLE_API_URL` · `OPENAI_API_KEY` | bot · data-api | Bot: AI chat (`CHAT_MODEL`) and the emoji maker's prompt translation and image reading. data-api: translation, memory tidy, command drafts |
| `SIRU_MOJI_URL` · `SIRU_MOJI_AUTH_KEY` | bot | Emoji maker side server. The key (fallback `AUTH_KEY`) must equal siru_moji's `MOJI_AUTH_KEY` (`apps/bot/.env.example`). Without the URL, `/이모지만들기` is off |
| `NOTIFIER_PANEL_LYRICS` | bot, dashboard | Synced lyrics on the pinned panel, and on a normal player card while a listener has turned them on from 더 보기. On by default (`false` turns both off for every server); each server can toggle the pinned panel (`Guild.panelLyrics`, default on) in `/설정` or the dashboard. Same value in both apps. Needs `DATA_API_URL`. Has nothing to do with `apps/notifier` |
| `DATA_ENCRYPTION_KEY` | bot, dashboard, data-api, notifier | Dedicated at-rest key: webhook tokens (notifier), ticket transcripts (data-api), AI memory and channel chat history (`@sirubot/utils/privateData`, same value in bot, dashboard and data-api). Required in production; must differ from `AUTH_KEY`. On rotation put the old value in `DATA_ENCRYPTION_KEY_PREVIOUS`; data-api re-seals rows at startup |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | dashboard | Cloudflare Turnstile for the member verification page. Without both, servers can only use the image check. The bot also needs `DASHBOARD_URL` |
| `TOKEN_ENCRYPTION_KEY` | dashboard | Dedicated key for `UserToken` encryption. Required in production (tokens are not stored without it). Rows written with the session secret or `TOKEN_ENCRYPTION_KEY_PREVIOUS` are re-encrypted on read |
| `CLIENT_IP_HEADER` | dashboard | Header holding the client IP for anonymous rate limits. Set it only when the front proxy always overwrites it. Unset puts every anonymous request in one bucket |
| `DASHBOARD_ADMIN_IDS` | dashboard | Users allowed on operator APIs. Unset blocks everyone (fail-closed) |
