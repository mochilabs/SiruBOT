# crawler agent instructions (`apps/crawler`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `apps/crawler/src/` unless they start with `apps/` or `packages/`.

## Layout

- Reading other people's sites belongs here; our own data, the bot relay, LLM and rendering stay in data-api. Charts are read on a schedule, so callers never trigger a request to the chart sites. The other lookups run on request.
- `providers/`: lyrics (LRCLIB, YouTube captions, Netease, Lrcmux, matching), YouTube chapters and suggestions, FlightStats, the raw horoscope. `utils/serveCached.ts` adds the in-memory TTL cache, in-flight de-duplication and circuit breaker; lyrics and the horoscope are not cached here (data-api stores them).
- Response schemas for callers are in `packages/utils/src/crawlerContract.ts`. Search names and lyrics cache keys are in `lyricsQuery.ts`, shared with data-api: changing `providers/lyricsMatch.ts`, `providers/artistSound.ts`, `lyricsQuery.ts` or `splitNames` (`@sirubot/utils/trackNames`) needs a new `MATCH_RULES_VERSION` in `lyricsQuery.ts`.
- `sources/`: one `ChartSource` per site (`melon.ts`, `genie.ts`, `apple.ts`), a pure parser plus the page list. `services/chartStore.ts` refreshes them, rejects a result with fewer than 90 songs (the page layout probably changed) and drops a chart older than 24 hours. `routes/charts.ts`: `GET /v1/charts/:id`.
- This service never searches YouTube. The bot finds a chart song when somebody plays it and keeps the result in the `ChartTrack` table (`apps/bot/src/features/music/application/chartTracks.ts`, rules in `packages/utils/src/chartMatch.ts`).
- The chart ids, labels and response schema are in `packages/utils/src/charts.ts`, shared with the bot. Adding a chart means one entry there and one source here.
- The bot calls this service directly (`apps/bot/src/services/crawlerClient.ts`: charts, chapters, suggestions, flight status). data-api calls it for lyrics and the horoscope (`apps/data-api/src/providers/crawlerClient.ts`).
- `services/chartDb.ts` saves each chart in the `MusicChart` table, so a restart serves the saved copy and does not read the sites again before the next refresh is due. Without `DATABASE_URL`, or before the bot has applied the migration, charts are in memory only. Lookup caches and cooldowns are always in memory.

## Rules

- Chart sources: Apple publishes a JSON feed per country (`apple.ts`; Korea, Japan, the US and the UK are on). Melon and Genie disallow general crawlers in `robots.txt`; reading them is the owner's decision. Keep the request rate low (hourly, pages 2 seconds apart), and never send them through a proxy, add browser impersonation or use other ways around a block.
- The outbound proxy pool (`utils/proxyPool.ts`) is for YouTube caption and chapter lookups only. Do not extend it to another site.

## Env

- Env schema: `config/env.ts`. The auth key is `CRAWLER_AUTH_KEY ?? AUTH_KEY`; startup fails without one. `CHART_REFRESH_MINUTES` defaults to 60 (minimum 30). `LYRICS_{LRCLIB,CAPTIONS,NETEASE,LRCMUX}_ENABLED=false` switches a lyrics provider off.
- `OUTBOUND_PROXY_URLS` (default `direct`) lists the routes YouTube caption and chapter lookups leave through: `direct` and HTTP proxy URLs, comma-separated. `direct` entries go first, proxies take turns. The pool runs a whole lookup on one route and, on 429, 403 or a bot check (`assertNotBotChecked`), cools that route down for 15 minutes for that kind of lookup only and retries once on the next route; connection errors cool it for 1 minute. Search suggestions stay direct. In production the proxies are a separate WARP egress host set in the stack env (siru_infra); leave it at `direct` locally. `GET /v1/status` shows each route's cooldowns under `outbound`.

## Run and test

- Lyrics coverage: `yarn workspace @sirubot/crawler measure:lyrics` after a build (100 most played tracks from `DATABASE_URL`, or `--file=tracks.json`). It calls the real providers and stores nothing.
- Start: `yarn workspace @sirubot/crawler build && yarn workspace @sirubot/crawler start`. Port 3005. Health: `GET /health`. PostgreSQL is optional; no Redis.
- Single test: `yarn workspace @sirubot/crawler test src/sources/sources.test.ts`.
