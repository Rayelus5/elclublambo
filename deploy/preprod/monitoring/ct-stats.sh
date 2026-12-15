#!/bin/sh
# The PRE container's own memory and CPU for Prometheus (scaling step 2, 2026-12-14). CT 103 is an LXC: lxcfs answers
# /proc for the cgroup of whoever reads it, so node-exporter (in its own Docker cgroup) sees its own 64 MB instead.
# This loop reads the container's cgroup (and lxcfs' MemTotal, which an unlimited reader sees as the CT's limit) and
# writes them for node-exporter's textfile collector every 15 s. A missing value writes nothing that round.
# It also publishes which game color the porter serves (desplegar.sh's `activo`, scaling step 4b), in its own file, so
# an alert can tell the active color being down from the free one being stopped.
# Env (for the tests): CT_SRC (meminfo, cgroup/), CT_OUT (the textfile directory), CT_ACTIVO (the active color file),
# CT_ONCE=1 (one round, exit code).
set -u
SRC=${CT_SRC:-/ct}
OUT=${CT_OUT:-/textfile}
ACTIVO=${CT_ACTIVO:-/galaxy/activo}

# Without a valid color, no file: a stale one would keep pointing at the old color.
active_color() {
  c=""
  [ -r "$ACTIVO" ] && c=$(tr -d ' \r\n' < "$ACTIVO")
  case "$c" in
    blue | green) ;;
    *)
      rm -f "$OUT/activo.prom"
      return 0
      ;;
  esac
  tmp="$OUT/.activo.prom.$$"
  {
    echo '# HELP ct_active_color The game color the porter serves (1) and the other one (0)'
    echo '# TYPE ct_active_color gauge'
    for x in blue green; do
      if [ "$x" = "$c" ]; then v=1; else v=0; fi
      echo "ct_active_color{color=\"$x\"} $v"
    done
  } > "$tmp" && mv "$tmp" "$OUT/activo.prom"
}

round() {
  limit=$(awk '/^MemTotal:/ { printf "%.0f", $2 * 1024 }' "$SRC/meminfo") || return 1
  current=$(cat "$SRC/cgroup/memory.current") || return 1
  # What the kernel gives back when asked: the files' pages (tmpfs, in shmem, is no cache) and its reclaimable slab. On
  # ext4 (the SSD) they count in this cgroup, so they would fill the panel and ring «Poca memoria» with nothing wrong.
  # Every value or none: without one of them the memory would look bigger than it is.
  cache=$(awk '/^(file|slab_reclaimable) / { c += $2; n++ } /^shmem / { c -= $2; n++ } END { if (n == 3) printf "%.0f", c }' "$SRC/cgroup/memory.stat") || return 1
  usage=$(awk '/^usage_usec / { printf "%.6f", $2 / 1e6 }' "$SRC/cgroup/cpu.stat") || return 1
  # "0,2-3,5" -> 4
  cpus=$(awk -F, '{ n = 0; for (i = 1; i <= NF; i++) { k = split($i, r, "-"); n += (k == 2 ? r[2] - r[1] + 1 : 1) } print n }' "$SRC/cgroup/cpuset.cpus.effective") || return 1
  for v in "$limit" "$current" "$cache" "$usage" "$cpus"; do [ -n "$v" ] || return 1; done
  used=$(awk -v m="$current" -v c="$cache" 'BEGIN { printf "%.0f", m - c }')
  tmp="$OUT/.ct.prom.$$"
  {
    echo '# HELP ct_memory_limit_bytes Memory limit of the PRE container'
    echo '# TYPE ct_memory_limit_bytes gauge'
    echo "ct_memory_limit_bytes $limit"
    echo '# HELP ct_memory_used_bytes Memory the PRE container uses, without the disk cache'
    echo '# TYPE ct_memory_used_bytes gauge'
    echo "ct_memory_used_bytes $used"
    echo '# HELP ct_cpu_usage_seconds_total CPU time the PRE container has used'
    echo '# TYPE ct_cpu_usage_seconds_total counter'
    echo "ct_cpu_usage_seconds_total $usage"
    echo '# HELP ct_cpus Cores the PRE container may use'
    echo '# TYPE ct_cpus gauge'
    echo "ct_cpus $cpus"
  } > "$tmp" && mv "$tmp" "$OUT/ct.prom"
}

if [ "${CT_ONCE:-}" = 1 ]; then
  active_color
  round
  exit $?
fi
while :; do
  active_color
  round 2>/dev/null || echo "ct-stats: a value was missing, nothing written this round" >&2
  sleep 15
done
