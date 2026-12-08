# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/taku-restaurant-site/Dockerfile .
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
    pnpm install --offline --frozen-lockfile --prod --filter "@taku/restaurant-site..."

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@taku/restaurant-site..."
ARG NEXT_PUBLIC_TAKU_RESTAURANT_SITE_URL
ARG NEXT_PUBLIC_TAKU_RESTAURANT_API_BASE_URL
ENV NEXT_PUBLIC_TAKU_RESTAURANT_SITE_URL=$NEXT_PUBLIC_TAKU_RESTAURANT_SITE_URL \
    NEXT_PUBLIC_TAKU_RESTAURANT_API_BASE_URL=$NEXT_PUBLIC_TAKU_RESTAURANT_API_BASE_URL \
    NODE_ENV=production
RUN pnpm --filter "@taku/restaurant-site" build && rm -rf apps/taku-restaurant-site/.next/cache && mkdir -p apps/taku-restaurant-site/public

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3007
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
WORKDIR /repo/apps/taku-restaurant-site
COPY --from=prod-deps --chown=node:node /repo/apps/taku-restaurant-site/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/taku-restaurant-site/package.json /repo/apps/taku-restaurant-site/next.config.mjs ./
COPY --from=build --chown=node:node /repo/apps/taku-restaurant-site/public ./public
COPY --from=build --chown=node:node /repo/apps/taku-restaurant-site/.next ./.next
USER node
EXPOSE 3007
CMD ["node_modules/.bin/next", "start"]
