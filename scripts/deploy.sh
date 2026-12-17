#!/usr/bin/env bash
# Автодеплой BOX BRAWL: статика + сетевой сервер боя. Вызывается Gitea
# Actions workflow .gitea/workflows/deploy.yml на ВДСке.
set -euo pipefail

REPO=/home/www/docker/fight
cd "$REPO"
exec 9>.git/deploy.lock
flock 9

test "$(git symbolic-ref --quiet --short HEAD)" = main || {
  echo 'Expected branch main' >&2
  exit 1
}
git fetch origin +refs/heads/main:refs/remotes/origin/main
git reset --hard origin/main

# Статика не требует сборки: Nginx сразу отдаёт свежую версию.

# Сетевой сервер боя: Docker-контейнер (на хосте нет Node).
if [ -d "$REPO/netserver" ]; then
  docker build -q -f "$REPO/netserver/Dockerfile" -t box-brawl-net "$REPO" > /dev/null
  docker rm -f box-brawl-net >/dev/null 2>&1 || true
  docker run -d --name box-brawl-net --restart unless-stopped \
    -p 127.0.0.1:8080:8080 box-brawl-net > /dev/null
  docker ps --filter name=box-brawl-net --format 'table {{.Names}}\t{{.Status}}'
fi

echo "deployed $(git rev-parse --short HEAD) at $(date -u +%FT%TZ)"