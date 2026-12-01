#!/bin/zsh
# C-547: DAEMONS Server as a whole Mac app that needs nothing else installed (DRAFT).
#   bin/package-mac.sh [arm64|x64] [out-dir]      -> out-dir/DAEMONS-Server-<version>-mac-<arch>.zip
# Inside "DAEMONS Server.app": the menu-bar item as its program (mac/Tray.swift, which installs the login agents when
# opened), Node's own runtime (the official build, checked against the SHA-256 pinned below) and the agent's source.
# Signed ad hoc until a Developer ID exists (SIGN="Developer ID Application: ..." signs with it, hardened, and the zip
# can then be notarised); an ad hoc app downloaded from the web must be opened the first time with right-click, Open.
set -euo pipefail
ARCH="${1:-$(uname -m | sed 's/x86_64/x64/')}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${2:-$HERE/dist}"
NODE_V=v22.23.5
typeset -A NODE_SHA=(
  arm64 e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d
  x64   c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422
)
[[ -n "${NODE_SHA[$ARCH]:-}" ]] || { echo "package-mac: arm64 or x64, not $ARCH" >&2; exit 2; }
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$HERE/package.json")
SIGN="${SIGN:--}"

# Node's runtime, fetched once and kept, refused if its hash is not the pinned one
CACHE="$HOME/.cache/daemons-server"; mkdir -p "$CACHE"
TGZ="$CACHE/node-$NODE_V-darwin-$ARCH.tar.gz"
if [[ ! -f "$TGZ" ]]; then curl -fsSL -o "$TGZ.part" "https://nodejs.org/dist/$NODE_V/node-$NODE_V-darwin-$ARCH.tar.gz" && mv "$TGZ.part" "$TGZ"; fi
GOT=$(shasum -a 256 "$TGZ" | cut -d' ' -f1)
[[ "$GOT" == "${NODE_SHA[$ARCH]}" ]] || { rm -f "$TGZ"; echo "package-mac: Node's download does not match its pinned SHA-256" >&2; exit 3; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
APP="$WORK/DAEMONS Server.app"; C="$APP/Contents"
mkdir -p "$C/MacOS" "$C/Resources/server"
tar -xzf "$TGZ" -C "$WORK" "node-$NODE_V-darwin-$ARCH/bin/node" "node-$NODE_V-darwin-$ARCH/LICENSE"
mv "$WORK/node-$NODE_V-darwin-$ARCH/bin/node" "$C/Resources/node"
mv "$WORK/node-$NODE_V-darwin-$ARCH/LICENSE" "$C/Resources/node-LICENSE"
# the agent: what it runs, and nothing it does not (no tests, no git, no packaging)
cp -R "$HERE/src" "$HERE/public" "$HERE/package.json" "$HERE/LICENSE" "$HERE/README.md" "$C/Resources/server/"
swiftc -O -target "$([[ $ARCH == arm64 ]] && echo arm64 || echo x86_64)-apple-macos13" -o "$C/MacOS/daemons-server-tray" "$HERE/mac/Tray.swift"
cat > "$C/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>DAEMONS Server</string>
  <key>CFBundleDisplayName</key><string>DAEMONS Server</string>
  <key>CFBundleIdentifier</key><string>ca.codemusic.daemons-server.tray</string>
  <key>CFBundleExecutable</key><string>daemons-server-tray</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PL
if [[ "$SIGN" == "-" ]]; then
  codesign -s - -f "$C/MacOS/daemons-server-tray"
  codesign -s - -f "$APP"                                   # Node keeps its own signature (the Node project's)
else
  # Node compiles JavaScript as it runs: signed again under the hardened runtime, it needs leave to (as its own build has)
  cat > "$WORK/node.entitlements" <<EN
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
</dict></plist>
EN
  codesign -s "$SIGN" -f --options runtime --timestamp --entitlements "$WORK/node.entitlements" "$C/Resources/node"
  codesign -s "$SIGN" -f --options runtime --timestamp "$C/MacOS/daemons-server-tray"
  codesign -s "$SIGN" -f --options runtime --timestamp "$APP"
fi
codesign --verify --strict "$APP"
mkdir -p "$OUT"
ZIP="$OUT/DAEMONS-Server-$VERSION-mac-$ARCH.zip"
rm -f "$ZIP"; ditto -c -k --sequesterRsrc --keepParent "$APP" "$ZIP"
echo "package-mac: $ZIP ($(du -h "$ZIP" | cut -f1); Node $NODE_V, $([[ "$SIGN" == "-" ]] && echo "signed ad hoc" || echo "signed by $SIGN"))"
