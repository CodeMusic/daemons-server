#!/bin/bash
# C-547: DAEMONS Server for Linux as a .deb or an .rpm that needs nothing else installed (DRAFT).
#   bin/package-linux.sh [arm64|x64] [out-dir] [deb|rpm]
#     deb (the default)  -> out-dir/daemons-server_<version>_<arm64|amd64>.deb             needs dpkg-deb (Debian, Ubuntu)
#     rpm                -> out-dir/daemons-server-<version>-1.<aarch64|x86_64>.rpm        needs rpmbuild (Fedora: rpm-build)
# A container of either system will do. Installs:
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
FORMAT="${3:-deb}"
[[ "$FORMAT" == deb || "$FORMAT" == rpm ]] || { echo "package-linux: deb or rpm, not $FORMAT" >&2; exit 2; }
NODE_V=v22.23.5
declare -A NODE_SHA=(
  [arm64]=8bd3dc69eee8f3f226315a80d7d1d4faccf217a4c8fae500168ac2e38f3bdba3
  [x64]=c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1
)
[[ -n "${NODE_SHA[$ARCH]:-}" ]] || { echo "package-linux: arm64 or x64, not $ARCH" >&2; exit 2; }
DEBARCH=$([[ $ARCH == arm64 ]] && echo arm64 || echo amd64)
RPMARCH=$([[ $ARCH == arm64 ]] && echo aarch64 || echo x86_64)
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$HERE/package.json")
if [[ $FORMAT == deb ]]; then
  command -v dpkg-deb >/dev/null || { echo "package-linux: needs dpkg-deb (run it on Debian or Ubuntu, or in a container of one)" >&2; exit 2; }
else
  command -v rpmbuild >/dev/null || { echo "package-linux: needs rpmbuild (Fedora's rpm-build, or a container with it)" >&2; exit 2; }
fi

CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/daemons-server"; mkdir -p "$CACHE"
TGZ="$CACHE/node-$NODE_V-linux-$ARCH.tar.gz"
if [[ ! -f "$TGZ" ]]; then curl -fsSL -o "$TGZ.part" "https://nodejs.org/dist/$NODE_V/node-$NODE_V-linux-$ARCH.tar.gz" && mv "$TGZ.part" "$TGZ"; fi
[[ "$(sha256sum "$TGZ" | cut -d' ' -f1)" == "${NODE_SHA[$ARCH]}" ]] || { rm -f "$TGZ"; echo "package-linux: Node's download does not match its pinned SHA-256" >&2; exit 3; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
R="$WORK/root"; O="$R/opt/daemons-server"
mkdir -p "$O/server" "$R/usr/bin" "$R/usr/lib/systemd/user" "$R/usr/share/doc/daemons-server"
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
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"

if [[ $FORMAT == rpm ]]; then
  # Node is packed exactly as its project built it: no stripping, no debug package, no build-id links
  cat > "$WORK/daemons-server.spec" <<SPEC
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _build_id_links none
Name: daemons-server
Version: $VERSION
Release: 1
Summary: Lend this computer to the DAEMONS household's mind (DRAFT)
License: MIT
URL: https://github.com/CodeMusic/daemons-server
Suggests: ffmpeg
Suggests: bubblewrap

%description
DAEMONS Server pairs with a household's hub and takes THE MESH's work (processing,
builds, a local model's thinking) only on its owner's terms, with a dashboard on
127.0.0.1:4770. Each user turns it on for themselves: daemons-server install.

%install
mkdir -p %{buildroot}
cp -a "$R/." %{buildroot}/

%files
%defattr(-,root,root,-)
/opt/daemons-server
/usr/bin/daemons-server
/usr/lib/systemd/user/daemons-server.service
/usr/share/doc/daemons-server
SPEC
  rpmbuild -bb --quiet --target "$RPMARCH-linux" --define "_topdir $WORK/rpm" --define "_rpmdir $WORK/out" "$WORK/daemons-server.spec"
  RPM="$OUT/daemons-server-$VERSION-1.$RPMARCH.rpm"
  mv "$WORK/out/$RPMARCH/$(basename "$RPM")" "$RPM"
  echo "package-linux: $RPM ($(du -h "$RPM" | cut -f1); Node $NODE_V)"
  exit 0
fi

SIZE=$(du -sk "$R" | cut -f1)
mkdir -p "$R/DEBIAN"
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
DEB="$OUT/daemons-server_${VERSION}_${DEBARCH}.deb"
dpkg-deb --root-owner-group --build "$R" "$DEB" >/dev/null
echo "package-linux: $DEB ($(du -h "$DEB" | cut -f1); Node $NODE_V)"
