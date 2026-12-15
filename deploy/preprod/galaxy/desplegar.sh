#!/usr/bin/env bash
# Deploys a commit of the game to PRE without cutting anyone (scaling step 4b; games/galaxy/docs/DEPLOY_PRE.md
# «Despliegues sin cortes»): desplegar.sh <sha>, from the repo root, after `docker build -t elclub-galaxy:<sha>`.
#   1. The free color is the one that is not active (blue the first time). Without the `activo` file, the active one is
#      the one the porter's routes serve; with neither and a color running, it stops without touching anything.
#   2. If the free color is still draining from the previous deploy, wait for it: 10 min, then a second SIGTERM hurries
#      it, and 2 min later it is removed (its group runs are then paid as interrupted by the active color). One that
#      never served (a deploy that failed after starting it) is told to drain at once.
#   3. The image goes to the free color, which starts next to the active one. From here until the porter switches, any
#      failure (or a cancelled run) stops it again, so no second server keeps its jobs running.
#   4. It must answer its health as itself and serve the landing within 2 min; if not, it stops and nothing changes.
#   5. The first time only, the porter's image is fetched and then the old single container (elclub-pre-galaxy-1)
#      leaves the porter's port: the one cut.
#   6. The porter switches to the new color (activar.sh), keeping the sockets it holds.
#   7. The old color gets a SIGTERM and drains: no new rooms, its lobbies close, its live and queue sockets move, and it
#      exits once its group runs end (40 min at most). It never restarts on its own.
#   8. The host helpers are installed (/opt/elclub/pre/bin) and old image tags are removed.
set -euo pipefail

SHA=${1:-}
if [ -z "$SHA" ]; then
  echo "uso: desplegar.sh <sha>" >&2
  exit 2
fi

DIR=$(cd "$(dirname "$0")" && pwd)
ESTADO=${GALAXY_ESTADO:-/opt/elclub/pre/galaxy}
BIN=${GALAXY_BIN:-/opt/elclub/pre/bin}
COMPOSE=${COMPOSE:-docker compose --env-file /opt/elclub/pre/web.env -f deploy/preprod/docker-compose.yml}
export COMPOSE GALAXY_ESTADO="$ESTADO"
ESPERA_DRENAJE=${GALAXY_ESPERA_DRENAJE:-600}
ESPERA_PRISA=${GALAXY_ESPERA_PRISA:-120}
ESPERA_SALUD=${GALAXY_ESPERA_SALUD:-120}
PASO=${GALAXY_PASO:-5}
ANTIGUO=elclub-pre-galaxy-1
PROXY=elclub-pre-galaxy-proxy-1

C() { printf 'elclub-pre-galaxy-%s-1' "$1"; }
corre() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null || true)" = true ]; }
# A color that drains had its restart policy set to `no` when it was sent away (step 7); any other never served.
politica() { docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' "$1" 2>/dev/null || true; }
existe() { docker inspect "$1" > /dev/null 2>&1; }
puerto() { if [ "$1" = blue ]; then echo 8081; else echo 8082; fi; }
# Waits up to $2 seconds for container $1 to stop running; fails if it still runs.
espera_que_pare() {
  local i
  for ((i = 0; i < $2; i += PASO)); do
    corre "$1" || return 0
    sleep "$PASO"
  done
  ! corre "$1"
}

# 1. Colors. The porter's routes end with the catch-all handle of the active color (rutas.sh).
ACTIVO=$(cat "$ESTADO/activo" 2>/dev/null || true)
if [ -z "$ACTIVO" ] && [ -e "$ESTADO/rutas.caddy" ]; then
  ACTIVO=$(grep -B1 'import activo' "$ESTADO/rutas.caddy" | sed -nE 's/^[[:space:]]*reverse_proxy galaxy-(blue|green):8080 \{$/\1/p' | tail -n 1)
fi
case "$ACTIVO" in
  blue) NUEVO=green ;;
  green) NUEVO=blue ;;
  *)
    if corre "$(C blue)" || corre "$(C green)"; then
      echo "desplegar: no sé qué color sirve el portero (falta $ESTADO/activo) y hay un color en marcha; no toco nada" >&2
      exit 1
    fi
    ACTIVO=none
    NUEVO=blue
    ;;
esac
echo "desplegar: $SHA va a $NUEVO (activo: $ACTIVO)"

