#!/bin/bash
# C-547: DAEMONS Server on Linux, run at login as a systemd user service (DRAFT). Installed as /usr/bin/daemons-server
# by the .deb or the .rpm (bin/package-linux.sh), or run from a checkout of the repository:
#   daemons-server                 run the agent here, in the foreground (the dashboard at http://127.0.0.1:4770/)
#   daemons-server install         start it now and at every login, as you (never as root)
#   daemons-server uninstall       stop it and no longer start it (its settings and ARETE stay in ~/.config/daemons-server)
#   daemons-server restart | status | log [n]
# To keep it working while nobody is logged in: `loginctl enable-linger $USER` (your choice; it is not done for you).
set -euo pipefail
SELF="$(readlink -f "$0")"
if [[ -x /opt/daemons-server/node && "$SELF" == /usr/bin/* ]]; then
  NODE=/opt/daemons-server/node; SERVER=/opt/daemons-server/server; PACKAGED=1
else
  SERVER="$(cd "$(dirname "$SELF")/.." && pwd)"; NODE="$(command -v node || true)"; PACKAGED=0
  [[ -n "$NODE" ]] || { echo "daemons-server: Node 22.18 or newer is needed (or install the .deb or .rpm, which carry their own)" >&2; exit 2; }
fi
UNIT=daemons-server.service
USERUNIT="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$UNIT"
[[ $EUID -ne 0 || "${1:-run}" == run ]] || { echo "daemons-server: run this as the person lending the computer, not as root" >&2; exit 2; }

case "${1:-run}" in
  run) cd "$SERVER" && exec "$NODE" --disable-warning=ExperimentalWarning src/main.ts ;;
  install)
    if [[ $PACKAGED == 0 ]]; then      # a checkout: a unit of the user's own, pointing here
      mkdir -p "$(dirname "$USERUNIT")"
      cat > "$USERUNIT" <<U
[Unit]
Description=DAEMONS Server (from $SERVER)
After=network-online.target

[Service]
ExecStart=$NODE --disable-warning=ExperimentalWarning $SERVER/src/main.ts
WorkingDirectory=$SERVER
Restart=on-failure
RestartSec=30
Nice=15
IOSchedulingClass=idle

[Install]
WantedBy=default.target
U
    fi
    systemctl --user daemon-reload
    systemctl --user enable --now "$UNIT"
    echo "daemons-server: running; the dashboard at http://127.0.0.1:4770/ (pair it there from CIRCLES)" ;;
  uninstall)
    systemctl --user disable --now "$UNIT" 2>/dev/null || true
    [[ -f "$USERUNIT" ]] && rm -f "$USERUNIT" && systemctl --user daemon-reload
    echo "daemons-server: stopped and no longer started (settings and ARETE kept in ${XDG_CONFIG_HOME:-$HOME/.config}/daemons-server)" ;;
  restart) systemctl --user restart "$UNIT" && echo "daemons-server: started again" ;;
  status) systemctl --user status "$UNIT" --no-pager ;;
  log) journalctl --user -u "$UNIT" -n "${2:-40}" --no-pager ;;
  *) sed -n '2,8p' "$SELF" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
