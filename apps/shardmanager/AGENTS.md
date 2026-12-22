# shardmanager agent instructions (`apps/shardmanager`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `apps/shardmanager/src/` unless they start with `apps/` or `packages/`. Overview: `apps/shardmanager/README.md`.

## Layout

- Bot processes connect over WebSocket (`routes/ws/index.ts`) and receive shard IDs. `core/shardRegistry.ts` owns the assignment state. The dashboard reads shard status over HTTP (`routes/api/shards/`).
- The WS message types and zod schemas live in `packages/shardclient/src/ws-types/`, shared with the bot. Change the protocol there, never with local types here.

## Env and behavior

- Env schema: `config/env.ts`. `SHARD_COUNT` is `auto` or a positive integer. `SHARDS_PER_PROCESS` defaults to 5.
- `SHARD_HANDOVER_MS` (default 90 s): how long a lost process keeps its shards, counted from its last heartbeat. It must exceed `SHARD_SELF_STOP_MS` (the bot's value, default 60 s) by more than 20 s, or the manager refuses to start. Only a voluntary close (code 4100, or 1005 from older bots) frees shards at once.
- `ALLOCATION_GRACE_MS` (default 90 s, never below the handover time) holds back new assignments right after startup, because a restarted manager does not know which bots still run.
- The HTTP key is `AUTH_KEY` (no per-app override). The dashboard sends it as `SHARD_MANAGER_AUTH_KEY`, with no fallback. `/api/health` is the only unauthenticated path.
- An empty assignment (`NoShardsAvailableError` on the bot side) is normal during rolling updates.

## Run and test

- Start: `yarn workspace @sirubot/shardmanager build && yarn workspace @sirubot/shardmanager start`. Port 3001. Env: `DISCORD_TOKEN`, `AUTH_KEY`.
- Only production bots (`NODE_ENV=production`) connect; a dev bot runs standalone on shard 0. To test assignment, run a bot with `NODE_ENV=production`, `SHARD_MANAGER_URL` and the same `AUTH_KEY`.
- Single test: `yarn workspace @sirubot/shardmanager test src/routes/api/shards/[id].test.ts`. A protocol change also needs the shardclient tests (`packages/shardclient`).
