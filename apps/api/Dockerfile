FROM node:22-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/database/package.json ./packages/database/
COPY apps/api/package.json ./apps/api/
RUN npm install --workspace=packages/shared --workspace=packages/database --workspace=apps/api --include-workspace-root

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY packages/shared ./packages/shared
COPY packages/database ./packages/database
COPY apps/api ./apps/api
COPY package.json tsconfig.base.json ./
RUN npm run db:generate --workspace=packages/database && \
    npm run build --workspace=packages/shared && \
    npm run build --workspace=packages/database && \
    npm run build --workspace=apps/api

FROM base AS runner
ENV NODE_ENV=production
RUN addgroup -S edusphere && adduser -S edusphere -G edusphere
WORKDIR /app
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/packages/database ./packages/database
COPY --from=builder /app/apps/api ./apps/api
RUN sed -i 's/\r$//' /app/apps/api/start-prod.sh && chmod +x /app/apps/api/start-prod.sh && mkdir -p /app/storage/local-objects && chown -R edusphere:edusphere /app
USER edusphere
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-4000}/api/v1/health || exit 1
CMD ["sh", "/app/apps/api/start-prod.sh"]
