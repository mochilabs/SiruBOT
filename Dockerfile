# Base configuration
FROM node:22-slim AS base

# Install build dependencies for native modules
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    gcc \
    git \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare yarn@4.19.0

# Pruned monorepo (dependencies only)
FROM base AS deps
WORKDIR /app

# Copy workspace configuration
COPY package.json yarn.lock turbo.json .yarnrc.yml ./
COPY patches ./patches

# Copy all package.json files to establish workspace structure
COPY apps/bot/package.json ./apps/bot/
COPY apps/dashboard/package.json ./apps/dashboard/
COPY apps/shardmanager/package.json ./apps/shardmanager/
COPY apps/data-api/package.json ./apps/data-api/
COPY apps/storage/package.json ./apps/storage/
COPY apps/notifier/package.json ./apps/notifier/
COPY apps/crawler/package.json ./apps/crawler/
COPY packages/app-kit/package.json ./packages/app-kit/
COPY packages/cards/package.json ./packages/cards/
COPY packages/isrc/package.json ./packages/isrc/
COPY packages/prisma/package.json ./packages/prisma/
COPY packages/shardclient/package.json ./packages/shardclient/
COPY packages/utils/package.json ./packages/utils/

# Install dependencies
RUN yarn install --immutable

# Builder base - includes all source files
FROM base AS builder
WORKDIR /app

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/.yarn ./.yarn
COPY --from=deps /app/package.json ./package.json
COPY --from=deps /app/yarn.lock ./yarn.lock
COPY --from=deps /app/turbo.json ./turbo.json
COPY --from=deps /app/.yarnrc.yml ./.yarnrc.yml
COPY --from=deps /app/patches ./patches

# Copy all source files
COPY tsconfig.json ./
COPY tsconfig.base.json ./
COPY scripts ./scripts
COPY apps ./apps
COPY packages ./packages
COPY resources ./resources

# Version info from build args
ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown

# Enable Turbo cache for Docker
ENV TURBO_TELEMETRY_DISABLED=1

# Generate Prisma client with correct binary targets
RUN cd packages/prisma && yarn run generate

# Build bot
FROM builder AS builder-bot
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/bot...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
RUN yarn workspaces focus @sirubot/bot --production

# Build dashboard
FROM builder AS builder-dashboard
# NEXT_PUBLIC_* 값은 빌드 시점에 번들에 인라인돼요. CI가 build-arg로 넘기고, 비어 있으면 코드의 폴백(요청 origin 등)을 써요.
ARG NEXT_PUBLIC_APP_URL=
ARG NEXT_PUBLIC_DISCORD_CLIENT_ID=
ARG NEXT_PUBLIC_SUPPORT_SERVER=
ARG NEXT_PUBLIC_TOS_URL=
ARG NEXT_PUBLIC_PRIVACY_POLICY_URL=
ARG NEXT_PUBLIC_SENTRY_DSN=
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT=
ARG SENTRY_RELEASE=unknown
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_DISCORD_CLIENT_ID=$NEXT_PUBLIC_DISCORD_CLIENT_ID \
    NEXT_PUBLIC_SUPPORT_SERVER=$NEXT_PUBLIC_SUPPORT_SERVER \
    NEXT_PUBLIC_TOS_URL=$NEXT_PUBLIC_TOS_URL \
    NEXT_PUBLIC_PRIVACY_POLICY_URL=$NEXT_PUBLIC_PRIVACY_POLICY_URL \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SENTRY_ENVIRONMENT=$NEXT_PUBLIC_SENTRY_ENVIRONMENT \
    SENTRY_RELEASE=$SENTRY_RELEASE
# .next/cache(Turbopack 빌드 캐시)는 이미지에 남기지 않고 캐시 마운트에만 둬요. 캐시가 유지되는 빌더에서는 변경 없는 재빌드가 8초대로 줄어요.
RUN --mount=type=cache,target=/app/.turbo \
    --mount=type=cache,target=/app/apps/dashboard/.next/cache \
    --mount=type=secret,id=sentry_auth_token \
    if [ -s /run/secrets/sentry_auth_token ]; then export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)"; fi && \
    yarn turbo run build --filter=@sirubot/dashboard...

