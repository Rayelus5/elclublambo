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
# cron gives /usr/bin:/bin only; pct, pvesm and zfs live in /usr/sbin.
PATH="$PATH:/usr/local/sbin:/usr/sbin:/sbin"
CRON_PATH=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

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
COPIAS_DATASET=${PRE_COPIAS_DATASET:-data-pool/copias-ct}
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

# Files under ROOT on its own filesystem, leaving out ext4's lost+found (only the new image has it).
cuenta() { find "$1" -xdev -path "$1/lost+found" -prune -o -print | wc -l | tr -d ' '; }

ENSAYO_SNAP=0
limpiar_ensayo() {
  local h
  if pct status "$CLON" > /dev/null 2>&1; then
    h=$(conf_valor hostname "$CLON")
    if [ "$h" = "$SNAP" ]; then
      pct unmount "$CLON" > /dev/null 2>&1 || true
      pct destroy "$CLON" || printf 'pre-ssd: no pude borrar el clon %s; bórralo con: pct destroy %s\n' "$CLON" "$CLON" >&2
    else
      printf 'pre-ssd: el CT %s se llama %s, no %s: no lo borro\n' "$CLON" "$h" "$SNAP" >&2
    fi
  fi
  if [ "$ENSAYO_SNAP" = 1 ]; then
    pct delsnapshot "$CT" "$SNAP" || printf 'pre-ssd: no pude borrar la instantánea; bórrala con: pct delsnapshot %s %s\n' "$CT" "$SNAP" >&2
  fi
}

# A real copy by Proxmox (the same rsync as pct move-volume) from a snapshot into CT $CLON, which never starts:
# no network and onboot 0 as soon as it exists. Times it, counts the files on both sides, removes both. No downtime.
ensayo() {
  local r=0 volid snapdir ini fin seg origen copia
  comprobar || r=$?
  [ "$r" -ne 3 ] || die "el CT ya está en la SSD: no hay nada que ensayar"
  [ "$r" -eq 0 ] || die "no se ensaya: comprobar no da el visto bueno"
  if pct status "$CLON" > /dev/null 2>&1; then die "ya existe un CT $CLON: no lo toco (si es de un ensayo viejo, bórralo a mano)"; fi
  volid=$(volid_de "$(conf_valor rootfs)")
  snapdir="$(pvesm path "$volid")/.zfs/snapshot/$SNAP"
  trap limpiar_ensayo EXIT
  pct snapshot "$CT" "$SNAP" --description "Ensayo de la mudanza a la SSD (pre-ssd.sh)" || die "no pude hacer la instantánea"
  ENSAYO_SNAP=1
  say "copiando con Proxmox a un clon que no arranca; tarda lo mismo que la mudanza"
  ini=$(date +%s)
  pct clone "$CT" "$CLON" --snapname "$SNAP" --full 1 --storage "$DESTINO" --hostname "$SNAP" || die "la copia de Proxmox falló"
  fin=$(date +%s)
  [ "$(conf_valor hostname "$CLON")" = "$SNAP" ] || die "el clon $CLON no se llama $SNAP"
  pct set "$CLON" --onboot 0 --delete net0
  seg=$((fin - ini))
  pct mount "$CLON" > /dev/null
  copia=$(cuenta "$LXC_ROOT/$CLON/rootfs")
  pct unmount "$CLON"
  # ZFS mounts the snapshot on the first look inside; find's stat of the start alone would not, and -xdev would stop.
  ls "$snapdir/" > /dev/null
  origen=$(cuenta "$snapdir")
  printf 'segundos=%s\narchivos_origen=%s\narchivos_copia=%s\ncorte_estimado_min=%s\n' \
    "$seg" "$origen" "$copia" $(((seg + 300 + 59) / 60)) > "$ESTADO/ensayo.txt"
  [ "$origen" = "$copia" ] || die "la copia es distinta: $origen archivos en la instantánea y $copia en el clon"
  say "ensayo bien: $copia archivos copiados en $((seg / 60)) min $((seg % 60)) s; el corte de la mudanza sería de unos $(((seg + 300 + 59) / 60)) minutos"
}

