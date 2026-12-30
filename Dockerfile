# Intraweb — multi-stage image pro rootless Podman na RHEL.
# Konce řádků: LF. Proces běží jako non-root.

ARG NODE_VERSION=22-bookworm-slim

FROM docker.io/library/node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM docker.io/library/node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM docker.io/library/node:${NODE_VERSION} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL=postgresql://intraweb:intraweb@localhost:5432/intraweb
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM docker.io/library/node:${NODE_VERSION} AS runner
WORKDIR /app

# APP_UID/APP_GID: výchozí 1001. UID/GID 1000 je v node:22-bookworm-slim obsazeno uživatelem node.
ARG APP_UID=1001
ARG APP_GID=1001

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV UPLOAD_DIR=/var/lib/intraweb/uploads

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid "${APP_GID}" intraweb \
  && useradd --uid "${APP_UID}" --gid "${APP_GID}" --home-dir /app --shell /usr/sbin/nologin intraweb \
  && mkdir -p /var/lib/intraweb/uploads \
  && chown -R intraweb:intraweb /app /var/lib/intraweb

COPY --from=builder --chown=intraweb:intraweb /app/public ./public
COPY --from=builder --chown=intraweb:intraweb /app/.next/standalone ./
COPY --from=builder --chown=intraweb:intraweb /app/.next/static ./.next/static
COPY --from=prod-deps --chown=intraweb:intraweb /app/node_modules ./node_modules
COPY --from=builder --chown=intraweb:intraweb /app/prisma ./prisma
COPY --from=builder --chown=intraweb:intraweb /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=intraweb:intraweb /app/src/generated ./src/generated
COPY --from=builder --chown=intraweb:intraweb /app/src/lib ./src/lib
COPY --from=builder --chown=intraweb:intraweb /app/src/features/forms/form-schema.ts ./src/features/forms/form-schema.ts
COPY --from=builder --chown=intraweb:intraweb /app/src/features/media/media-service.ts ./src/features/media/media-service.ts
COPY --from=builder --chown=intraweb:intraweb /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=intraweb:intraweb /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder --chown=intraweb:intraweb /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder --chown=intraweb:intraweb /app/scripts/reindex-rag.ts ./scripts/reindex-rag.ts
COPY --chown=intraweb:intraweb scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh

USER intraweb:intraweb

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]

# Samostatná stage pro migrace a produkční seed. Nespoléhá na to, že .next/standalone přibalí Prisma CLI.
FROM docker.io/library/node:${NODE_VERSION} AS migrator
WORKDIR /app
ARG APP_UID=1001
ARG APP_GID=1001
ENV NODE_ENV=production
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid "${APP_GID}" intraweb \
  && useradd --uid "${APP_UID}" --gid "${APP_GID}" --home-dir /app --shell /usr/sbin/nologin intraweb \
  && chown -R intraweb:intraweb /app
COPY --from=builder --chown=intraweb:intraweb /app/package.json ./package.json
COPY --from=builder --chown=intraweb:intraweb /app/prisma ./prisma
COPY --from=builder --chown=intraweb:intraweb /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=intraweb:intraweb /app/src/generated ./src/generated
COPY --from=builder --chown=intraweb:intraweb /app/src/lib ./src/lib
COPY --from=builder --chown=intraweb:intraweb /app/src/features/forms/form-schema.ts ./src/features/forms/form-schema.ts
COPY --from=builder --chown=intraweb:intraweb /app/src/features/media/media-service.ts ./src/features/media/media-service.ts
COPY --from=builder --chown=intraweb:intraweb /app/scripts/reindex-rag.ts ./scripts/reindex-rag.ts
COPY --from=builder --chown=intraweb:intraweb /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=intraweb:intraweb /app/node_modules ./node_modules
USER intraweb:intraweb
CMD ["node", "./node_modules/prisma/build/index.js", "migrate", "deploy"]
