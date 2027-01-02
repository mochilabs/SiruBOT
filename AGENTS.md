# SiruBOT Agent Instructions

Discord music bot monorepo (Turborepo + Yarn 4, Node 22+, ESM). Apps: `bot` (Sapphire + lavalink-client), `dashboard` (Next.js, :3000), `shardmanager` (:3001), `data-api` (gateway, Redis hub, LLM jobs, :3002), `storage` (public asset URLs, :3003), `notifier` (stream alerts → webhooks, :3004), `crawler` (everything read from other people's sites: charts, YouTube captions and chapters, lyrics, flights, horoscope source, :3005). Packages: `prisma`, `utils`, `app-kit` (shared Fastify auth/env/logger), `shardclient`, `isrc` (ISRC lookup for the track chart), `cards` (Takumi card nodes shared by data-api and the dashboard).

- Per-package rules: read the package's `AGENTS.md` before working in it (every app and package has one). This file holds only what applies across packages.
- Docs under `docs/` are English; cite file paths, never line numbers. `docs/` holds only documents linked from the root `README.md`; working notes (plans, audits, changelogs) go in `Localdocs/` (gitignored). References: `docs/architecture.md`, `docs/api-{dashboard,data-api}.md`, `docs/setup-dev.md`, `docs/runbook-production.md`.
- Skills: read `.claude/skills/<id>/SKILL.md` before working in its area; don't copy a skill's rules elsewhere. Bot: `sapphire-command`, `component-view`, `sirubot-components` (screen layout rules, component catalog), `bot-features` (AI chat, TTS, mixer, lyrics, temp voice, games), `bot-ops` (playback, Lavalink, sessions, shards, shutdown). Dashboard: `dashboard-conventions`, `dashboard-ui`. General: `repo-infra`, `security-audit`.

## Service map

| App | Port | Health (no auth) | Needs to run locally |
|---|---|---|---|
| bot | health only, `HEALTH_PORT` 8080 | `GET /` | PostgreSQL, Redis, a Lavalink node. data-api for gateway features (weather, lyrics, cards). Dev mode needs no shardmanager |
| dashboard | 3000 | none | PostgreSQL, Discord OAuth app. data-api + a running bot for channel/role/player features |
| shardmanager | 3001 | `GET /api/health` | `DISCORD_TOKEN` and `AUTH_KEY`. Redis is optional (remembers assignments). Production bots require it; dev bots skip it |
| data-api | 3002 | `GET /api/health` | Its auth key. Redis for hubs, PostgreSQL for memory tidy, ISRC and Wrapped. crawler for lyrics and the horoscope |
| storage | 3003 | `GET /health` | Its auth key and `STORAGE_PUBLIC_URL`. No DB |
| notifier | 3004 | `GET /health` | Its auth key and PostgreSQL. Redis plus a running bot to create webhooks |
| crawler | 3005 | `GET /health` | Its auth key. PostgreSQL is optional (keeps the charts across restarts) |

Backend apps run from `dist/`: build first (`yarn workspace @sirubot/<app> build`, or keep `yarn watch` running), then `yarn workspace @sirubot/<app> start`. `docker/docker-compose.yml` starts Redis, PostgreSQL and a plugin-less Lavalink (no YouTube or mixer; `docs/setup-dev.md`).

## Comments

- Prefer code without comments: names, small functions and named constants should make the code read on its own.
- Comment only complex logic or a non-obvious *why* (a constraint, a workaround, an ordering that matters), kept to a line or two. Key files (entry points, shared contracts) may carry a short header. Never restate what the code does, and don't add doc comments by default.
- Delete comments that no longer match the code instead of updating them around it.

## Branches and PRs

- Branch from `beta`. Never commit directly to `beta` or `main`. PR base is **always `beta`** (`main` is the deploy snapshot; fix with `gh pr edit <N> --base beta`).
- Titles and bodies follow `docs/pr-message-rule.md`: list verification run and what is unverified; UI changes include screenshots.

## Commands

- `yarn generate` (Prisma client) is required before typecheck/build. `yarn dev` runs only the dashboard; `yarn watch` builds everything else. Dashboard `dev` and `build` both use Turbopack (`--webpack` only on Android, via `scripts/next-run.mjs`).
- Single test: `yarn workspace @sirubot/bot test src/path/file.test.ts`. If it prints `command not found: vitest`, use `yarn turbo test --filter=@sirubot/bot -- src/path/file.test.ts`.
- Tests use the root `vitest.config.ts`, which aliases `@sirubot/utils` and `@sirubot/app-kit` to **source** (no dist build needed). The dashboard has its own `apps/dashboard/vitest.config.ts`.
- Never run bare `tsc`; `yarn typecheck` builds dependencies first.
- Lint is prettier `--check` everywhere except the dashboard (`eslint --max-warnings=0`). The pre-push hook runs `lint:fix` + typecheck.

## Cross-app communication

Reading other people's sites belongs to crawler; our own data, the bot relay, LLM and rendering stay in data-api.

Apps never import each other. Contact points: Redis pub/sub, HTTP with a shared key, the shardmanager WS protocol.

- **Redis channel names and schemas live only in `packages/utils/src/redisChannels.ts`**, bundled as contracts in `redisContract.ts` (`defineRedisRpc`, `defineRedisEvent`, `defineRedisGuildEvent`). Never hardcode channel strings; wire strings must stay byte-identical across a rolling deploy (`redisContract.test.ts` pins them).
- **The dashboard never talks to the bot directly.** Bot-bound work goes dashboard API route → data-api (HTTP) → Redis → bot.
- Work needing the bot token or gateway cache uses **request/reply**: publisher sends `*:request` with a `requestId`, only the bot owning the guild replies on `*:response`. Copy an existing pair (data-api hubs built with `createRequestReplyHub`; bot side `createRedisResponder`, handlers in `features/*/inbound/`).
- Live player: bot → `sirubot:player:{guildId}` → data-api `playerHub` → SSE → dashboard. Settings saves broadcast `sirubot:guild-settings:invalidate`.
- Large bodies go in a pending key; the pub/sub message is only a trigger.

## Auth and env gotchas

- Each app has its own `.env`. Never print or commit secrets.
- `Authorization` carries the **raw key, no `Bearer`**.
- data-api, notifier, storage and crawler refuse to start without `<APP>_AUTH_KEY ?? AUTH_KEY`. bot, dashboard and data-api share the key; without it the dashboard skips every call and channel/role/player features look like 502s.
- In production (`NODE_ENV=production`), bot, data-api and notifier also need `REDIS_AUTH_KEY` or `AUTH_KEY` to sign Redis messages, or they refuse to start.
- At-rest encryption uses dedicated keys, never the auth keys: `DATA_ENCRYPTION_KEY` (notifier webhook tokens, data-api ticket transcripts, and `UserMemory`/`ChannelChatHistory` content shared by bot, data-api and dashboard) and `TOKEN_ENCRYPTION_KEY` (dashboard OAuth tokens).
- Read and write `UserMemory` and `ChannelChatHistory` content only through `UserMemoryStore`/`ChannelChatHistoryStore` in `@sirubot/utils/privateData`, which seal and open it. `privateData.guard.test.ts` fails on direct Prisma reads or writes of those models (`count`, `delete` and `deleteMany` are fine). Filter on content columns only for null-ness: the stored value is ciphertext. Production refuses to start without them, and service auth keys must be 32+ random characters there (`assertStrongKey` in `packages/app-kit`).
- `LAVALINK_HOSTS`: comma-separated `id_host_port[_password]`.
- Package-specific env (data-api LLM, storage URLs, shardmanager key) lives in that package's `AGENTS.md`.