# Whether the game (through its porter), the website and the landing answer inside the CT, and the game from the
# internet (the tunnel is up again).
salud() {
  pct exec "$CT" -- curl -fsS -m 5 http://127.0.0.1:8080/galaxy/api/health 2> /dev/null | grep -q '"ok":true' || return 1
  pct exec "$CT" -- curl -fsS -m 5 -o /dev/null http://127.0.0.1:3000/ > /dev/null 2>&1 || return 1
  pct exec "$CT" -- curl -fsS -m 5 -o /dev/null http://127.0.0.1:8080/ > /dev/null 2>&1 || return 1
  curl -fsS -m 10 "$PUBLICO/galaxy/api/health" 2> /dev/null | grep -q '"ok":true'
}
# Up to 6 minutes for everything to answer after a start.
esperar_salud() {
  local i
  for i in $(seq 1 36); do
    salud && return 0
    [ "$i" -lt 36 ] && sleep 10
  done
  return 1
}
# "online coop" from PRE's Prometheus; fails when it cannot tell (then nothing is shut down).
jugadores() {
  local q v out=""
  for q in galaxy_online_players galaxy_coop_runs; do
    v=$(pct exec "$CT" -- docker exec elclub-pre-prometheus-1 wget -qO- "http://localhost:9090/api/v1/query?query=sum($q)" |
      grep -oE '"value":\[[^]]*\]' | grep -oE '"[0-9.]+"' | tr -d '"') || return 1
    [ -n "$v" ] || return 1
    out="$out${v%%.*} "
  done
  printf '%s\n' "${out% }"
}
apagar() { pct shutdown "$CT" --timeout 300 || true; }
esta() { pct status "$CT" | grep -q "status: $1"; }
# After a shutdown that timed out, the CT's init keeps going (lxc-stop --nokill): up to 5 more minutes to stop.
esperar_parada() {
  local i
  for i in $(seq 1 30); do
    esta stopped && return 0
    [ "$i" -lt 30 ] && sleep 10
  done
  esta stopped
}

# The config saved before the move, pointing at the untouched old disk, plus the new disk as an unused volume (so it
# is not orphaned). Written with cat: pmxcfs does not take sed -i's rename.
volver_al_viejo() {
  local nuevo=$1 n=0
  esta stopped || apagar
  esta stopped || esperar_parada || pct stop "$CT"
  while grep -q "^unused$n:" "$ESTADO/$CT.conf.antes"; do n=$((n + 1)); done
  {
    cat "$ESTADO/$CT.conf.antes"
    printf 'unused%s: %s\n' "$n" "$nuevo"
  } > "$ESTADO/$CT.conf.vuelta"
  cat "$ESTADO/$CT.conf.vuelta" > "$CONF_DIR/$CT.conf"
  pct start "$CT" || true
  esperar_salud
}

