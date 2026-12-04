# notifier agent instructions (`apps/notifier`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `apps/notifier/src/` unless they start with `apps/` or `packages/`.

## Layout

- Stream alerts (YouTube, Twitch, Chzzk) are sent to Discord webhooks. `services/` holds one module per source: `youtubeWebSub.ts` / `youtubeScheduler.ts`, `twitchApi.ts` / `twitchScheduler.ts`, `chzzkApi.ts` / `chzzkPoller.ts`. Shared loop: `pollingLoop.ts`. Delivery: `dispatcher.ts`.
- `routes/pubsub.ts` (YouTube WebSub) and `routes/eventsub.ts` (Twitch EventSub) are the only unauthenticated routes besides health. Both verify the callback HMAC before trusting a body.
- `services/webhookHub.ts` is a Redis request/reply hub: webhook creation needs the bot token, so the bot owning the guild creates the webhook.

## Env and secrets

- Env schema: `config/env.ts`. The auth key is `NOTIFIER_AUTH_KEY ?? AUTH_KEY`. Startup fails closed without one (`config/env.test.ts`).
- Webhook tokens are encrypted at rest (`services/secretStorage.ts`) with the first of `DATA_ENCRYPTION_KEY`, `AUTH_KEY`, `NOTIFIER_AUTH_KEY` that is set. **When rotating `AUTH_KEY`, put the old value in `DATA_ENCRYPTION_KEY`**, or existing rows can't be decrypted.
- Push delivery is opt-in per source. WebSub needs `NOTIFIER_PUBLIC_URL` + `YOUTUBE_HUB_SECRET` (otherwise RSS polling only). EventSub needs the Twitch client ID/secret, the public URL and `TWITCH_EVENTSUB_SECRET` (20–100 chars). `CHZZK_POLLING_ENABLED` turns off only on the exact string `'false'`, so don't switch it to `z.coerce.boolean()`.

## Run and test

- Start: `yarn workspace @sirubot/notifier build && yarn workspace @sirubot/notifier start`. Port 3004. Health: `GET /health`.
- Without `DATABASE_URL` the social worker is disabled. Without Redis it keeps state in process memory (one replica only). Subscribing a channel needs a running bot to create the webhook.
- Only data-api calls it; the dashboard goes through data-api's `/v1/guilds/:guildId/social/*` proxy.
- WebSub and EventSub callbacks need a public URL, so locally only RSS and Chzzk polling run.
- Single test: `yarn workspace @sirubot/notifier test src/config/env.test.ts`.
