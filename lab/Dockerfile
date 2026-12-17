FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js *.html ./
COPY js/ ./js/
COPY css/ ./css/
COPY assets/ ./assets/
COPY fotprod/ ./fotprod/
COPY backend/ ./backend/
COPY migrations/ ./migrations/
COPY scripts/export-voucher-data.mjs scripts/voucher-migrate.mjs ./scripts/
COPY lab/worker.mjs ./lab/

RUN node scripts/export-voucher-data.mjs \
    && install -d -m 0700 -o node -g node /app/proofs \
    && touch /app/proofs/.volume-ready

USER node
ENV NODE_ENV=production
CMD ["node", "server.js"]
