#!/bin/sh
# The PRE container's own memory and CPU for Prometheus (scaling step 2, 2026-12-14). CT 103 is an LXC: lxcfs answers
# /proc for the cgroup of whoever reads it, so node-exporter (in its own Docker cgroup) sees its own 64 MB instead.
# This loop reads the container's cgroup (and lxcfs' MemTotal, which an unlimited reader sees as the CT's limit) and
# writes them for node-exporter's textfile collector every 15 s. A missing value writes nothing that round.
# Env (for the tests): CT_SRC (meminfo, cgroup/), CT_OUT (the textfile directory), CT_ONCE=1 (one round, exit code).
set -u
SRC=${CT_SRC:-/ct}
OUT=${CT_OUT:-/textfile}

round() {
  limit=$(awk '/^MemTotal:/ { printf "%.0f", $2 * 1024 }' "$SRC/meminfo") || return 1
  current=$(cat "$SRC/cgroup/memory.current") || return 1
  inactive=$(awk '/^inactive_file / { print $2 }' "$SRC/cgroup/memory.stat") || return 1
  usage=$(awk '/^usage_usec / { printf "%.6f", $2 / 1e6 }' "$SRC/cgroup/cpu.stat") || return 1
  # "0,2-3,5" -> 4
  cpus=$(awk -F, '{ n = 0; for (i = 1; i <= NF; i++) { k = split($i, r, "-"); n += (k == 2 ? r[2] - r[1] + 1 : 1) } print n }' "$SRC/cgroup/cpuset.cpus.effective") || return 1
  for v in "$limit" "$current" "$inactive" "$usage" "$cpus"; do [ -n "$v" ] || return 1; done
  working=$(awk -v c="$current" -v i="$inactive" 'BEGIN { printf "%.0f", c - i }')
  tmp="$OUT/.ct.prom.$$"
  {
    echo '# HELP ct_memory_limit_bytes Memory limit of the PRE container'
    echo '# TYPE ct_memory_limit_bytes gauge'
    echo "ct_memory_limit_bytes $limit"
    echo '# HELP ct_memory_working_set_bytes Memory the PRE container uses, without inactive file cache'
    echo '# TYPE ct_memory_working_set_bytes gauge'
    echo "ct_memory_working_set_bytes $working"
    echo '# HELP ct_cpu_usage_seconds_total CPU time the PRE container has used'
    echo '# TYPE ct_cpu_usage_seconds_total counter'
    echo "ct_cpu_usage_seconds_total $usage"
    echo '# HELP ct_cpus Cores the PRE container may use'
    echo '# TYPE ct_cpus gauge'
    echo "ct_cpus $cpus"
  } > "$tmp" && mv "$tmp" "$OUT/ct.prom"
}

if [ "${CT_ONCE:-}" = 1 ]; then
  round
  exit $?
fi
while :; do
  round 2>/dev/null || echo "ct-stats: a value was missing, nothing written this round" >&2
  sleep 15
done