# Build shardmanager
FROM builder AS builder-shardmanager
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/shardmanager...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
RUN yarn workspaces focus @sirubot/shardmanager --production

# Build data-api
FROM builder AS builder-data-api
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/data-api...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
# (data-api도 Prisma를 쓰므로 migrate에 필요한 prisma CLI는 dependencies에 유지됨)
RUN yarn workspaces focus @sirubot/data-api --production

# Build storage
FROM builder AS builder-storage
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/storage...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
RUN yarn workspaces focus @sirubot/storage --production

# Build notifier
FROM builder AS builder-notifier
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/notifier...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
RUN yarn workspaces focus @sirubot/notifier --production

# Build crawler
FROM builder AS builder-crawler
RUN --mount=type=cache,target=/app/.turbo \
    yarn turbo run build --filter=@sirubot/crawler...

# devDependencies 제거 — 프로덕션 node_modules를 작게 유지
RUN yarn workspaces focus @sirubot/crawler --production

# ====================
# Bot Production
# ====================
FROM node:22-slim AS bot
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# Copy built application
COPY --from=builder-bot --chown=sirubot:nodejs /app/apps/bot/dist ./dist
COPY --from=builder-bot --chown=sirubot:nodejs /app/apps/bot/package.json ./package.json

# Copy app emoji assets (PNG + committed id mapping) — AppEmojiManager가 부팅 시
# 미등록 이모지를 자동 업로드하고, emoji() 로더가 매핑을 읽어요.
COPY --from=builder-bot --chown=sirubot:nodejs /app/resources/emoji_replacement ./resources/emoji_replacement

# Copy workspace packages
COPY --from=builder-bot --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-bot --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot

# 봇 헬스 서버 HTTP 상태 확인 (bootstrap.ts의 HEALTH_PORT, 기본 8080) — TCP 연결만으로는
# 게이트웨이 장기 끊김(503)을 못 잡으므로 상태 코드까지 본다. 부팅 중 503은 start-period가 흡수.
HEALTHCHECK --interval=30s --timeout=10s --start-period=180s --retries=3 \
	CMD ["node", "-e", "require('http').get('http://127.0.0.1:'+(Number(process.env.HEALTH_PORT)||8080)+'/',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]

# 마이그레이션으로 실린 스키마 변경을 기동 시점에 적용해요 (수동 migrate 누락 방지). 마이그레이션 없는 변경은 CI의 schema-drift가 막아요.
# PID 1은 yarn이 아니라 node여야 해요. 이미지에 든 yarn 1.x는 SIGTERM을 받으면 바로 종료해서, 봇이 샤드를 반납하지 못하고 SIGKILL돼요.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy --config packages/prisma/prisma.config.ts && exec node --enable-source-maps dist/index.js"]

# ====================
# Dashboard Production
# ====================
FROM node:22-slim AS dashboard
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs

ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# Copy built Next.js application
COPY --from=builder-dashboard --chown=nextjs:nodejs /app/apps/dashboard/.next/standalone ./
COPY --from=builder-dashboard --chown=nextjs:nodejs /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=builder-dashboard --chown=nextjs:nodejs /app/apps/dashboard/public ./apps/dashboard/public

# Copy Prisma client
COPY --from=builder-dashboard --chown=nextjs:nodejs /app/packages/prisma/dist ./packages/prisma/dist

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
	CMD ["node", "-e", "require('net').connect(3000,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

CMD ["node", "apps/dashboard/server.js"]

# ====================
# Shardmanager Production
# ====================
FROM node:22-slim AS shardmanager
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# Copy built application
COPY --from=builder-shardmanager --chown=sirubot:nodejs /app/apps/shardmanager/dist ./dist
COPY --from=builder-shardmanager --chown=sirubot:nodejs /app/apps/shardmanager/package.json ./package.json

# Copy workspace packages
COPY --from=builder-shardmanager --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-shardmanager --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
	CMD ["node", "-e", "require('net').connect(3001,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

CMD ["node", "--enable-source-maps", "dist/index.js"]

# ====================
# Data-api Production
# ====================
FROM node:22-slim AS data-api
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# Copy built application
COPY --from=builder-data-api --chown=sirubot:nodejs /app/apps/data-api/dist ./dist
COPY --from=builder-data-api --chown=sirubot:nodejs /app/apps/data-api/package.json ./package.json

# Card fonts: Pretendard JP (한·영·일 variable) + Twemoji Mozilla (색 이모지 COLR) — 라이선스 고지: 대시보드 /licenses
COPY --from=builder-data-api --chown=sirubot:nodejs /app/resources/fonts/PretendardJPVariable.ttf ./resources/fonts/PretendardJPVariable.ttf
COPY --from=builder-data-api --chown=sirubot:nodejs /app/resources/fonts/TwemojiMozilla.ttf ./resources/fonts/TwemojiMozilla.ttf

# Copy workspace packages
COPY --from=builder-data-api --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-data-api --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot
EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:3002/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--enable-source-maps", "dist/index.js"]

# ====================
# Storage Production
# ====================
FROM node:22-slim AS storage
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# 에셋 저장소 — STORAGE_DATA_DIR 기본값 /data. named volume 마운트 시 이 소유권을
# 물려받아야 non-root(sirubot)가 쓸 수 있으므로 미리 생성해 둔다.
ENV STORAGE_DATA_DIR=/data
RUN mkdir -p /data && chown sirubot:nodejs /data

# Copy built application
COPY --from=builder-storage --chown=sirubot:nodejs /app/apps/storage/dist ./dist
COPY --from=builder-storage --chown=sirubot:nodejs /app/apps/storage/package.json ./package.json

# Copy workspace packages (@sirubot/utils 의존성)
COPY --from=builder-storage --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-storage --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot
EXPOSE 3003

# 헬스체크는 인증 면제 라우트 GET /health (공개 오브젝트 GET은 캐시 헤더만 봐선 기동 상태를 못 잡음)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:3003/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--enable-source-maps", "dist/index.js"]

# ====================
# Notifier Production
# ====================
FROM node:22-slim AS notifier
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# Copy built application
COPY --from=builder-notifier --chown=sirubot:nodejs /app/apps/notifier/dist ./dist
COPY --from=builder-notifier --chown=sirubot:nodejs /app/apps/notifier/package.json ./package.json

# Copy workspace packages (@sirubot/utils·@sirubot/prisma 의존성)
COPY --from=builder-notifier --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-notifier --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot
EXPOSE 3004

# 헬스체크는 인증 면제 라우트 GET /health — fail-closed 키 없으면 기동 자체가 안 되므로
# start-period는 15s면 충분해요 (DB·Redis는 optional이라 연결 없어도 /health는 살아요).
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:3004/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--enable-source-maps", "dist/index.js"]

# ====================
# Crawler Production
# ====================
FROM node:22-slim AS crawler
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Add non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs sirubot

ARG GIT_HASH=unknown
ARG GIT_BRANCH=unknown
ARG VERSION=unknown
ARG SENTRY_RELEASE=unknown
ARG SENTRY_ENVIRONMENT=production
ENV NODE_ENV=production
ENV GIT_HASH=$GIT_HASH
ENV GIT_BRANCH=$GIT_BRANCH
ENV VERSION=$VERSION
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

# 찾아 둔 유튜브 곡을 두는 곳. 볼륨을 붙일 때 이 소유권을 물려받아야 sirubot 사용자가 쓸 수 있어요.
ENV CRAWLER_DATA_DIR=/data
RUN mkdir -p /data && chown sirubot:nodejs /data

# Copy built application
COPY --from=builder-crawler --chown=sirubot:nodejs /app/apps/crawler/dist ./dist
COPY --from=builder-crawler --chown=sirubot:nodejs /app/apps/crawler/package.json ./package.json

# Copy workspace packages (@sirubot/utils 의존성)
COPY --from=builder-crawler --chown=sirubot:nodejs /app/packages ./packages

# Copy only production node_modules
COPY --from=builder-crawler --chown=sirubot:nodejs /app/node_modules ./node_modules

USER sirubot
EXPOSE 3005

# 헬스체크는 인증 면제 라우트 GET /health
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:3005/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--enable-source-maps", "dist/index.js"]
