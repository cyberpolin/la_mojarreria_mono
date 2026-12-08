# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/taku-wa-web/Dockerfile .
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
    pnpm install --offline --frozen-lockfile --prod --filter "@taku/wa-web..."

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@taku/wa-web..."
ARG NEXT_PUBLIC_TAKU_WA_API_BASE_URL
ARG NEXT_PUBLIC_TAKU_WA_HEALTH_URL
ARG NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY
ENV NEXT_PUBLIC_TAKU_WA_API_BASE_URL=$NEXT_PUBLIC_TAKU_WA_API_BASE_URL \
    NEXT_PUBLIC_TAKU_WA_HEALTH_URL=$NEXT_PUBLIC_TAKU_WA_HEALTH_URL \
    NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY=$NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY \
    NODE_ENV=production
RUN pnpm --filter "@taku/wa-web" build && rm -rf apps/taku-wa-web/.next/cache && mkdir -p apps/taku-wa-web/public

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3004
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
WORKDIR /repo/apps/taku-wa-web
COPY --from=prod-deps --chown=node:node /repo/apps/taku-wa-web/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/taku-wa-web/package.json /repo/apps/taku-wa-web/next.config.mjs ./
COPY --from=build --chown=node:node /repo/apps/taku-wa-web/public ./public
COPY --from=build --chown=node:node /repo/apps/taku-wa-web/.next ./.next
USER node
EXPOSE 3004
CMD ["node_modules/.bin/next", "start"]
