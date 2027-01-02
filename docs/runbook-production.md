# Production runbook

> **As of**: 2026-12-25

Architecture and contracts are in `./architecture.md`; the cross-app environment table is `./architecture.md#10-environment-variables`. This page covers operational behavior only.

## Docker build and run

- The root `Dockerfile` has seven final targets: `bot`, `dashboard`, `shardmanager`, `data-api`, `storage`, `notifier`, `crawler`. The `builder-*` stages are intermediate.
- `docker/docker-compose.yml` is the local dev stack (infra by default, apps behind `--profile apps`). Swarm deploy is in a separate repository.
- Dashboard `NEXT_PUBLIC_*` values (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DISCORD_CLIENT_ID`, `NEXT_PUBLIC_SUPPORT_SERVER`, `NEXT_PUBLIC_TOS_URL`, `NEXT_PUBLIC_PRIVACY_POLICY_URL`) are inlined at build time, so runtime env cannot change them. The docker workflows pass them as build args from GitHub variables with the same names. `docker-beta.yml` runs in the `beta` environment and `docker-publish.yml` (releases) in the `production` environment, so set per-environment values under Settings > Environments > (environment) > Environment variables; a repository-level variable (Settings > Secrets and variables > Actions > Variables) is the fallback when an environment does not define one. Unset variables fall back to code defaults, so the Open Graph base URL and image resolve to localhost until `NEXT_PUBLIC_APP_URL` is set. Changing a value requires rebuilding the dashboard image.
- Beta and release images are built only after `.github/workflows/lint.yml` passes on the same commit. `docker-beta.yml` picks the apps to build by comparing with its last successful push run, so changes from a failed or cancelled run are included in the next one. Label-built branch images are not gated.
- Docker build cache lives in GHCR, not the GitHub Actions cache: each app image has a `:buildcache` tag (written by `docker-beta.yml`) and release builds write `:buildcache-release` while reading the beta cache as a fallback. The tags are build artifacts, never deploy targets. If a build behaves oddly after a Dockerfile change, delete the app's `buildcache` tag from the package page to force a cold build.
- Branch test images: add the `docker-build` label to a same-repo PR and `docker-branch.yml` builds all seven apps from the PR head, tagged `<branch-slug>` and `<branch-slug>-<short-sha>` (for example `ghcr.io/mochilabs/sirubot-bot:refactor-bot-architecture`), rebuilding on every push while the label stays. It runs in the `beta` environment, reads the beta build cache and writes `:buildcache-branch`. Manual dispatch only works once the workflow exists on `main`. These images set `GIT_BRANCH` to the branch name, so the bot runs `prisma migrate deploy` only. Remove the label to stop rebuilds and delete old branch tags from the package page.
- Dashboard startup memory: `apps/dashboard/next.config.ts` sets `experimental.preloadEntriesOnStart: false` so Next.js loads route bundles on demand instead of preloading all entries at boot (prevents OOM crashes under 256 MB heap limits).
- The bot image runs `prisma migrate deploy` on startup and no other schema command (`Dockerfile`), on every branch. A schema change therefore reaches beta only when it ships with a migration file. The `schema-drift` job in `.github/workflows/lint.yml` fails when `src/schema.prisma` and the migrations differ, and beta and release images are built only after that job passes.
- Slash commands are overwritten on startup only when `REGISTER_COMMANDS=true`; otherwise the bot only logs differences. On boot, the shard-0 process compares global command names with the source and sends one Sentry warning when they differ (`apps/bot/src/discord/listeners/commandRegistrationAudit.ts`). For a release that adds, renames or removes a command, run `yarn dlx tsx scripts/register-commands.ts --dry-run --global` to see the name differences (read-only), then run it without `--dry-run` to sync.
- App emojis: on startup the shard 0 process uploads only the names that are missing (`apps/bot/src/services/appEmojiManager.ts`). A release that changes the picture of an existing emoji needs `/개발` → 앱 이모지 → 전부 다시 올리기 in a dev guild. That deletes every app emoji and uploads the set again under new ids. Only the process that ran it learns the new ids, so restart the bot afterwards; messages already posted keep the old ids.
- Live lyrics on the player card can be switched off for every server with `NOTIFIER_PANEL_LYRICS=false` on the bot and the dashboard. One lyrics provider is switched off with `LYRICS_{LRCLIB,CAPTIONS,NETEASE,LRCMUX}_ENABLED=false` on crawler.
- Moving the outside-site reading to crawler: first deploy crawler with `OUTBOUND_PROXY_URLS` and any `LYRICS_*_ENABLED=false` moved over from data-api (it needs the same network access to the proxies), and set `CRAWLER_URL` (plus the key, unless `AUTH_KEY` covers it) on data-api and bot. Then deploy bot, then data-api. In that order nothing is lost on the way: the new data-api no longer serves chapters, suggestions and flight status, which an old bot still asks it for.

## Required environment (production)

- Without `SHARD_MANAGER_URL` the bot exits immediately, and with it set, `AUTH_KEY` is also required (`apps/bot/src/core/shardIdentity.ts`). Development mode runs standalone on shard 0 and skips both checks.
- data-api, storage, notifier and crawler refuse to start without their auth key (`<APP>_AUTH_KEY ?? AUTH_KEY`).
- With `NODE_ENV=production`, bot, data-api and notifier also refuse to start unless `REDIS_AUTH_KEY` or `AUTH_KEY` is set: it signs Redis messages, and unsigned messages would let anyone with Redis access drive the bot (`resolveRedisSigning` in `packages/utils/src/redisEnvelope.ts`).
- The bot requests the privileged Message Content intent unless `DISCORD_MESSAGE_CONTENT_INTENT=false`. Without Developer Portal approval Discord closes the gateway with 4014 and the bot stays offline, so set it to `false` until the intent is granted. With it off, mention AI chat and slash commands still work; channel context, counting, prefix commands, chat TTS, embed fix, quote, emoji enlarge, starboard keywords and purge filters only see messages that mention the bot.

## Moving to a new database

`scripts/migrate-database.mjs` copies the current database into a new, empty one and upgrades the copy to this checkout's schema. The old database is only read (every session the script opens on it is `default_transaction_read_only`), so it stays as the rollback.

1. Create an empty database on the new server (same or newer PostgreSQL major than the old one). Install `pg_dump`, `pg_restore` and `psql` at least as new as the old server, run `yarn install` and `yarn generate` in this checkout.
2. Dry run: `node scripts/migrate-database.mjs --old "$OLD_URL" --new "$NEW_URL" --check`. It stops if the new database has any table, if the old one has no `_prisma_migrations` table or unfinished migrations, or if the old one has a migration this checkout does not have. 5.x images never ran migrations, so a database built with `db push` may lack `_prisma_migrations`; baseline it before moving (`prisma migrate resolve --applied <name>` for each migration its schema already has).
3. Stop every writer (bot, dashboard, data-api, notifier). The script warns when other sessions are active on the old database.
4. Run it without `--check`. It dumps the old database, restores it into the new one in a single transaction, compares row counts per table and stops on any difference, then runs `prisma migrate deploy` against the new database (`--skip-migrate` leaves that step to you).
5. Point `DATABASE_URL` of every app at the new database and start them. To roll back, point them back at the old database: nothing was written to it.

If the copy or the migrations fail, drop and recreate the new database before running again.

## Rolling updates and shard incidents

- When a release first includes the `GuildLifecycle` backfill, deploy the bot before the dashboard. The dashboard treats a server without an open `GuildLifecycle` row as "bot not installed" and refuses settings writes, and the bot fills in missing rows when it becomes ready.
- On `NoShardsAvailableError` the bot retries identify forever, every `SHARD_IDENTIFY_RETRY_MS` (default 5 s, minimum 1 s), waiting for the old process to release its slot (`apps/bot/src/core/shardIdentity.ts`, `apps/bot/src/lib/config.ts`). An empty assignment during a rolling update is normal.
- `ShardClient.identify()` retries failed connections up to 10 attempts using 1 s–30 s equal-jitter backoff and times out waiting for `IDENTIFY_ACK` after 10 s (`packages/shardclient/src/client.ts`).
- After a dropped connection the client reconnects with 1 s to 10 s equal-jitter exponential backoff (`packages/shardclient/src/client.ts`).
- One shard never runs in two processes. The times count from the last heartbeat the manager answered:

  | Event | Default | Setting |
  |---|---|---|
  | The bot shuts itself down and exits with code 1 | 60 s | `SHARD_SELF_STOP_MS`, same value on bot and shardmanager (45 s to 600 s) |
  | The manager may give its shards to another process | 90 s | `SHARD_HANDOVER_MS`, must exceed the self-stop time by more than 20 s or the manager refuses to start |
  | A restarted manager without a usable Redis record starts giving out new shards | 90 s after its start | `ALLOCATION_GRACE_MS`, never shorter than the handover time |

  What this means in practice:
  - A clean stop releases the shards at once, so a normal update waits for nothing.
  - After a crash or `SIGKILL` the replacement gets its shards 80 to 90 s later.
  - The images start `node` directly as PID 1. Don't override the command with `yarn start`: the Yarn 1.x in the base image exits on `SIGTERM` without waiting, so every update becomes a `SIGKILL`. A clean stop logs `SIGTERM received. Shutting down gracefully...`.
  - **A manager that is down for more than about 40 s stops every bot**, and they come back only once the manager is up. Raise `SHARD_SELF_STOP_MS` and `SHARD_HANDOVER_MS` together to survive longer outages, at the cost of a slower recovery after a crash.
  - The manager keeps its assignments in Redis (`REDIS_URL`, the same Redis as the bot; never share it between two bots). A bot that stops cleanly also releases its shards there, so restarting both in one deploy needs no wait. The record counts for 90 s after the manager stops. Without it (no `REDIS_URL`, Redis down, a changed shard count, the first deploy with this feature) new bots wait up to 90 s; then restart the manager first and the bot 90 s later.
  - While Redis is down the manager gives out no new shards for up to 90 s, then goes on without a record. Running bots are not affected.
  - Update the manager first when the release changes `packages/shardclient`.
  - The bot service needs a restart policy of `any` or `on-failure`.
- Right after a bot restarts, dashboard member and player requests (and channel and role lists when their Redis copy has expired) can fail with 502 `bot_timeout` for a few seconds. The bot subscribes to Redis before it logs in, and until a guild is in its cache the responder ignores requests for it (only the process that owns a guild may reply), so data-api waits out its timeout (`apps/bot/src/lib/redisResponder.ts`, `apps/data-api/src/services/guildDataHub.ts`). This is expected and clears once the guilds arrive.
- shardmanager tracks assignments and failures with `ShardRegistry` and reports them through `DiscordNotifier` to `DISCORD_WEBHOOK_URL` (`apps/shardmanager/src/utils/discordNotifier.ts`): one status message that is edited in place, plus a new message when shards stay down (30 s after a lost connection, 2 min after a clean bot shutdown) and when they recover.

## Redis message signing: modes and key rotation

bot, data-api and notifier read `REDIS_ENVELOPE_MODE`. Any other value than the three below stops the app at startup.

| Mode | Sends | Accepts |
|---|---|---|
| `compat` (default outside production) | v1 | v1, v2 |
| `v2` | v2 | v1, v2 |
| `strict` (production default when unset) | v2 | v2 only |

A v1 signature covers only the body, so a captured message can be sent again later or on another channel. A v2 signature also covers the channel and the time: messages older than 60 seconds are rejected, and pending keys and the incident notice have their own longer limits. Replays are blocked only once every app runs `strict`.

1. Before you deploy a release that defaults to `strict`, set `REDIS_ENVELOPE_MODE=v2` on all three apps. Earlier releases read the same variable, so old and new processes both send and accept v2 while they run side by side. With the mode unset during a rollout, the new processes drop every v1 message that older processes still send, and a `(legacy)` line appears in their rejection logs.
2. When no older release is running, set `REDIS_ENVELOPE_MODE=strict` on all three, or unset the variable. An incident notice posted before this step becomes unreadable, so post it again if it is still needed.

- Before rolling back to a release without v2 support, set the mode back to `compat` everywhere. Older releases cannot read v2 messages.
- v2 compares clocks between hosts. Keep them synchronized (NTP). `(expired)` in a rejection log means a stale message or clock drift, `(legacy)` means an app still sends v1 to a `strict` one, and `(signature)` means the keys differ.
- The bot runs a given `requestId` only once within two minutes, in every mode.

To rotate the signing key without dropping messages, change all three apps at each step (when `REDIS_AUTH_KEY` is unset, the current key is `AUTH_KEY`):

1. Keep the current key in `REDIS_AUTH_KEY` and put the new key in `REDIS_AUTH_KEY_PREVIOUS`. Every app now accepts both.
2. Swap them: the new key in `REDIS_AUTH_KEY`, the old one in `REDIS_AUTH_KEY_PREVIOUS`.
3. Remove `REDIS_AUTH_KEY_PREVIOUS`.

## Shutdown order

- **bot** (`apps/bot/src/core/shutdown.ts`): refuse new interactions and messages → close the health server → save Lavalink node sessions to Redis → clean up the Lavalink handler and audio listeners → stop the shared Redis subscription (`container.redisSubscribers`) → stop state owners in `container.stoppables` (flush pending writes, clear timers; capped at 3 s by `apps/bot/src/lib/lifecycle.ts`) → flush the pending-write journal → disconnect the database and close the gateway client together → destroy the shard client → release the shards in Redis → disconnect Redis → flush Sentry.
- **data-api** (`apps/data-api/src/shutdown.ts`): refuse new requests and end SSE streams → wait for running requests → stop the four schedulers (horoscope, memory tidy, ISRC enrichment, data retention) → stop the hubs (player, bot-profile, greeting, guild-data, player-web, playlist-import, jtc, security, bot-admin, panel, giveaway, ticket) → disconnect Redis → disconnect the database.
- **shardmanager** (`apps/shardmanager/src/server.ts`): destroy the registry → close Fastify.
- **storage** (`apps/storage/src/index.ts`): close Fastify. It has a local volume only, with no database or other connection.
- **notifier** (`apps/notifier/src/shutdown.ts`): stop the pollers and close Fastify → wait for running requests and polls, then for alerts being sent → stop the hub → disconnect Redis → disconnect the database. The last 3 s of the total are kept for closing connections, and alerts still being sent at that point are lost.

Session save happens before Redis disconnects on purpose: changing the bot's order loses player sessions across a restart.

Music keeps playing while the bot restarts. The bot leaves its Lavalink players alone and closes the gateway with a resumable code, so it stays in its voice channels. The next process has 300 s to take the players over (`RESUME_TIMEOUT_SECONDS`), which covers a deploy that also restarts the shard manager. Discord drops the voice state after about 90 to 120 s; the bot then rejoins and continues from the position the song stopped at, if someone is still in the channel. Once the 300 s are over, songs are restored from Redis at the estimated position. A bot that is stopped for good therefore stays in the voice channel for up to about two minutes.

bot, data-api and notifier limit each step and stop after `SHUTDOWN_TIMEOUT_MS` in total (default 9 s, just under Docker's default `stop_grace_period` of 10 s). Keep it below the service's `stop_grace_period`: raise both together to give work in progress more time.

## Lavalink outbound access

The bot refuses song links that point or resolve to an internal address (`apps/bot/src/features/music/application/queryGuard.ts`). Lavalink resolves the name again and follows redirects by itself, so that check cannot stop DNS rebinding or a redirect to an internal host. Block outbound traffic from the Lavalink container to private, loopback, link-local and metadata addresses, except the hosts it needs, such as the TTS router.

## What the in-memory fallback means

- data-api's `sharedCache` falls back to a process-local `Map` when Redis is unavailable (`apps/data-api/src/utils/cache.ts`). Cached entries are lost on restart, and with several replicas each instance keeps its own copy.
- bot, data-api and notifier start without Redis and keep retrying in the background. Subscriptions resume by themselves once it is back (`packages/utils/src/redisSubscriber.ts`). A bot that waits more than 5 s for Redis at startup does not resume the previous Lavalink sessions.
- While the bot's shared Redis subscription is down, only the dashboard integrations time out (`apps/bot/src/core/redisSubscribers.ts`). During an incident this looks like "the bot is alive but the dashboard cannot reach it".

## Health checks

| App | Endpoint | Container check (`Dockerfile`) | Source |
|---|---|---|---|
| bot | `GET /` on `HEALTH_PORT` (default 8080), 200 or 503 | HTTP 200 | `apps/bot/src/core/healthServer.ts` |
| crawler | `GET /health` (unauthenticated; `/v1/status` requires the auth key) | HTTP ok | `apps/crawler/src/routes/health.ts` |
| data-api | `GET /api/health`, `GET /dashboard` (unauthenticated HTML shell; `/v1/status` requires the auth key) | HTTP ok | `apps/data-api/src/routes/index.ts`, `apps/data-api/src/plugins/auth.ts` |
| shardmanager | `GET /api/health` returns `{ ok: true }`, unauthenticated | TCP connect to 3001 | `apps/shardmanager/src/routes/api/health/health.ts` |
| dashboard | none | TCP connect to 3000 | `Dockerfile` |
| storage | `GET /health` returns `{ ok: true }`. Unauthenticated paths are `/health` and public object GET | HTTP ok | `apps/storage/src/routes/health.ts`, `apps/storage/src/routes/objects.ts` |
| notifier | `GET /health` returns `{ ok: true }`. Unauthenticated paths are `/health` and the platform callback routes | HTTP ok | `apps/notifier/src/routes/health.ts`, `apps/notifier/src/routes/pubsub.ts`, `apps/notifier/src/routes/eventsub.ts` |

The bot answers 503 until it is first ready. After that it judges each shard's gateway status and answers 503 once any shard has been disconnected for 2 minutes, so a brief reconnect does not trigger a restart loop (`apps/bot/src/core/healthServer.ts`).
