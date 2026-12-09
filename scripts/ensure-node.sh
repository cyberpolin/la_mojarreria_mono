#!/usr/bin/env bash
# Installs an official Node.js build for the current user (no sudo) and
# prints the path to its `node` binary. Lets one PM2 app run on a newer Node
# (PM2 `interpreter`) without changing the server's system Node or the other
# apps. Downloads are checked against nodejs.org's SHASUMS256.txt.
#
# Usage: scripts/ensure-node.sh v22.23.5
set -euo pipefail

VERSION="${1:?usage: ensure-node.sh <version, e.g. v22.23.5>}"
case "$VERSION" in v*) ;; *) VERSION="v$VERSION" ;; esac

case "$(uname -m)" in
  x86_64) ARCH="x64" ;;
  aarch64 | arm64) ARCH="arm64" ;;
  *)
    echo "ensure-node: unsupported architecture $(uname -m)" >&2
    exit 1
    ;;
esac

ROOT="${TAKU_NODE_ROOT:-$HOME/.local/share/taku-node}"
NAME="node-$VERSION-linux-$ARCH"
DIR="$ROOT/$NAME"

if [ ! -x "$DIR/bin/node" ]; then
  mkdir -p "$ROOT"
  TMP="$(mktemp -d "$ROOT/.download.XXXXXX")"
  trap 'rm -rf "$TMP"' EXIT
  FILE="$NAME.tar.gz"
  echo "ensure-node: downloading $FILE" >&2
  curl -fsSL --retry 3 -o "$TMP/$FILE" "https://nodejs.org/dist/$VERSION/$FILE"
  curl -fsSL --retry 3 -o "$TMP/SHASUMS256.txt" "https://nodejs.org/dist/$VERSION/SHASUMS256.txt"
  (cd "$TMP" && grep "  $FILE\$" SHASUMS256.txt | sha256sum -c - >&2)
  tar -xzf "$TMP/$FILE" -C "$TMP"
  # Another deploy may finish the same install first; either copy is fine.
  mv -T "$TMP/$NAME" "$DIR" 2>/dev/null || true
fi

if [ ! -x "$DIR/bin/node" ]; then
  echo "ensure-node: $DIR/bin/node is missing after install" >&2
  exit 1
fi
echo "ensure-node: using $("$DIR/bin/node" --version) at $DIR" >&2
echo "$DIR/bin/node"
