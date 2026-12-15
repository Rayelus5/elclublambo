#!/usr/bin/env bash
# Prints the porter's routes for an active color (scaling step 4b; the Caddyfile next to this file says how they are
# used): rutas.sh <blue|green>. A room's requests (gs_srv cookie) go to their color and, once it is gone, to the active
# one; everything else goes to the active one, but a moderator's watch socket with ?color= goes to that color.
# activar.sh writes this into the porter's state folder.
set -euo pipefail

ACTIVO=${1:-}
case "$ACTIVO" in
  blue | green) ;;
  *)
    echo "uso: rutas.sh <blue|green>" >&2
    exit 2
    ;;
esac

ROOMS='/galaxy/api/rooms /galaxy/api/rooms/* /galaxy/api/coop/* /galaxy/api/chat/room /galaxy/api/chat/room/*'
for c in blue green; do
  if [ "$c" = "$ACTIVO" ]; then
    up="galaxy-$c:8080"
  else
    up="galaxy-$c:8080 galaxy-$ACTIVO:8080"
  fi
  printf '@pegado_%s {\n\tpath %s\n\theader_regexp Cookie `(^|;\\s*)gs_srv=%s(;|$)`\n}\n' "$c" "$ROOMS" "$c"
  printf 'handle @pegado_%s {\n\treverse_proxy %s {\n\t\timport pegado\n\t}\n}\n' "$c" "$up"
  # A moderator watching a run of the old color during a handover (blue/green minors M11): ?color= picks that color.
  # The game still asks for a staff session.
  printf '@visto_%s {\n\tpath /galaxy/api/admin/coop/watch/ws\n\tquery color=%s\n}\n' "$c" "$c"
  printf 'handle @visto_%s {\n\treverse_proxy %s {\n\t\timport pegado\n\t}\n}\n' "$c" "$up"
done
printf 'handle {\n\treverse_proxy galaxy-%s:8080 {\n\t\timport activo\n\t}\n}\n' "$ACTIVO"
