# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/api/Dockerfile .
# Keystone + Prisma need the generated client, the .keystone admin build and the
# prisma CLI at runtime, so this image ships the built workspace instead of a
# pruned `pnpm deploy` output.
ARG NODE_VERSION=20.19.4

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.15.5 --activate
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@mojarreria/api..."
RUN pnpm --filter "@mojarreria/api" build

FROM base AS runtime
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /repo /repo
WORKDIR /repo/apps/api
RUN mkdir -p auth_info && chown node:node auth_info
USER node
EXPOSE 3000
# Apply pending migrations, optionally seed (same as the Railway deploy), then start.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy --schema=./schema.prisma && if [ \"$SEED_ON_START\" = \"true\" ]; then node ./scripts/seed-prod.js; fi && exec ./node_modules/.bin/keystone start"]
