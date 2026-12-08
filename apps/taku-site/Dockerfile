# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/taku-site/Dockerfile .
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time,
# so they are build args, not runtime env.
ARG NODE_VERSION=20.19.4

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@9.15.5 --activate
WORKDIR /repo
# Fetching from the lockfile alone keeps this download layer shared by every app image.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch
COPY . .

# Runtime dependencies only, pinned by the lockfile.
FROM base AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --prod --filter "@taku/site..."

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@taku/site..."
ARG NEXT_PUBLIC_TAKU_SITE_URL
ARG NEXT_PUBLIC_TAKU_BACKEND_API_BASE_URL
ARG NEXT_PUBLIC_TAKU_BACKEND_API_KEY
ARG NEXT_PUBLIC_TAKU_WA_WEB_URL
ARG NEXT_PUBLIC_TAKU_BOT_WEB_URL
ARG NEXT_PUBLIC_TAKU_KIOSK_EMAIL
ARG NEXT_PUBLIC_TAKU_KIOSK_PASSWORD
ARG NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY
ENV NEXT_PUBLIC_TAKU_SITE_URL=$NEXT_PUBLIC_TAKU_SITE_URL \
    NEXT_PUBLIC_TAKU_BACKEND_API_BASE_URL=$NEXT_PUBLIC_TAKU_BACKEND_API_BASE_URL \
    NEXT_PUBLIC_TAKU_BACKEND_API_KEY=$NEXT_PUBLIC_TAKU_BACKEND_API_KEY \
    NEXT_PUBLIC_TAKU_WA_WEB_URL=$NEXT_PUBLIC_TAKU_WA_WEB_URL \
    NEXT_PUBLIC_TAKU_BOT_WEB_URL=$NEXT_PUBLIC_TAKU_BOT_WEB_URL \
    NEXT_PUBLIC_TAKU_KIOSK_EMAIL=$NEXT_PUBLIC_TAKU_KIOSK_EMAIL \
    NEXT_PUBLIC_TAKU_KIOSK_PASSWORD=$NEXT_PUBLIC_TAKU_KIOSK_PASSWORD \
    NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY=$NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY \
    NODE_ENV=production
RUN pnpm --filter "@taku/site" build && rm -rf apps/taku-site/.next/cache && mkdir -p apps/taku-site/public

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3006
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
WORKDIR /repo/apps/taku-site
COPY --from=prod-deps --chown=node:node /repo/apps/taku-site/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/taku-site/package.json /repo/apps/taku-site/next.config.mjs ./
COPY --from=build --chown=node:node /repo/apps/taku-site/public ./public
COPY --from=build --chown=node:node /repo/apps/taku-site/.next ./.next
USER node
EXPOSE 3006
CMD ["node_modules/.bin/next", "start"]
