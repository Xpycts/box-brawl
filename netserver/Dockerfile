# BOX BRAWL netserver — авторитетный WebSocket-сервер боя.
# Контекст сборки — корень репозитория (нужны js/combat и js/core):
#   docker build -f netserver/Dockerfile -t box-brawl-net .
FROM node:22-bookworm-slim

WORKDIR /srv/app

COPY netserver/package.json ./
RUN npm install --omit=dev

COPY --chown=node:node netserver/server.mjs netserver/match.mjs ./
COPY --chown=node:node js/ /srv/js/

ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]