migrar() {
  local r=0 jug online coop viejo nuevo ini fin yo
  comprobar || r=$?
  if [ "$r" -eq 3 ]; then return 0; fi
  [ "$r" -eq 0 ] || die "no se muda: comprobar no da el visto bueno"
  if [ -z "${PRE_SSD_DESATADO:-}" ]; then
    yo=$(readlink -f "$0")
    systemd-run --unit=pre-ssd-migrar --collect --setenv=PRE_SSD_DESATADO=1 \
      /bin/bash -c "exec /bin/bash '$yo' migrar >> '$ESTADO/migrar.log' 2>&1"
    say "la mudanza va sola, aunque cierres la terminal (unidad pre-ssd-migrar); su registro: tail -f $ESTADO/migrar.log"
    return 0
  fi
  say "empieza la mudanza ($(date -u '+%F %T') UTC)"
  jug=$(jugadores) || die "no sé si hay alguien jugando (Prometheus no contesta): no apago nada"
  read -r online coop <<< "$jug"
  [ "$online" = 0 ] && [ "$coop" = 0 ] || die "hay $online jugadores conectados y $coop partidas en grupo: no apago nada"
  say "copia de la base de datos antes de apagar"
  pct exec "$CT" -- /usr/local/sbin/elclub-pre-backup || die "la copia local falló: no apago nada"
  pct exec "$CT" -- /usr/local/sbin/elclub-pre-offsite backup || die "la copia fuera de casa falló: no apago nada"
  pct exec "$CT" -- docker builder prune -af || say "no pude vaciar la caché de construcción; sigo (solo hay más que copiar)"
  cp "$CONF_DIR/$CT.conf" "$ESTADO/$CT.conf.antes"
  viejo=$(volid_de "$(conf_valor rootfs)")
  say "apagando el CT $CT"
  apagar
  if ! esta stopped; then
    if esperar_parada; then
      pct start "$CT" || true
      esperar_salud && die "PRE tardó demasiado en apagarse: no se muda, y ha vuelto a arrancar en su disco y responde"
      die "PRE tardó demasiado en apagarse y no responde tras arrancar en su disco: mira 'pre-ssd.sh estado'"
    fi
    die "el CT no se apagó: sigue en marcha como antes y no fuerzo nada"
  fi
  say "copiando el disco a $DESTINO; el disco viejo ($viejo) no se toca"
  ini=$(date +%s)
  if ! pct move-volume "$CT" rootfs "$DESTINO"; then
    if [ "$(volid_de "$(conf_valor rootfs)")" = "$viejo" ]; then
      pct start "$CT" || true
      esperar_salud && die "la copia falló; PRE ha vuelto a arrancar en el disco de antes y responde"
      die "la copia falló y PRE no responde tras arrancar en el disco de antes: mira 'pre-ssd.sh estado'"
    fi
    volver_al_viejo "$(volid_de "$(conf_valor rootfs)")" && die "la copia falló a medias; PRE ha vuelto al disco de antes y responde"
    die "la copia falló a medias y PRE no responde en el disco de antes: mira 'pre-ssd.sh estado'"
  fi
  fin=$(date +%s)
  nuevo=$(volid_de "$(conf_valor rootfs)")
  say "copia hecha en $(((fin - ini) / 60)) min $(((fin - ini) % 60)) s; arrancando"
  if pct start "$CT" && esperar_salud && [ "$(pct exec "$CT" -- findmnt -no FSTYPE /)" = ext4 ]; then
    printf 'fecha=%s\nviejo=%s\nnuevo=%s\n' "$(date +%s)" "$viejo" "$nuevo" > "$ESTADO/migrado"
    yo=$(readlink -f "$0")
    printf '# pre-ssd.sh: removes the old disk of CT %s once it is 7 days old, then this file (spec 2026-12-15).\n%s\n0 10 * * * root /bin/bash %s limpiar --auto >> %s/limpiar.log 2>&1\n' \
      "$CT" "$CRON_PATH" "$yo" "$ESTADO" > "$CRON_DIR/pre-ssd-limpiar"
    say "hecho: PRE corre desde $nuevo; el disco viejo ($viejo) se guarda 7 días y después se borra solo"
  else
    say "PRE no responde desde la SSD: vuelvo al disco de antes"
    volver_al_viejo "$nuevo" && die "PRE ha vuelto al disco de antes y responde; la imagen nueva queda sin usar ($nuevo)"
    die "PRE no responde ni en el disco de antes: mira 'pre-ssd.sh estado'"
  fi
}

