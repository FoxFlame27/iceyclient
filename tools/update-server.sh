#!/bin/bash
# Puts the newest backend-server/server.js on the server that runs it.
# Run from your own computer, in the project folder:
#   ssh -i ~/Downloads/hetzner_rsa root@138.199.163.183 'bash -s' < tools/update-server.sh
# It finds the running Icey server by itself, tries the new file on a spare
# port first, keeps the old one as server.old.js and puts it back if the new
# one does not answer. Nothing else on the machine is touched.
main() {
  set -u
  SRC="${ICEY_SRC:-https://raw.githubusercontent.com/FoxFlame27/iceyclient/main/backend-server/server.js}"
  say() { echo "==> $*"; }
  look() {
    say "What runs here (send this to Claude):"
    systemctl list-units --type=service --state=running --no-legend 2>/dev/null | awk '{print $1}' | grep -vE '^(systemd|getty|serial|user@|dbus|cron|ssh|polkit|rsyslog|unattended|multipathd|udisks|ModemManager|qemu)' | tr '\n' ' '; echo
    docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}' 2>/dev/null
    grep -rnE 'server_name|location|proxy_pass' /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | grep -iE 'icey|/net' | head -20
    find /home /opt /srv /var/www /root -maxdepth 6 -name server.js -not -path '*/node_modules/*' 2>/dev/null | xargs -r grep -l icey-client-network 2>/dev/null
  }

  PID=; FILE=
  for d in /proc/[0-9]*; do
    p=${d#/proc/}
    tr '\0' '\n' < "$d/cmdline" 2>/dev/null | head -1 | grep -qE '(^|/)node$|^node' || continue
    cwd=$(readlink "$d/cwd") || continue
    js=$(tr '\0' '\n' < "$d/cmdline" | tail -n +2 | grep -E '\.js$' | head -1)
    [ -n "$js" ] || continue
    case "$js" in /*) f=$js ;; *) f=$cwd/$js ;; esac
    if grep -q icey-client-network "$d/root$f" 2>/dev/null; then PID=$p; FILE=$f; break; fi
  done
  if [ -z "$PID" ]; then say "NOT CHANGED: no running Icey server found."; look; return 1; fi
  if grep -qE 'docker|containerd|libpod' "/proc/$PID/cgroup"; then say "NOT CHANGED: the Icey server runs in a container ($FILE)."; look; return 1; fi

  DIR=$(dirname "$FILE")
  UNIT=$(grep -oE '[A-Za-z0-9@_.-]+\.service' "/proc/$PID/cgroup" | tail -1)
  PORT=$(tr '\0' '\n' < "/proc/$PID/environ" | sed -n 's/^PORT=//p' | head -1); PORT=${PORT:-8787}
  NODE=$(readlink "/proc/$PID/exe")
  say "Found it: $FILE (service: ${UNIT:-none}, port $PORT)"
  case "$UNIT" in ''|user@*|session*|ssh*) say "NOT CHANGED: it was not started by a service, so it could not be restarted safely."; look; return 1 ;; esac

  NEW=$DIR/server.new.js; T=$(mktemp -d)
  curl -fsSL "$SRC" -o "$NEW" && "$NODE" --check "$NEW" || { say "NOT CHANGED: the new file could not be downloaded."; rm -f "$NEW"; return 1; }
  # A try on a spare port, with an empty data folder.
  (cd "$DIR" && exec env -i PATH="$PATH" PORT=18799 DATA_DIR="$T" "$NODE" "$NEW") > "$T/log" 2>&1 &
  TRY=$!
  OK=; for i in 1 2 3 4 5 6 7 8; do sleep 1; curl -fs -m 3 'http://127.0.0.1:18799/emotes?uuids=00000000-0000-4000-8000-000000000000' >/dev/null && { OK=1; break; }; done
  kill $TRY 2>/dev/null; wait $TRY 2>/dev/null
  if [ -z "$OK" ]; then say "NOT CHANGED: the new file does not start here:"; tail -8 "$T/log"; rm -rf "$T" "$NEW"; return 1; fi
  rm -rf "$T"; say "The new file works here"

  restart() { case "$UNIT" in pm2*) kill "$PID" ;; *) systemctl restart "$UNIT" ;; esac; }
  up() { for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -fs -m 3 "http://127.0.0.1:$PORT/$1" >/dev/null && return 0; done; return 1; }
  cp -p "$FILE" "$DIR/server.old.js" && cat "$NEW" > "$FILE" && rm -f "$NEW" || { say "FAILED: the file could not be written."; return 1; }
  restart
  if up 'emotes?uuids=00000000-0000-4000-8000-000000000000'; then say "DONE: the Icey server is updated, emotes work now."; return 0; fi
  say "The new one did not answer, putting the old one back"
  cat "$DIR/server.old.js" > "$FILE"; restart
  up health && say "NOT CHANGED: the old server runs again." || say "PROBLEM: the server does not answer."
  journalctl -u "$UNIT" -n 15 --no-pager 2>/dev/null
  return 1
}
main
