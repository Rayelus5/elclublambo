#!/usr/bin/env bash
# Moves PRE (CT 103) from the HDD pool to the SSD and keeps it backed up, run as root on the Proxmox host (spec
# docs/superpowers/specs/2026-12-15-galaxy-pre-ssd-y-menores-design.md). One phase per command:
#   estado      what the CT looks like now (reads only)
#   comprobar   whether the move can go ahead (reads only)
#   ensayo      a real copy by Proxmox into a clone that never starts, timed and counted, then removed (no downtime)
#   migrar      backup, shut down, pct move-volume to the SSD, start; goes back on its own if PRE does not answer
#   volver      back to the old disk (--perdiendo-lo-jugado: at once; --copiando: copies the SSD disk back)
#   limpiar     after 7 days, removes the old disk (--auto: from its daily cron, quiet until it is due)
#   copias      the weekly copy of the CT, its Discord alert, the weekly fstrim and a copy of the host config
# Volumes are always found by their volid, never by their slot (unused0...), and nothing here runs zfs rollback or
# zfs destroy. The script reaches the host from the commit merged in develop, never from inside the CT.
set -euo pipefail

CT=${PRE_CT:-103}
CLON=${PRE_CLON:-9103}
DESTINO=${PRE_DESTINO:-local}
ORIGEN=${PRE_ORIGEN:-data-pool}
ESTADO=${PRE_ESTADO:-/root/pre-ssd}
CONF_DIR=${PRE_CONF_DIR:-/etc/pve/lxc}
SSD_DEV=${PRE_SSD_DEV:-/dev/nvme0n1}
PUBLICO=${PRE_PUBLICO:-https://galaxysurvivor.es}
CRON_DIR=${PRE_CRON_DIR:-/etc/cron.d}
COPIAS_DIR=${PRE_COPIAS_DIR:-/data-pool/copias-ct}
LXC_ROOT=${PRE_LXC_ROOT:-/var/lib/lxc}
SNAP=ensayo-ssd
GIB=$((1024 * 1024 * 1024))

say() { printf 'pre-ssd: %s\n' "$*"; }
die() {
  printf 'pre-ssd: %s\n' "$*" >&2
  exit 1
}

# The value of KEY in a CT's config (empty when absent).
conf_valor() { pct config "${2:-$CT}" | sed -n "s/^$1: //p" | head -n 1; }
# A volume line's volid: what comes before the first comma.
volid_de() { printf '%s' "${1%%,*}"; }
# The size=… of a volume line in bytes (0 when it has none).
bytes_de() {
  local n u
  n=$(printf '%s' "$1" | sed -nE 's/.*size=([0-9]+)([KMGT]?).*/\1/p')
  u=$(printf '%s' "$1" | sed -nE 's/.*size=([0-9]+)([KMGT]?).*/\2/p')
  [ -n "$n" ] || {
    echo 0
    return
  }
  case "$u" in
    T) echo $((n * 1024 * GIB)) ;;
    G) echo $((n * GIB)) ;;
    M) echo $((n * 1024 * 1024)) ;;
    K) echo $((n * 1024)) ;;
    *) echo "$n" ;;
  esac
}

estado() {
  pct status "$CT"
  pct config "$CT"
  local f
  for f in "$ESTADO"/migrado "$ESTADO"/ensayo.txt "$ESTADO"/*.log; do
    [ -f "$f" ] || continue
    printf '== %s\n' "$f"
    tail -n 20 "$f"
  done
}

# 0: ready to move; 3: already on the SSD; 1: not ready (the reasons go to stderr). Reads only.
comprobar() {
  local problemas=() estado_ct rootfs volid size snaps libre_kib despues logico wear media dataset
  estado_ct=$(pct status "$CT" 2>&1) || die "no encuentro el CT $CT: $estado_ct"
  rootfs=$(conf_valor rootfs)
  volid=$(volid_de "$rootfs")
  if [[ $volid == "$DESTINO":* ]]; then
    say "el CT $CT ya está en la SSD ($volid)"
    return 3
  fi
  [[ $estado_ct == *running* ]] || problemas+=("el CT $CT no está en marcha ($estado_ct)")
  [ -z "$(conf_valor lock)" ] || problemas+=("el CT $CT está bloqueado ($(conf_valor lock))")
  [[ $volid == "$ORIGEN":* ]] || problemas+=("la raíz del CT no está en $ORIGEN ($volid)")
  size=$(bytes_de "$rootfs")
  [ "$size" -gt 0 ] || problemas+=("la raíz del CT no dice su tamaño (size=)")
  snaps=$(pct listsnapshot "$CT" | grep -v -- '-> current' | sed -E 's/^[^[:alnum:]]*//' | awk '{ print $1 }' | grep . || true)
  [ -z "$snaps" ] || problemas+=("el CT tiene instantáneas, que retendrían el disco viejo: $(printf '%s' "$snaps" | tr '\n' ' ')")
  pvesm status --content rootdir | awk 'NR > 1 { print $1 }' | grep -qx "$DESTINO" ||
    problemas+=("$DESTINO no admite contenedores; se arregla con: pvesm set $DESTINO --content <lo que tiene ahora>,rootdir")
  libre_kib=$(pvesm status --storage "$DESTINO" | awk 'NR == 2 { print $6 }')
  despues=$((${libre_kib:-0} * 1024 - size))
  [ "$despues" -ge $((100 * GIB)) ] || problemas+=("no hay sitio: en $DESTINO quedarían $((despues / GIB)) GB libres, menos de 100")
  dataset=$(zfs list -H -o name "$(pvesm path "$volid")")
  logico=$(zfs get -Hp -o value logicalreferenced "$dataset")
  [ "$size" -gt 0 ] && [ "$logico" -lt $((size / 10 * 9)) ] ||
    problemas+=("el disco sin comprimir ($((logico / GIB)) GB) no cabe con holgura en $((size / GIB)) GB")
  smartctl -H "$SSD_DEV" | grep -q PASSED || problemas+=("la SSD no pasa su prueba SMART")
  wear=$(smartctl -A "$SSD_DEV" | sed -nE 's/^Percentage Used: *([0-9]+)%.*/\1/p')
  [ -n "$wear" ] && [ "$wear" -lt 50 ] || problemas+=("la SSD lleva gastado el ${wear:-?} % de su vida")
  media=$(smartctl -A "$SSD_DEV" | sed -nE 's/^Media and Data Integrity Errors: *([0-9,]+).*/\1/p' | tr -d ,)
  [ "${media:-x}" = 0 ] || problemas+=("la SSD tiene ${media:-?} errores de integridad")
  if [ "${#problemas[@]}" -gt 0 ]; then
    printf 'pre-ssd: no está listo: %s\n' "${problemas[@]}" >&2
    return 1
  fi
  say "todo listo: $volid ($((logico / GIB)) GB sin comprimir) cabe en $DESTINO, que se quedaría con $((despues / GIB)) GB libres"
}

uso() {
  echo "Uso: pre-ssd.sh estado | comprobar | ensayo | migrar | volver [--perdiendo-lo-jugado | --copiando] | limpiar [--auto] | copias" >&2
  exit 2
}

main() {
  mkdir -p "$ESTADO"
  case "${1:-}" in
    estado) estado ;;
    comprobar)
      local r=0
      comprobar || r=$?
      [ "$r" -eq 3 ] && r=0
      exit "$r"
      ;;
    *) uso ;;
  esac
}

main "$@"
