# Facebook service

Channel adapter for Facebook Messenger, Instagram direct messages, and comments on Page publications.
It sends and receives through the Graph API. It does not decide workspace,
hours, or which assistant should answer. That stays in `taku-backend` once
the two are connected.

Production port, when deployed: `3170` (`api.fb.taku.lat`). Local default: `3011`.

Deployed by `.github/workflows/deploy-fb-service-cloudcluster.yml` on pushes to
`taku-deployment` that touch this app. The workflow writes `.env` from the
`TAKU_FB_SERVICE_ENV_FILE` GitHub secret (it must set `REPLY_MODE=backend`),
requests the `api.fb.taku.lat` certificate, runs the service with PM2 as
`taku-fb-service`, and fails if `/health` does not answer. Run it by hand from
the Actions tab once the secret exists.

## Modes

`REPLY_MODE=local` (default)

- Messenger: if the page has `messengerEnabled` and `messengerReplyText`, send that text.
- Publications: reply when a saved rule matches the post. A rule names one or more post ids, or explicitly sets `matchAllPosts`. Keywords are optional. Nested replies are ignored unless `topLevelOnly` is false.
- Comments written by the Page itself are ignored, so a reply does not answer itself.

`REPLY_MODE=backend`

- Do not answer locally.
- Forward each Messenger message and publication comment to `TAKU_BACKEND_URL`.
- `taku-backend` answers later by calling the send endpoints below.

The backend webhook is signed the same way `taku-backend` already checks WhatsApp webhooks:

```http
X-Timestamp: 1767225600
X-Signature: hmac_sha256(timestamp + "." + jsonBody, TAKU_BACKEND_WEBHOOK_SECRET)
x-fb-service-secret: TAKU_BACKEND_WEBHOOK_SECRET
```

`taku-backend` stores Messenger messages from `POST /api/webhooks/facebook` in its inbox. Publication comments are acknowledged but not handled there yet. Connect a Page through `PUT /api/facebook-pages/:pageId` on `taku-backend`, which forwards the token here.

## Setup

```bash
pnpm install
cp apps/fb-service/.env.example apps/fb-service/.env
pnpm dev:taku-fb
```

Meta app webhook:

- Callback URL: `https://api.fb.taku.lat/webhooks/facebook`
- Verify token: `FACEBOOK_VERIFY_TOKEN`
- Subscribe the Page to `messages` and `feed`, and the Instagram product to `messages`
- Instagram: link the professional account to the Page and save its id with `PUT /v1/pages/:pageId` (`instagramAccountId`). Instagram messages are only forwarded in `REPLY_MODE=backend`.
- Page token permissions: `pages_messaging`, `pages_read_engagement`, `pages_manage_engagement`, `pages_manage_metadata`, plus `instagram_basic` and `instagram_manage_messages` for Instagram

Set `FACEBOOK_APP_SECRET` so `POST` webhooks must carry `X-Hub-Signature-256`. `FACEBOOK_SKIP_SIGNATURE_CHECK=true` is only for local fixtures.

## Service API

All `/v1` routes require `x-api-key: SERVICE_API_KEY`. Page tokens are stored locally and are not returned by the API.

```bash
curl -X PUT http://127.0.0.1:3011/v1/pages/123456 \
  -H 'content-type: application/json' \
  -H 'x-api-key: replace-with-a-long-random-api-key' \
  -d '{"label":"TAKU","accessToken":"PAGE_TOKEN","messengerEnabled":true,"messengerReplyText":"Hola, te leemos."}'

curl -X POST http://127.0.0.1:3011/v1/publication-rules \
  -H 'content-type: application/json' \
  -H 'x-api-key: replace-with-a-long-random-api-key' \
  -d '{"pageId":"123456","postIds":["123456_789"],"keywords":["precio"],"replyText":"Te pasamos el precio por Messenger."}'
```

Send endpoints for `taku-backend`:

- `POST /v1/messenger/messages` with `{ "pageId", "recipientId", "text" }`
- `POST /v1/instagram/messages` with `{ "pageId", "recipientId", "text" }` (the Page needs `instagramAccountId`)
- `POST /v1/comments/replies` with `{ "pageId", "commentId", "text" }`

`GET /health` and `GET /v1/status` report `replyMode` and whether the backend webhook is configured.