# 2. The free color may still be draining.
if corre "$(C "$NUEVO")"; then
  if [ "$(politica "$(C "$NUEVO")")" != no ]; then
    echo "desplegar: $NUEVO corre sin haber servido nunca; se le pide que salga"
    docker update --restart=no "$(C "$NUEVO")"
    docker kill -s TERM "$(C "$NUEVO")"
  fi
  echo "desplegar: $NUEVO aún termina sus partidas en grupo; se espera"
  if ! espera_que_pare "$(C "$NUEVO")" "$ESPERA_DRENAJE"; then
    echo "desplegar: $NUEVO sigue tras la espera; se le mete prisa" >&2
    docker kill -s TERM "$(C "$NUEVO")"
    if ! espera_que_pare "$(C "$NUEVO")" "$ESPERA_PRISA"; then
      docker rm -f "$(C "$NUEVO")"
    fi
  fi
fi

# 3. The new color starts next to the active one. Until the porter switches to it, leaving for any reason stops it.
cambiado=0
para_nuevo() { [ "$cambiado" = 1 ] || docker stop "$(C "$NUEVO")" > /dev/null 2>&1 || true; }
trap para_nuevo EXIT
trap 'exit 1' INT TERM
docker tag "elclub-galaxy:$SHA" "elclub-galaxy:$NUEVO"
$COMPOSE up -d --no-build --no-deps --force-recreate "galaxy-$NUEVO"

# 4. It answers as itself and serves the landing, or nothing changes. The landing goes to a file: grep -q stops at the
#    <h1>, and with pipefail a page over the pipe's 64 KB would fail curl's write (EPIPE).
PUERTO=$(puerto "$NUEVO")
PORTADA=$(mktemp)
trap 'rm -f "$PORTADA"; para_nuevo' EXIT
listo=0
for ((i = 0; i < ESPERA_SALUD; i += PASO)); do
  salud=$(curl -fsS --max-time 3 "http://localhost:$PUERTO/galaxy/api/health" 2>/dev/null || true)
  if printf '%s' "$salud" | grep -q '"ok":true' && printf '%s' "$salud" | grep -q "\"color\":\"$NUEVO\"" &&
    curl -fsS --max-time 5 -o "$PORTADA" "http://localhost:$PUERTO/" 2>/dev/null && grep -q '<h1' "$PORTADA"; then
    listo=1
    break
  fi
  sleep "$PASO"
done
if [ "$listo" != 1 ]; then
  echo "desplegar: $NUEVO no responde como $NUEVO; el portero sigue en $ACTIVO" >&2
  # This run's log is public (the repo is): warnings, errors and crashes only, never the info lines about players.
  docker logs --tail 200 "$(C "$NUEVO")" 2>&1 | grep -vE '"level":(10|20|30)[,}]' | tail -40 >&2 || true
  exit 1
fi

# 5. First time only: the old single container holds 127.0.0.1:8080, which the porter takes. The porter's image comes
#    first (Docker Hub may refuse a pull), so a failure here leaves the old container serving.
if ! corre "$PROXY"; then
  $COMPOSE pull --policy missing galaxy-proxy
fi
if existe "$ANTIGUO"; then
  echo "desplegar: se retira el contenedor antiguo $ANTIGUO (el único corte)"
  docker stop -t 60 "$ANTIGUO"
  docker rm "$ANTIGUO"
fi

# 6. The porter switches.
bash "$DIR/activar.sh" "$NUEVO"
cambiado=1

# 7. The old color drains and leaves.
if [ "$ACTIVO" != none ] && corre "$(C "$ACTIVO")"; then
  docker update --restart=no "$(C "$ACTIVO")"
  docker kill -s TERM "$(C "$ACTIVO")"
  echo "desplegar: $ACTIVO drena y saldrá al acabar sus partidas en grupo"
fi

# 8. Helpers and old images.
install -d -m 755 "$BIN"
install -m 755 "$DIR"/bin/* "$BIN/"
for tag in $(docker images elclub-galaxy --format '{{.Tag}}' 2>/dev/null || true); do
  case "$tag" in
    blue | green | "$SHA") ;;
    *) docker rmi "elclub-galaxy:$tag" > /dev/null 2>&1 || true ;;
  esac
done
echo "desplegar: listo, activo $NUEVO"
