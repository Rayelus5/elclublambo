# One heavy job (capture, still, render) at a time across every shell: `take_lock` waits for out/.render-lock and
# frees it on exit. A lock whose owner process is gone is stale and taken over. Source it from a tools/ script.
take_lock() {
  mkdir -p out
  local lock=out/.render-lock waited=0
  until mkdir "$lock" 2>/dev/null; do
    local owner
    owner=$(cat "$lock/pid" 2>/dev/null || true)
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then rm -rf "$lock"; continue; fi
    # No pid after a minute: a job from an older script that died.
    if [ -z "$owner" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +1 2>/dev/null)" ]; then rm -rf "$lock"; continue; fi
    sleep 4; waited=$((waited + 4))
    if [ "$waited" -gt 5400 ]; then echo "lock: waited 90 min for out/.render-lock" >&2; exit 1; fi
  done
  echo $$ > "$lock/pid"
  trap 'rm -rf out/.render-lock' EXIT
}
