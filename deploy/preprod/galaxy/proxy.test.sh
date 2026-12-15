#!/usr/bin/env bash
# The porter for real (scaling step 4b), in CI's «Pruebas del despliegue»: two fake colors of the game
# (test/fake-galaxy.mjs) behind the porter's pinned image, run as docker-compose.yml runs it, with the Caddyfile and the
# routes activar.sh writes. Needs Docker and Node 22 on the machine; never run against PRE.
set -euo pipefail

DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../.." && pwd)
IMAGE=$(grep -m1 -oE 'caddy:[0-9.]+-alpine' "$ROOT/deploy/preprod/docker-compose.yml")
NET=galaxy-portero-prueba
PROXY=elclub-pre-galaxy-proxy-1
PORT=18080
ESTADO=$(mktemp -d)
MARCA=$(mktemp -u)
export GALAXY_ESTADO="$ESTADO" COMPOSE=true

limpia() {
  docker rm -f galaxy-blue galaxy-green "$PROXY" > /dev/null 2>&1 || true
  docker network rm "$NET" > /dev/null 2>&1 || true
  rm -rf "$ESTADO" "$MARCA"
}
trap limpia EXIT
limpia
mkdir -p "$ESTADO"
chmod 755 "$ESTADO"

falla() {
  echo "portero: $*" >&2
  docker logs "$PROXY" 2>&1 | tail -30 >&2 || true
  exit 1
}
# The color that answered a request through the porter: pide <path> [curl args...]
pide() {
  local path=$1
  shift
  curl -fsS --max-time 10 "$@" "http://127.0.0.1:$PORT$path" | sed -E 's/.*"color":"([a-z]+)".*/\1/'
}
espera() {
  local want=$1
  shift
  for _ in $(seq 1 40); do
    [ "$(pide "$@" 2> /dev/null || true)" = "$want" ] && return 0
    sleep 0.25
  done
  return 1
}

docker network create "$NET" > /dev/null
for c in blue green; do
  docker run -d --name "galaxy-$c" --network "$NET" -e COLOR="$c" -v "$DIR/test/fake-galaxy.mjs:/fake.mjs:ro" node:22-alpine node /fake.mjs > /dev/null
done

# Green is the active color: activar.sh writes the files (COMPOSE=true: no compose here) and the porter starts on them,
# hardened like docker-compose.yml.
bash "$DIR/activar.sh" green
docker run -d --name "$PROXY" --network "$NET" -p "127.0.0.1:$PORT:8080" \
  -v "$ESTADO:/etc/caddy/estado:ro" --read-only --tmpfs /data --tmpfs /config --memory 512m \
  --cap-drop ALL --cap-add NET_BIND_SERVICE --security-opt no-new-privileges:true \
  "$IMAGE" caddy run --config /etc/caddy/estado/Caddyfile --adapter caddyfile > /dev/null
espera green /galaxy/api/station || falla "no responde"

# 1. Without the room's cookie everything goes to the active color, a room's paths too.
[ "$(pide /galaxy/api/station)" = green ] || falla "sin cookie no va al activo"
[ "$(pide /galaxy/api/rooms)" = green ] || falla "una sala sin cookie no va al activo"
[ "$(pide / )" = green ] || falla "la portada no va al activo"

# 2. A room's paths with gs_srv=blue go to blue while green is active; the rest of the game does not.
[ "$(pide /galaxy/api/rooms -H 'Cookie: gs_srv=blue')" = blue ] || falla "la sala no va a su color"
[ "$(pide /galaxy/api/rooms/join -H 'Cookie: a=1; gs_srv=blue; b=2')" = blue ] || falla "la cookie entre otras no cuenta"
[ "$(pide /galaxy/api/coop/play/ws -H 'Cookie: gs_srv=blue')" = blue ] || falla "la partida en grupo no va a su color"
[ "$(pide /galaxy/api/chat/room/messages -H 'Cookie: gs_srv=blue')" = blue ] || falla "el chat de la sala no va a su color"
[ "$(pide /galaxy/api/station -H 'Cookie: gs_srv=blue')" = green ] || falla "la cookie se lleva lo que no es de la sala"
[ "$(pide /galaxy/api/chat/global -H 'Cookie: gs_srv=blue')" = green ] || falla "la cookie se lleva el chat general"
[ "$(pide /galaxy/api/rooms -H 'Cookie: gs_srv=bluegreen')" = green ] || falla "una cookie parecida cuenta"

# 2b. A moderator's watch socket with ?color= goes to that color; without it, or with another value, to the active one.
[ "$(pide '/galaxy/api/admin/coop/watch/ws?run=r1&color=blue')" = blue ] || falla "ver en directo no va al color pedido"
[ "$(pide '/galaxy/api/admin/coop/watch/ws?run=r1')" = green ] || falla "ver en directo sin color no va al activo"
[ "$(pide '/galaxy/api/admin/coop/watch/ws?run=r1&color=red')" = green ] || falla "un color que no existe no va al activo"
[ "$(pide '/galaxy/api/station?color=blue')" = green ] || falla "el color se lleva lo que no es ver en directo"

# 3. Host and the visitor's address reach the game unchanged.
eco=$(curl -fsS -H 'Host: galaxysurvivor.es' -H 'CF-Connecting-IP: 203.0.113.7' "http://127.0.0.1:$PORT/galaxy/api/station")
printf '%s' "$eco" | grep -q '"host":"galaxysurvivor.es"' || falla "cambia el Host: $eco"
printf '%s' "$eco" | grep -q '"cfip":"203.0.113.7"' || falla "pierde CF-Connecting-IP: $eco"

# 4. Blue gone: its rooms' requests go to the active color.
docker stop galaxy-blue > /dev/null
[ "$(pide /galaxy/api/rooms -H 'Cookie: gs_srv=blue')" = green ] || falla "sin su color, la sala no va al activo"
docker start galaxy-blue > /dev/null
espera blue /galaxy/api/rooms -H 'Cookie: gs_srv=blue' || falla "blue no vuelve"

# 5. Switching the active color reloads the porter and an open stream on the old one goes on.
node "$DIR/test/fake-galaxy.mjs" stream "$PORT" /galaxy/api/live/ws "$MARCA" > "$ESTADO/.stream" &
STREAM=$!
sleep 1
bash "$DIR/activar.sh" blue
touch "$MARCA"
wait "$STREAM" || falla "el socket abierto se cortó al recargar: $(cat "$ESTADO/.stream")"
grep -q '^{"ok":true' "$ESTADO/.stream" || falla "$(cat "$ESTADO/.stream")"
grep -q 'green' "$ESTADO/.stream" || falla "el socket no estaba en el color viejo: $(cat "$ESTADO/.stream")"
[ "$(pide /galaxy/api/station)" = blue ] || falla "tras cambiar, lo nuevo no va al activo"
[ "$(cat "$ESTADO/activo")" = blue ] || falla "activo no dice blue"

echo "portero: todo bien"
