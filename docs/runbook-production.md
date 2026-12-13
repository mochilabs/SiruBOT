# Production runbook

> **As of**: 2026-12-12

Architecture and contracts are in `./architecture.md`; the cross-app environment table is `./architecture.md#10-environment-variables`. This page covers operational behavior only.

## Docker build and run

- The root `Dockerfile` has six final targets: `bot`, `dashboard`, `shardmanager`, `data-api`, `storage`, `notifier`. The `builder-*` stages are intermediate.
- `docker/docker-compose.yml` is the local dev stack (infra by default, apps behind `--profile apps`). Swarm deploy is in a separate repository.
- Dashboard `NEXT_PUBLIC_*` values (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DISCORD_CLIENT_ID`, `NEXT_PUBLIC_SUPPORT_SERVER`, `NEXT_PUBLIC_TOS_URL`, `NEXT_PUBLIC_PRIVACY_POLICY_URL`) are inlined at build time, so runtime env cannot change them. The docker workflows pass them as build args from GitHub variables with the same names. `docker-beta.yml` runs in the `beta` environment and `docker-publish.yml` (releases) in the `production` environment, so set per-environment values under Settings > Environments > (environment) > Environment variables; a repository-level variable (Settings > Secrets and variables > Actions > Variables) is the fallback when an environment does not define one. Unset variables fall back to code defaults, so the Open Graph base URL and image resolve to localhost until `NEXT_PUBLIC_APP_URL` is set. Changing a value requires rebuilding the dashboard image.
- Docker build cache lives in GHCR, not the GitHub Actions cache: each app image has a `:buildcache` tag (written by `docker-beta.yml`) and release builds write `:buildcache-release` while reading the beta cache as a fallback. The tags are build artifacts, never deploy targets. If a build behaves oddly after a Dockerfile change, delete the app's `buildcache` tag from the package page to force a cold build.
- Branch test images: add the `docker-build` label to a same-repo PR and `docker-branch.yml` builds all six apps from the PR head, tagged `<branch-slug>` and `<branch-slug>-<short-sha>` (for example `ghcr.io/mochilabs/sirubot-bot:refactor-bot-architecture`), rebuilding on every push while the label stays. It runs in the `beta` environment, reads the beta build cache and writes `:buildcache-branch`. Manual dispatch only works once the workflow exists on `main`. These images set `GIT_BRANCH` to the branch name, so the bot runs `prisma migrate deploy` only (the beta-only `db push` does not run). Remove the label to stop rebuilds and delete old branch tags from the package page.
- Dashboard startup memory: `apps/dashboard/next.config.ts` sets `experimental.preloadEntriesOnStart: false` so Next.js loads route bundles on demand instead of preloading all entries at boot (prevents OOM crashes under 256 MB heap limits).
- The bot image runs `prisma migrate deploy` on startup. When `GIT_BRANCH=beta` it also runs `prisma db push --accept-data-loss`, which syncs schema changes that have no migration file (`Dockerfile`). Release and branch images never run `db push`.
- Slash commands are overwritten on startup only when `REGISTER_COMMANDS=true`; otherwise the bot only logs differences. On boot, the shard-0 process compares global command names with the source and sends one Sentry warning when they differ (`apps/bot/src/discord/listeners/commandRegistrationAudit.ts`). For a release that adds, renames or removes a command, run `yarn dlx tsx scripts/register-commands.ts --dry-run --global` to see the name differences (read-only), then run it without `--dry-run` to sync.

## Required environment (production)

- Without `SHARD_MANAGER_URL` the bot exits immediately, and with it set, `AUTH_KEY` is also required (`apps/bot/src/core/shardIdentity.ts`). Development mode runs standalone on shard 0 and skips both checks.
- data-api, storage and notifier refuse to start without their auth key (`<APP>_AUTH_KEY ?? AUTH_KEY`).
- With `NODE_ENV=production`, bot, data-api and notifier also refuse to start unless `REDIS_AUTH_KEY` or `AUTH_KEY` is set: it signs Redis messages, and unsigned messages would let anyone with Redis access drive the bot (`resolveRedisSigningKey` in `packages/utils/src/redisEnvelope.ts`).

## Rolling updates and shard incidents

- On `NoShardsAvailableError` the bot retries identify forever, every `SHARD_IDENTIFY_RETRY_MS` (default 5 s, minimum 1 s), waiting for the old process to release its slot (`apps/bot/src/core/shardIdentity.ts`, `apps/bot/src/lib/config.ts`). An empty assignment during a rolling update is normal.
- `ShardClient.identify()` retries failed connections up to 10 attempts using 1 s–30 s equal-jitter backoff and times out waiting for `IDENTIFY_ACK` after 10 s (`packages/shardclient/src/client.ts`).
- After a dropped connection the client reconnects with 1 s–30 s equal-jitter exponential backoff (`packages/shardclient/src/client.ts`).
- Right after a bot restarts, dashboard channel, role and player requests can fail with 502 `bot_timeout` for a few seconds. The bot subscribes to Redis before it logs in, and until a guild is in its cache the responder ignores requests for it (only the process that owns a guild may reply), so data-api waits out its timeout (`apps/bot/src/lib/redisResponder.ts`, `apps/data-api/src/services/guildDataHub.ts`). This is expected and clears once the guilds arrive.
- shardmanager tracks assignments and failures with `ShardRegistry` and reports them through `DiscordNotifier` to `DISCORD_WEBHOOK_URL` (`apps/shardmanager/src/server.ts`).

## Shutdown order

- **bot** (`apps/bot/src/core/shutdown.ts`): close the health server → save Lavalink node sessions to Redis → clean up the Lavalink handler and audio listeners → stop the shared Redis subscription (`container.redisSubscribers`) → stop state owners in `container.stoppables` (flush pending writes, clear timers; capped at 5 s by `apps/bot/src/lib/lifecycle.ts`) → flush the pending-write journal → disconnect Redis → disconnect the database → destroy the gateway client → destroy the shard client → flush Sentry.
- **data-api** (`apps/data-api/src/server.ts`): stop the four schedulers (horoscope, memory tidy, ISRC enrichment, data retention) → stop the ten hubs (player, bot-profile, greeting, guild-data, player-web, jtc, bot-admin, panel, giveaway, ticket) → disconnect Redis → disconnect the database → close Fastify.
- **shardmanager** (`apps/shardmanager/src/server.ts`): destroy the registry → close Fastify.
- **storage** (`apps/storage/src/index.ts`): close Fastify. It has a local volume only, with no database or other connection.
- **notifier** (`apps/notifier/src/index.ts`): stop the poller, the scheduler, the Twitch scheduler and the hub → disconnect the database → disconnect Redis → close Fastify.

Session save happens before Redis disconnects on purpose: changing the bot's order loses player sessions across a restart.

## What the in-memory fallback means

- data-api's `sharedCache` falls back to a process-local `Map` when Redis is unavailable (`apps/data-api/src/utils/cache.ts`). Cached entries are lost on restart, and with several replicas each instance keeps its own copy.
- If the bot's shared Redis subscription fails, the bot keeps booting; only the dashboard integrations time out (`apps/bot/src/core/redisSubscribers.ts`). During an incident this looks like "the bot is alive but the dashboard cannot reach it".

## Health checks

| App | Endpoint | Container check (`Dockerfile`) | Source |
|---|---|---|---|
| bot | `GET /` on `HEALTH_PORT` (default 8080), 200 or 503 | HTTP 200 | `apps/bot/src/core/healthServer.ts` |
| data-api | `GET /api/health`, `GET /dashboard` (unauthenticated HTML shell; `/v1/status` requires the auth key) | HTTP ok | `apps/data-api/src/routes/index.ts`, `apps/data-api/src/plugins/auth.ts` |
| shardmanager | `GET /api/health` returns `{ ok: true }`, unauthenticated | TCP connect to 3001 | `apps/shardmanager/src/routes/api/health/health.ts` |
| dashboard | none | TCP connect to 3000 | `Dockerfile` |
| storage | `GET /health` returns `{ ok: true }`. Unauthenticated paths are `/health` and public object GET | HTTP ok | `apps/storage/src/routes/health.ts`, `apps/storage/src/routes/objects.ts` |
| notifier | `GET /health` returns `{ ok: true }`. Unauthenticated paths are `/health` and the platform callback routes | HTTP ok | `apps/notifier/src/routes/health.ts`, `apps/notifier/src/routes/pubsub.ts`, `apps/notifier/src/routes/eventsub.ts` |

The bot answers 503 until it is first ready. After that it keeps answering 200 through a gateway reconnect for up to 2 minutes, so a brief reconnect does not trigger a restart loop (`apps/bot/src/core/healthServer.ts`).
