# shardmanager agent instructions (`apps/shardmanager`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `apps/shardmanager/src/` unless they start with `apps/` or `packages/`. Overview: `apps/shardmanager/README.md`.

## Layout

- Bot processes connect over WebSocket (`routes/ws/index.ts`) and receive shard IDs. `core/shardRegistry.ts` owns the assignment state. The dashboard reads shard status over HTTP (`routes/api/shards/`).
- The WS message types and zod schemas live in `packages/shardclient/src/ws-types/`, shared with the bot. Change the protocol there, never with local types here.

## Env and behavior

- Env schema: `config/env.ts`. `SHARD_COUNT` is `auto` or a positive integer. `SHARDS_PER_PROCESS` defaults to 5.
- `SHARD_HANDOVER_MS` (default 90 s): how long a lost process keeps its shards, counted from its last heartbeat. It must exceed `SHARD_SELF_STOP_MS` (the bot's value, default 60 s) by more than 20 s, or the manager refuses to start. Only a voluntary close (code 4100, or 1005 from older bots) frees shards at once.
- `ALLOCATION_GRACE_MS` (default 90 s, never below the handover time) holds back new assignments right after startup, because a restarted manager does not know which bots still run. It is skipped when Redis holds a record that can be trusted.
- `REDIS_URL` (optional, must be the bot's Redis): `core/shardLedger.ts` keeps the assignments in the hash `sirubot:shard-assignments`. Format and release script: `packages/shardclient/src/assignments.ts`. Rules that keep one shard out of two processes:
  - Record before `IDENTIFY_ACK`. If the write fails, hold the shards back until `LEDGER_TRUST_MS` (90 s) after the last successful refresh, when a restarted manager would ignore the old record anyway.
  - `meta.validUntil` marks the record as complete. Write it only when every running bot is known: after a trusted start, or once the grace period is over.
  - Stop the ledger before closing Fastify. The sockets it closes report 1005, which otherwise means a voluntary release.
- The HTTP key is `AUTH_KEY` (no per-app override). The dashboard sends it as `SHARD_MANAGER_AUTH_KEY`, with no fallback. `/api/health` is the only unauthenticated path.
- Discord alerts (`utils/discordNotifier.ts`, `DISCORD_WEBHOOK_URL`): routine changes edit one status message per manager run. A new message is only for a shard that is not ready again in time (30 s after a drop, 2 min after a clean shutdown, at once on a heartbeat timeout) and for its recovery. A re-identified bot counts as ready, because it does not report `ready` again.
- An empty assignment (`NoShardsAvailableError` on the bot side) is normal during rolling updates.

## Run and test

- Start: `yarn workspace @sirubot/shardmanager build && yarn workspace @sirubot/shardmanager start`. Port 3001. Env: `DISCORD_TOKEN`, `AUTH_KEY`.
- Only production bots (`NODE_ENV=production`) connect; a dev bot runs standalone on shard 0. To test assignment, run a bot with `NODE_ENV=production`, `SHARD_MANAGER_URL` and the same `AUTH_KEY`.
- Single test: `yarn workspace @sirubot/shardmanager test src/routes/api/shards/[id].test.ts`. A protocol change also needs the shardclient tests (`packages/shardclient`).
