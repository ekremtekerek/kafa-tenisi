# Kafa Tenisi server (central + relay). Build context: the repository root.
FROM node:24-alpine
WORKDIR /app
COPY server/package.json server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY tools/ts-resolve.mjs tools/
COPY client/assets/scripts/net/protocol.ts client/assets/scripts/net/fakes.ts client/assets/scripts/net/
COPY server/src server/src
WORKDIR /app/server
ENV NODE_ENV=production PORT=3720
USER node
EXPOSE 3720
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3720/health >/dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "../tools/ts-resolve.mjs", "src/main.ts"]
