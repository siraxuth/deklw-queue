FROM node:current-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM base AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/deploy/web.mjs ./deploy/web.mjs
COPY --from=build --chown=node:node /app/scripts/schema.sql /app/scripts/cleanup.sql ./scripts/
USER node
EXPOSE 3000
CMD ["node", "deploy/web.mjs"]
