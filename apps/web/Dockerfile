# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/web/Dockerfile .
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
    pnpm install --offline --frozen-lockfile --prod --filter "@mojarreria/web..."

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@mojarreria/web..."
ARG NEXT_PUBLIC_ENV
ARG NEXT_PUBLIC_WEB_URL
ARG NEXT_PUBLIC_KEYSTONE_GRAPHQL_URL
ARG NEXT_PUBLIC_MOJARRERIA_WA_API_BASE_URL
ARG NEXT_PUBLIC_MOJARRERIA_WA_API_KEY
ARG NEXT_PUBLIC_MOJARRERIA_WA_CLIENT_DOMAIN
ARG NEXT_PUBLIC_PAPAS_GRATIS_URL
ENV NEXT_PUBLIC_ENV=$NEXT_PUBLIC_ENV \
    NEXT_PUBLIC_WEB_URL=$NEXT_PUBLIC_WEB_URL \
    NEXT_PUBLIC_KEYSTONE_GRAPHQL_URL=$NEXT_PUBLIC_KEYSTONE_GRAPHQL_URL \
    NEXT_PUBLIC_MOJARRERIA_WA_API_BASE_URL=$NEXT_PUBLIC_MOJARRERIA_WA_API_BASE_URL \
    NEXT_PUBLIC_MOJARRERIA_WA_API_KEY=$NEXT_PUBLIC_MOJARRERIA_WA_API_KEY \
    NEXT_PUBLIC_MOJARRERIA_WA_CLIENT_DOMAIN=$NEXT_PUBLIC_MOJARRERIA_WA_CLIENT_DOMAIN \
    NEXT_PUBLIC_PAPAS_GRATIS_URL=$NEXT_PUBLIC_PAPAS_GRATIS_URL \
    NODE_ENV=production
RUN pnpm --filter "@mojarreria/web" build && rm -rf apps/web/.next/cache && mkdir -p apps/web/public

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3001
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
WORKDIR /repo/apps/web
COPY --from=prod-deps --chown=node:node /repo/apps/web/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/web/package.json /repo/apps/web/next.config.mjs ./
COPY --from=build --chown=node:node /repo/apps/web/public ./public
COPY --from=build --chown=node:node /repo/apps/web/.next ./.next
USER node
EXPOSE 3001
CMD ["node_modules/.bin/next", "start"]
