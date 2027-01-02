# notifier agent instructions (`apps/notifier`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `apps/notifier/src/` unless they start with `apps/` or `packages/`.

## Layout

- Stream alerts (YouTube, Twitch, Chzzk) are sent to Discord webhooks. `services/` holds one module per source: `youtubeWebSub.ts` / `youtubeScheduler.ts`, `twitchApi.ts` / `twitchScheduler.ts`, `chzzkApi.ts` / `chzzkPoller.ts`. Shared loop: `pollingLoop.ts`. Delivery: `dispatcher.ts`. A 404 backs off like other errors and only the third in a row starts the 6-hour cooldown (`nextNotFoundState`).
- `routes/pubsub.ts` (YouTube WebSub) and `routes/eventsub.ts` (Twitch EventSub) are the only unauthenticated routes besides health. Both verify the callback HMAC before trusting a body. WebSub accepts `sha1=` as well as `sha256=`: Google's hub follows PubSubHubbub 0.4, which signs with SHA-1, so don't drop it.
- A lost alert is unrecoverable once `SocialEventLog` has its row: `dispatcher.accept` throws until lookup and record succeed, and callers must retry (callbacks answer 503, Chzzk keeps its state, the RSS audit skips its marker). Shutdown order and time cap: `shutdown.ts`.
- `services/webhookHub.ts` is a Redis request/reply hub: webhook creation needs the bot token, so the bot owning the guild creates the webhook.

## Env and secrets

- Env schema: `config/env.ts`. The auth key is `NOTIFIER_AUTH_KEY ?? AUTH_KEY`. Startup fails closed without one (`config/env.test.ts`).
- Webhook tokens are encrypted at rest (`services/secretStorage.ts`) with `DATA_ENCRYPTION_KEY`, which production requires (`config/env.ts`). `DATA_ENCRYPTION_KEY_PREVIOUS`, `AUTH_KEY` and `NOTIFIER_AUTH_KEY` only decrypt older rows; startup re-seals plaintext and old-key rows with the primary key (`resealWebhookTokens`). Outside production, a missing `DATA_ENCRYPTION_KEY` falls back to the auth key for sealing.
- `DELETE /v1/guilds/:guildId/social/subscriptions` removes every subscription of a guild and its webhooks; data-api calls it when it purges a guild.
- Push delivery is opt-in per source. WebSub needs `NOTIFIER_PUBLIC_URL` + `YOUTUBE_HUB_SECRET` (otherwise RSS polling only). EventSub needs the Twitch client ID/secret, the public URL and `TWITCH_EVENTSUB_SECRET` (20–100 chars). `CHZZK_POLLING_ENABLED` turns off only on the exact string `'false'`, so don't switch it to `z.coerce.boolean()`.

## Run and test

- Start: `yarn workspace @sirubot/notifier build && yarn workspace @sirubot/notifier start`. Port 3004. Health: `GET /health`.
- Without `DATABASE_URL` the social worker is disabled. Without Redis it keeps state in process memory (one replica only). Subscribing a channel needs a running bot to create the webhook.
- Only data-api calls it; the dashboard goes through data-api's `/v1/guilds/:guildId/social/*` proxy.
- WebSub and EventSub callbacks need a public URL, so locally only RSS and Chzzk polling run.
- Single test: `yarn workspace @sirubot/notifier test src/config/env.test.ts`.
