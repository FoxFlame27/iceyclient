#!/bin/bash
# Builds the Icey mod on this computer and starts the launcher from the
# source code. No GitHub Actions, no installer.
#
#   bash tools/test-local.sh              mod for Minecraft 1.21.11 and 26.4, then launcher
#   bash tools/test-local.sh 1.21.11      another version (1.21, 1.21.2, 1.21.4, 1.21.5, 1.21.6, 1.21.8,
#                                         1.21.9, 1.21.11, 26.2, 26.3, 26.4, 1.8.9)
#   bash tools/test-local.sh all          every version (slow)
#   bash tools/test-local.sh launcher     only the launcher, mod left as it is
#
# BUILD_ONLY=1 builds without starting the launcher.
# Java 25 and Node are downloaded to ~/.icey-build if they are missing.
set -euo pipefail

WHAT="${1:-default}"
TOOLS="$HOME/.icey-build"

HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$HERE/../main.js" ]; then REPO="$(cd "$HERE/.." && pwd)"; else REPO="$HOME/iceyclient"; fi
[ -f "$REPO/main.js" ] || { echo "Icey Client code not found in $REPO"; exit 1; }

say() { printf '\n==> %s\n' "$*"; }

# Same versions as .github/workflows/build.yml
versions_for() {
  case "$1" in
    1.21)    LOADER=0.16.14; FABRIC=0.102.0+1.21 ;;
    1.21.2)  LOADER=0.16.14; FABRIC=0.106.1+1.21.2 ;;
    1.21.4)  LOADER=0.16.14; FABRIC=0.119.4+1.21.4 ;;
    1.21.5)  LOADER=0.16.14; FABRIC=0.128.2+1.21.5 ;;
    1.21.6)  LOADER=0.16.14; FABRIC=0.128.2+1.21.6 ;;
    1.21.8)  LOADER=0.16.14; FABRIC=0.136.1+1.21.8 ;;
    1.21.9)  LOADER=0.18.4; FABRIC=0.134.1+1.21.9 ;;
    1.21.11) LOADER=0.16.14; FABRIC=0.141.4+1.21.11 ;;
    26.2)    LOADER=0.19.5;  FABRIC=0.160.0+26.2 ;;
    26.3)    LOADER=0.19.5;  FABRIC=0.161.0+26.3 ;;
    26.4)    LOADER=0.20.1;  FABRIC=0.169.3+26.4.1 ;;
    1.8.9)   ;;
    *) echo "Unknown Minecraft version: $1 (use 1.21, 1.21.2, 1.21.4, 1.21.5, 1.21.6, 1.21.8, 1.21.9, 1.21.11, 26.2, 26.3, 26.4, 1.8.9, all or launcher)"; exit 1 ;;
  esac
}

case "$WHAT" in
  all) LIST="1.21 1.21.2 1.21.4 1.21.5 1.21.6 1.21.8 1.21.9 1.21.11 26.2 26.3 26.4 1.8.9" ;;
  default) LIST="1.21.11 26.4" ;;
  launcher) LIST="" ;;
  *) versions_for "$WHAT"; LIST="$WHAT" ;;
esac

case "$(uname -s)" in Darwin) JOS=mac; NOS=darwin ;; *) JOS=linux; NOS=linux ;; esac
case "$(uname -m)" in arm64|aarch64) JARCH=aarch64; NARCH=arm64 ;; *) JARCH=x64; NARCH=x64 ;; esac

is_java25() { [ -x "$1/bin/java" ] && "$1/bin/java" -version 2>&1 | grep -q 'version "25'; }

setup_java() {
  local found=""
  if [ -n "${JAVA_HOME:-}" ] && is_java25 "$JAVA_HOME"; then return; fi
  if [ "$JOS" = mac ]; then found="$(/usr/libexec/java_home -v 25 2>/dev/null || true)"; fi
  if [ -z "$found" ] || ! is_java25 "$found"; then
    found="$TOOLS/jdk25"; [ "$JOS" = mac ] && found="$found/Contents/Home"
    if ! is_java25 "$found"; then
      say "Downloading Java 25 (once)"
      rm -rf "$TOOLS/jdk25"; mkdir -p "$TOOLS/jdk25"
      curl -fL --retry 3 -o "$TOOLS/jdk25.tar.gz" \
        "https://api.adoptium.net/v3/binary/latest/25/ga/$JOS/$JARCH/jdk/hotspot/normal/eclipse"
      tar -xzf "$TOOLS/jdk25.tar.gz" -C "$TOOLS/jdk25" --strip-components=1
      rm -f "$TOOLS/jdk25.tar.gz"
      is_java25 "$found" || { echo "Java 25 did not install correctly"; exit 1; }
    fi
  fi
  export JAVA_HOME="$found"
}

setup_node() {
  command -v npm >/dev/null 2>&1 && return
  if [ ! -x "$TOOLS/node/bin/npm" ]; then
    say "Downloading Node (once)"
    local base="https://nodejs.org/dist/latest-v22.x" file
    file="$(curl -fsSL "$base/SHASUMS256.txt" | awk '{print $2}' | grep -- "-$NOS-$NARCH.tar.gz\$")"
    rm -rf "$TOOLS/node"; mkdir -p "$TOOLS/node"
    curl -fL --retry 3 -o "$TOOLS/node.tar.gz" "$base/$file"
    tar -xzf "$TOOLS/node.tar.gz" -C "$TOOLS/node" --strip-components=1
    rm -f "$TOOLS/node.tar.gz"
  fi
  export PATH="$TOOLS/node/bin:$PATH"
}

if [ -n "$LIST" ]; then
  setup_java
  for v in $LIST; do
    say "Building the Icey mod for Minecraft $v"
    if [ "$v" = 1.8.9 ]; then
      (cd "$REPO/mod-legacy" && bash ./gradlew build)
    else
      versions_for "$v"
      (cd "$REPO/mod" && bash ./gradlew build -Pminecraft_version="$v" -Ploader_version="$LOADER" -Pfabric_version="$FABRIC")
      (cd "$REPO/mod-scroll" && bash ./gradlew build -Pminecraft_version="$v" -Ploader_version="$LOADER")
    fi
  done
fi

setup_node
cd "$REPO"
if [ ! -d node_modules/electron/dist ]; then
  say "Installing the launcher's packages (once)"
  npm install
fi

if [ "${BUILD_ONLY:-}" = 1 ]; then say "Build finished"; exit 0; fi
say "Starting Icey Client from source. Close the installed Icey Client first. Ctrl+C here stops this one."
npm start
