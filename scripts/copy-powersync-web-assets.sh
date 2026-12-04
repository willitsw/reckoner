#!/bin/sh
set -eu
# Copy pre-bundled PowerSync workers into Expo's public/ for Metro web.
# Required because Expo cannot rewrite import.meta.url worker constructors.
cd "$(dirname "$0")/.."
if [ ! -d node_modules/@powersync/web ]; then
  echo "skip powersync web assets: @powersync/web not installed"
  exit 0
fi
npx --no-install powersync-web copy-assets -o public
# Source maps are not needed at runtime and bloat the tree.
find public/@powersync -name '*.map' -delete 2>/dev/null || true
echo "PowerSync web workers ready under public/@powersync"
