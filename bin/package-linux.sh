#!/bin/bash
# C-547: DAEMONS Server for Linux as a .deb that needs nothing else installed (DRAFT).
#   bin/package-linux.sh [arm64|x64] [out-dir]     -> out-dir/daemons-server_<version>_<arm64|amd64>.deb
# Needs dpkg-deb (Debian, Ubuntu, or a Debian container). Installs:
#   /opt/daemons-server/node          Node's own runtime (the official build, its SHA-256 pinned below)
#   /opt/daemons-server/server/       the agent
#   /usr/bin/daemons-server           run it, or `daemons-server install` to start it at login (a systemd user service)
#   /usr/lib/systemd/user/daemons-server.service
# Each person who lends the computer turns it on for themselves (`daemons-server install`): it runs as them, never
# as root, and keeps its settings in ~/.config/daemons-server. ffmpeg is suggested, not required (processing needs it).
set -euo pipefail
ARCH="${1:-$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${2:-$HERE/dist}"
NODE_V=v22.23.5
declare -A NODE_SHA=(
  [arm64]=8bd3dc69eee8f3f226315a80d7d1d4faccf217a4c8fae500168ac2e38f3bdba3
  [x64]=c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1
)
[[ -n "${NODE_SHA[$ARCH]:-}" ]] || { echo "package-linux: arm64 or x64, not $ARCH" >&2; exit 2; }
DEBARCH=$([[ $ARCH == arm64 ]] && echo arm64 || echo amd64)
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$HERE/package.json")
command -v dpkg-deb >/dev/null || { echo "package-linux: needs dpkg-deb (run it on Debian or Ubuntu, or in a container of one)" >&2; exit 2; }

CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/daemons-server"; mkdir -p "$CACHE"
TGZ="$CACHE/node-$NODE_V-linux-$ARCH.tar.gz"
if [[ ! -f "$TGZ" ]]; then curl -fsSL -o "$TGZ.part" "https://nodejs.org/dist/$NODE_V/node-$NODE_V-linux-$ARCH.tar.gz" && mv "$TGZ.part" "$TGZ"; fi
[[ "$(sha256sum "$TGZ" | cut -d' ' -f1)" == "${NODE_SHA[$ARCH]}" ]] || { rm -f "$TGZ"; echo "package-linux: Node's download does not match its pinned SHA-256" >&2; exit 3; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
R="$WORK/root"; O="$R/opt/daemons-server"
mkdir -p "$O/server" "$R/usr/bin" "$R/usr/lib/systemd/user" "$R/usr/share/doc/daemons-server" "$R/DEBIAN"
tar -xzf "$TGZ" -C "$WORK" "node-$NODE_V-linux-$ARCH/bin/node" "node-$NODE_V-linux-$ARCH/LICENSE"
install -m 755 "$WORK/node-$NODE_V-linux-$ARCH/bin/node" "$O/node"
install -m 644 "$WORK/node-$NODE_V-linux-$ARCH/LICENSE" "$R/usr/share/doc/daemons-server/node-LICENSE"
cp -R "$HERE/src" "$HERE/public" "$HERE/package.json" "$O/server/"
install -m 644 "$HERE/LICENSE" "$R/usr/share/doc/daemons-server/copyright"
install -m 644 "$HERE/README.md" "$R/usr/share/doc/daemons-server/README.md"
install -m 755 "$HERE/bin/daemons-server-linux.sh" "$R/usr/bin/daemons-server"
cat > "$R/usr/lib/systemd/user/daemons-server.service" <<UNIT
[Unit]
Description=DAEMONS Server: this computer lent to the household's mind, on its owner's terms
After=network-online.target

[Service]
ExecStart=/opt/daemons-server/node --disable-warning=ExperimentalWarning /opt/daemons-server/server/src/main.ts
WorkingDirectory=/opt/daemons-server/server
Restart=on-failure
RestartSec=30
Nice=15
IOSchedulingClass=idle

[Install]
WantedBy=default.target
UNIT
SIZE=$(du -sk "$R" | cut -f1)
cat > "$R/DEBIAN/control" <<CTL
Package: daemons-server
Version: $VERSION
Architecture: $DEBARCH
Maintainer: CodeMusic <noreply@codemusic.ca>
Installed-Size: $SIZE
Suggests: ffmpeg, bubblewrap
Section: net
Priority: optional
Homepage: https://github.com/CodeMusic/daemons-server
Description: lend this computer to the DAEMONS household's mind (DRAFT)
 DAEMONS Server pairs with a household's hub and takes THE MESH's work -- processing,
 builds, a local model's thinking -- only on its owner's terms, with a dashboard on
 127.0.0.1:4770. Each user turns it on for themselves: daemons-server install.
CTL
mkdir -p "$OUT"
DEB="$OUT/daemons-server_${VERSION}_${DEBARCH}.deb"
dpkg-deb --root-owner-group --build "$R" "$DEB" >/dev/null
echo "package-linux: $DEB ($(du -h "$DEB" | cut -f1); Node $NODE_V)"