volver() {
  local modo=${1:-} viejo nuevo
  [ -f "$ESTADO/migrado" ] || die "no hay ninguna mudanza anotada en $ESTADO/migrado"
  viejo=$(sed -n 's/^viejo=//p' "$ESTADO/migrado")
  nuevo=$(sed -n 's/^nuevo=//p' "$ESTADO/migrado")
  [ "$(volid_de "$(conf_valor rootfs)")" = "$nuevo" ] || die "el CT no corre desde $nuevo: no vuelvo"
  case "$modo" in
    --perdiendo-lo-jugado)
      pvesm list "$ORIGEN" | awk '{ print $1 }' | grep -qx "$viejo" || die "el disco viejo ($viejo) ya no existe: usa --copiando"
      apagar
      volver_al_viejo "$nuevo" || die "PRE no responde en el disco de antes: mira 'pre-ssd.sh estado'"
      ;;
    --copiando)
      if [ -z "${PRE_SSD_DESATADO:-}" ]; then
        systemd-run --unit=pre-ssd-volver --collect --setenv=PRE_SSD_DESATADO=1 \
          /bin/bash -c "exec /bin/bash '$(readlink -f "$0")' volver --copiando >> '$ESTADO/volver.log' 2>&1"
        say "la vuelta va sola, aunque cierres la terminal (unidad pre-ssd-volver); su registro: tail -f $ESTADO/volver.log"
        return 0
      fi
      apagar
      esta stopped || die "el CT no se apagó: no vuelvo"
      pct move-volume "$CT" rootfs "$ORIGEN" || {
        pct start "$CT" || true
        die "la copia de vuelta falló; PRE sigue en la SSD"
      }
      pct start "$CT" || true
      esperar_salud || die "PRE no responde tras volver a $ORIGEN: mira 'pre-ssd.sh estado'"
      ;;
    *) die "volver necesita --perdiendo-lo-jugado (al momento; se pierde lo jugado desde la mudanza) o --copiando (sin perder nada, con un corte como el de la mudanza)" ;;
  esac
  mv "$ESTADO/migrado" "$ESTADO/migrado.vuelto-$(date +%s)"
  rm -f "$CRON_DIR/pre-ssd-limpiar"
  say "PRE ha vuelto a $ORIGEN y responde"
}

# Removes the old disk once the move is 7 days old: only the volid written down in migrado, only while PRE runs from
# the SSD and answers. --auto (its daily cron) is quiet before then, and removes the cron once done.
limpiar() {
  local auto=0 fecha viejo nuevo dias clave
  [ "${1:-}" = --auto ] && auto=1
  if [ ! -f "$ESTADO/migrado" ]; then
    [ "$auto" = 1 ] && return 0
    die "no hay ninguna mudanza anotada en $ESTADO/migrado"
  fi
  fecha=$(sed -n 's/^fecha=//p' "$ESTADO/migrado")
  viejo=$(sed -n 's/^viejo=//p' "$ESTADO/migrado")
  nuevo=$(sed -n 's/^nuevo=//p' "$ESTADO/migrado")
  [ -n "$fecha" ] && [ -n "$viejo" ] && [ -n "$nuevo" ] || die "$ESTADO/migrado está incompleto: no borro nada"
  dias=$((($(date +%s) - fecha) / 86400))
  if [ "$dias" -lt 7 ]; then
    if [ "$auto" = 1 ]; then
      say "faltan $((7 - dias)) días para borrar el disco viejo"
      return 0
    fi
    die "el disco viejo se guarda 7 días: faltan $((7 - dias))"
  fi
  [ "$(volid_de "$(conf_valor rootfs)")" = "$nuevo" ] || die "el CT no corre desde la SSD ($nuevo): no borro nada"
  esta running || die "el CT no está en marcha: no borro nada"
  salud || die "PRE no responde: no borro nada"
  if pct config "$CT" | grep -E '^(rootfs|mp[0-9]+): ' | sed -E 's/^[^ ]+ //; s/,.*//' | grep -qx "$viejo"; then
    die "el disco viejo ($viejo) sigue en uso: no lo borro"
  fi
  clave=$(pct config "$CT" | awk -v v="$viejo" '/^unused[0-9]+: / { sub(/:$/, "", $1); if ($2 == v) print $1 }')
  [ -z "$clave" ] || pct set "$CT" --delete "$clave"
  if pvesm list "$ORIGEN" | awk '{ print $1 }' | grep -qx "$viejo"; then pvesm free "$viejo"; fi
  if pvesm list "$ORIGEN" | awk '{ print $1 }' | grep -qx "$viejo"; then die "el disco viejo sigue ahí: $viejo"; fi
  mv "$ESTADO/migrado" "$ESTADO/migrado.limpiado-$(date +%s)"
  rm -f "$CRON_DIR/pre-ssd-limpiar"
  say "disco viejo borrado: $viejo"
}

