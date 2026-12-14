#!/usr/bin/env bash
# Makes a color of the game the active one (scaling step 4b; games/galaxy/docs/DEPLOY_PRE.md «Despliegues sin cortes»):
# activar.sh <blue|green>. desplegar.sh calls it once the new color answers (going back means reverting the PR: a color
# that drains no longer opens rooms, so switching back to it helps nobody). It writes the porter's Caddyfile, routes and active color into its
# state folder and reloads the porter, which keeps the open sockets. If the porter refuses the new routes, the old files
# come back and nothing changes. The first time it starts the porter instead.
set -euo pipefail

COLOR=${1:-}
case "$COLOR" in
  blue | green) ;;
  *)
    echo "uso: activar.sh <blue|green>" >&2
    exit 2
    ;;
esac

DIR=$(cd "$(dirname "$0")" && pwd)
ESTADO=${GALAXY_ESTADO:-/opt/elclub/pre/galaxy}
COMPOSE=${COMPOSE:-docker compose --env-file /opt/elclub/pre/web.env -f deploy/preprod/docker-compose.yml}
PROXY=elclub-pre-galaxy-proxy-1
FILES=(Caddyfile rutas.caddy activo)

install -d -m 755 "$ESTADO"
umask 022
cp "$DIR/Caddyfile" "$ESTADO/.Caddyfile.nuevo"
bash "$DIR/rutas.sh" "$COLOR" > "$ESTADO/.rutas.caddy.nuevo"
printf '%s\n' "$COLOR" > "$ESTADO/.activo.nuevo"

# Keep what is there, then swap each file in one rename (the porter reads the folder, so it sees whole files).
for f in "${FILES[@]}"; do
  rm -f "$ESTADO/.$f.antes"
  if [ -e "$ESTADO/$f" ]; then cp -p "$ESTADO/$f" "$ESTADO/.$f.antes"; fi
done
for f in "${FILES[@]}"; do mv -f "$ESTADO/.$f.nuevo" "$ESTADO/$f"; done

if [ "$(docker inspect -f '{{.State.Running}}' "$PROXY" 2>/dev/null || true)" = true ]; then
  if ! docker exec "$PROXY" caddy reload --config /etc/caddy/estado/Caddyfile --adapter caddyfile; then
    echo "activar: el portero no acepta las rutas de $COLOR; vuelven las de antes" >&2
    for f in "${FILES[@]}"; do
      if [ -e "$ESTADO/.$f.antes" ]; then mv -f "$ESTADO/.$f.antes" "$ESTADO/$f"; else rm -f "$ESTADO/$f"; fi
    done
    exit 1
  fi
else
  # The first time (or after the porter stopped): its container starts with these files.
  $COMPOSE up -d --no-build galaxy-proxy
fi
rm -f "$ESTADO"/.*.antes
echo "activar: el color activo es $COLOR"
