# The Wednesday image. Normally used through docker-compose.yml: docker compose up -d
FROM node:24-bookworm-slim

ENV NODE_ENV=production NODE_NO_WARNINGS=1 NPM_CONFIG_UPDATE_NOTIFIER=false HOST=0.0.0.0 PORT=4000
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Only what the app needs, by name, so that nothing private can slip in.
COPY LICENSE tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
COPY public ./public

# The app's user may read the code and write only to its data and to the backups.
RUN npm run build \
 && chmod -R a+rX . \
 && mkdir -p data backups \
 && chown node:node data backups

USER node
EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# Node itself is the first process, so "docker compose stop" reaches the app.
CMD ["node", "--import", "tsx", "src/server/index.ts"]