b64() { printf '%s' "$1" | base64 -w0; }

# The weekly copy of the whole CT on the HDD pool (4 kept), a Discord alert when it fails, the weekly fstrim of the
# CT's image and a copy of the host config next to the backups. Running it again changes nothing.
copias() {
  local url base token
  url=$(pct exec "$CT" -- cat /opt/elclub/pre/alertmanager/discord-webhook | tr -d '\r\n')
  base=$(printf '%s' "$url" | sed -nE 's#^(https://[^/]+/api/webhooks/)[0-9]+/[A-Za-z0-9_-]+$#\1#p')
  [ -n "$base" ] || die "el webhook de Discord de PRE no tiene la forma https://…/api/webhooks/<id>/<token>: no creo nada"
  token=${url#"$base"}
  zfs list -H -o name "$COPIAS_DATASET" > /dev/null 2>&1 || zfs create "$COPIAS_DATASET"
  pvesm status --storage copias-ct > /dev/null 2>&1 ||
    pvesm add dir copias-ct --path "$COPIAS_DIR" --content backup --is_mountpoint yes
  pvesh get /cluster/backup/pre-semanal > /dev/null 2>&1 ||
    pvesh create /cluster/backup --id pre-semanal --vmid "$CT" --schedule 'sun 05:30' --storage copias-ct --mode stop \
      --compress zstd --prune-backups keep-last=4 --enabled 1 --notification-mode notification-system \
      --comment "Copia semanal de PRE (pre-ssd.sh)" > /dev/null
  if ! pvesh get /cluster/notifications/endpoints/webhook/discord-pre > /dev/null 2>&1; then
    # As in Proxmox's docs: the host and path in the URL, the id/token part as a secret.
    pvesh create /cluster/notifications/endpoints/webhook --name discord-pre --url "${base}{{ secrets.token }}" --method post \
      --header "name=Content-Type,value=$(b64 application/json)" \
      --body "$(b64 '{"content":"Copia semanal de PRE en Proxmox: {{ escape title }}"}')" \
      --secret "name=token,value=$(b64 "$token")" --comment "Avisos de las copias de PRE (pre-ssd.sh)" > /dev/null
  fi
  pvesh get /cluster/notifications/matchers/pre-copias > /dev/null 2>&1 ||
    pvesh create /cluster/notifications/matchers --name pre-copias --target discord-pre --match-field exact:type=vzdump \
      --match-severity warning,error --mode all --comment "Copias de PRE que fallan (pre-ssd.sh)" > /dev/null
  {
    printf '# pre-ssd.sh copias: weekly upkeep of CT %s on the SSD (spec 2026-12-15). The weekly copy runs at 5:30.\n' "$CT"
    printf '%s\n' "$CRON_PATH"
    printf '30 6 * * 0 root /usr/sbin/pct fstrim %s > /var/log/pre-ssd-fstrim.log 2>&1\n' "$CT"
    printf '45 6 * * 0 root mountpoint -q %s && mkdir -p %s/host && cp /etc/network/interfaces /etc/pve/storage.cfg /etc/pve/jobs.cfg /etc/pve/lxc/%s.conf %s/host/\n' \
      "$COPIAS_DIR" "$COPIAS_DIR" "$CT" "$COPIAS_DIR"
  } > "$CRON_DIR/pre-ssd"
  say "copias listas: semanal del CT $CT los domingos a las 5:30 en copias-ct (4 guardadas), aviso a Discord si falla, recorte del disco y copia de la configuración del host"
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
    ensayo) ensayo ;;
    migrar) migrar ;;
    volver) volver "${2:-}" ;;
    limpiar) limpiar "${2:-}" ;;
    copias) copias ;;
    *) uso ;;
  esac
}

main "$@"
