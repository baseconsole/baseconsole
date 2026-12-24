#!/bin/bash
# Runs the actual diagnostics and prints a plain-text report, then this
# whole output is served over HTTP by socat on every request (see the
# invocation at the bottom). Each check is independent and captured
# separately so a single failure doesn't hide the others.

run_report() {
  echo "=== BaseConsole Cloudflare Containers feasibility check ==="
  echo

  echo "--- 1. unshare(CLONE_NEWUSER) via util-linux unshare ---"
  if unshare --user --map-root-user /bin/true 2>&1; then
    echo "RESULT: unshare --user works"
  else
    echo "RESULT: unshare --user FAILED (see error above)"
  fi
  echo

  echo "--- 2. bwrap basic unprivileged sandbox ---"
  bwrap_out=$(bwrap --unshare-user --unshare-pid --die-with-parent --ro-bind / / -- /bin/echo bwrap-ok 2>&1)
  bwrap_status=$?
  echo "$bwrap_out"
  if [ $bwrap_status -eq 0 ] && echo "$bwrap_out" | grep -q bwrap-ok; then
    echo "RESULT: bwrap unprivileged sandbox WORKS"
  else
    echo "RESULT: bwrap FAILED (exit $bwrap_status)"
  fi
  echo

  echo "--- 3. bwrap with full namespace set (matches internal/sandbox/bwrap.go) ---"
  bwrap_full_out=$(bwrap --unshare-user --unshare-pid --unshare-net --unshare-uts --unshare-ipc --die-with-parent --ro-bind / / --proc /proc --dev /dev -- /bin/echo full-ns-ok 2>&1)
  bwrap_full_status=$?
  echo "$bwrap_full_out"
  if [ $bwrap_full_status -eq 0 ] && echo "$bwrap_full_out" | grep -q full-ns-ok; then
    echo "RESULT: full namespace set WORKS"
  else
    echo "RESULT: full namespace set FAILED (exit $bwrap_full_status)"
  fi
  echo

  echo "--- 4. cgroup v2 delegation ---"
  if [ -r /proc/self/cgroup ]; then
    echo "own cgroup: $(cat /proc/self/cgroup)"
  else
    echo "cannot read /proc/self/cgroup"
  fi
  if [ -f /sys/fs/cgroup/cgroup.controllers ]; then
    echo "available controllers: $(cat /sys/fs/cgroup/cgroup.controllers)"
  else
    echo "no /sys/fs/cgroup/cgroup.controllers - cgroup v2 not mounted as expected"
  fi
  own_dir="/sys/fs/cgroup$(awk -F: '{print $3}' /proc/self/cgroup | head -1)"
  if [ -w "$own_dir/cgroup.subtree_control" ] 2>/dev/null; then
    echo "RESULT: cgroup.subtree_control is writable at $own_dir - delegation available"
  else
    echo "RESULT: cgroup.subtree_control NOT writable at $own_dir - delegation NOT available (resource limits would silently no-op, as cgroup.go already detects and reports honestly)"
  fi
  echo

  echo "--- 5. identity ---"
  echo "id: $(id)"
  echo "kernel: $(uname -a)"
  echo
  echo "=== end of report ==="
}

# Serve the same report on every HTTP request, including /health, so the
# Durable Object's readiness probe gets a 200 immediately.
respond() {
  body=$(run_report)
  printf 'HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n%s' "$body"
}

export -f respond
export -f run_report

exec socat TCP-LISTEN:8080,fork,reuseaddr SYSTEM:"bash -c respond"
