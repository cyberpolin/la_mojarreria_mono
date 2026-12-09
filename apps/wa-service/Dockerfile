# syntax=docker/dockerfile:1.7
# Build from the repo root:  docker build -f apps/wa-service/Dockerfile .
ARG NODE_VERSION=22.23.5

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
    pnpm install --offline --frozen-lockfile --prod --filter "@mojarreria/wa-service..."

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@mojarreria/wa-service..."
RUN pnpm --filter "@mojarreria/wa-service" build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3130
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
WORKDIR /repo/apps/wa-service
COPY --from=prod-deps --chown=node:node /repo/apps/wa-service/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/wa-service/package.json ./
COPY --from=build --chown=node:node /repo/apps/wa-service/dist ./dist
RUN mkdir -p data auth && chown node:node data auth
USER node
EXPOSE 3130
CMD ["node", "dist/index.js"]
