# Running the monorepo with Docker

Every deployable app has its own `apps/<app>/Dockerfile`, built from the repo
root so it can use the shared `pnpm-lock.yaml`. `docker-compose.yml` runs them
all together with a local Postgres.

```sh
docker compose up --build -d            # whole stack
docker compose up --build -d taku-site  # one app + what it depends on
docker compose logs -f taku-backend
docker compose down                     # stop (data volumes are kept)
docker compose down -v                  # stop and wipe all local data
```

Building one image by hand: `docker build -f apps/taku-backend/Dockerfile .`

## Ports

Each container listens on the same port it is published on, so the browser
uses `http://localhost:<port>` and containers call each other at
`http://<service>:<port>`.

| Service              | Port | Notes                                  |
| -------------------- | ---- | -------------------------------------- |
| postgres             | 5433 | host port; 5432 inside the network     |
| api (Keystone)       | 3000 | runs `prisma migrate deploy` on start  |
| web                  | 3001 |                                        |
| bot-service          | 3002 |                                        |
| taku-web             | 3003 |                                        |
| taku-wa-web          | 3004 |                                        |
| taku-bot-web         | 3005 |                                        |
| taku-site            | 3006 |                                        |
| taku-restaurant-site | 3007 |                                        |
| taku-api-service     | 3010 |                                        |
| fb-service           | 3011 |                                        |
| wa-service           | 3130 | 3001 in `pnpm dev`; moved to avoid web |
| taku-restaurant-api  | 3160 |                                        |
| taku-backend         | 4000 |                                        |

`apps/mobile` (Expo) is not containerised.

## Configuration

- **Secrets** come from each app's own `.env` (optional; loaded via
  `env_file`). Images never contain `.env` files (see `.dockerignore`).
- **URLs, ports and data paths** are set in `docker-compose.yml` and override
  the `.env` values, because production URLs in those files would point
  containers at production.
- **`NEXT_PUBLIC_*`** values are inlined into the browser bundle at build time,
  so they are build args. Change one, then `docker compose build <app>`.
  Key-like ones are read from the root `.env`:
  `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY`, `NEXT_PUBLIC_MOJARRERIA_WA_API_KEY`,
  `NEXT_PUBLIC_TAKU_API_KEY`, `NEXT_PUBLIC_TAKU_BACKEND_API_KEY`,
  `NEXT_PUBLIC_TAKU_KIOSK_EMAIL`, `NEXT_PUBLIC_TAKU_KIOSK_PASSWORD`,
  `NEXT_PUBLIC_PAPAS_GRATIS_URL`, `NEXT_PUBLIC_ENV`.
- `API_SEED_ON_START=true` (root `.env`) runs `apps/api/scripts/seed-prod.js`
  after migrations, like the Railway deploy.

## Local frontends against production backends

> Every write goes to **production data**: real customers, WhatsApp numbers,
> bots and payments. Prefer read-only flows and test accounts.

`docker-compose.prod-backends.yml` replaces each backend with a small nginx
proxy that keeps the same service name and local port and forwards to the prod
domain. Frontends keep their `localhost` URLs, so nothing needs rebuilding or
reconfiguring.

```sh
pnpm prod-backends           # Docker frontends + prod proxies
pnpm prod-backends:proxies   # proxies only; run frontends with `pnpm dev`
pnpm docker:up               # back to the fully local stack
```

| Local                | Production                          | Override in root `.env`    |
| -------------------- | ----------------------------------- | -------------------------- |
| localhost:3000 (api) | https://api.lamojarreria.com        | `PROD_API_HOST`            |
| localhost:4000/api   | https://api.taku.lat/api            | `PROD_TAKU_BACKEND_HOST`   |
| localhost:3130 (WA)  | https://api.wa.taku.lat             | `PROD_WA_HOST`             |
| localhost:3002 (bot) | https://api.bot.taku.lat            | `PROD_BOT_HOST`            |
| localhost:3160/api   | https://api.restaurant.taku.lat/api | `PROD_RESTAURANT_API_HOST` |

For MOJARRERIA's WhatsApp/bot services set `PROD_WA_HOST=api.wa.lamojarreria.com`
and `PROD_BOT_HOST=api.bot.lamojarreria.com`.

How it gets past prod CORS without changing prod: requests from a browser are
sent upstream with the prod site as `Origin` (e.g. `https://taku.lat`), and the
proxy answers CORS itself, only for `localhost`/`127.0.0.1` pages. Proxies are
published on `127.0.0.1` only, so other machines on the network can't use them.
Websockets (inbox realtime) are proxied too.

With `pnpm dev`, check each frontend's `.env.local` points at the local ports
above. For example, `apps/taku-wa-web/.env` uses `localhost:3001` for WA (the
non-Docker port), which must become `localhost:3130`.

Not proxied (no prod counterpart, or legacy): `postgres`, `fb-service`,
`taku-api-service`, `taku-web`. They are skipped in this mode; add
`--profile local-backends` to start them anyway.

## Data

JSON stores, WhatsApp sessions and Postgres live in named volumes
(`docker volume ls | grep la_mojarreria`), so they survive rebuilds.

## Image layout

All Dockerfiles share one pattern: `pnpm fetch` from the lockfile (a layer
shared by every image), a `prod-deps` stage with
`pnpm install --prod --frozen-lockfile --filter <app>...`, a `build` stage,
and a slim runtime running as the `node` user. The Keystone `api` image keeps
the full built workspace because Keystone needs the Prisma CLI, the generated
client and `.keystone` at runtime.
