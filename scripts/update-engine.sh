#!/usr/bin/env bash
# Pulls the newest gundam-engine (AGPL-3.0, github.com/fpfrankma/gundam-engine-public) into engine/core.
# Then push: GitHub builds the browser version (workflow "engine"), and scripts/fetch-engine.sh brings it into the app.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
git clone -q --depth 1 https://github.com/fpfrankma/gundam-engine-public.git "$tmp/up"
old=$(cat engine/UPSTREAM 2>/dev/null || echo none)
new=$(git -C "$tmp/up" rev-parse HEAD)
if [ "$old" = "$new" ]; then echo "Engine already up to date ($new)"; exit 0; fi
rm -rf engine/core && mkdir engine/core
cp -r "$tmp/up"/{Cargo.toml,Cargo.lock,LICENSE,README.md,src,cards,history,rules} engine/core/
# the app needs the library only
sed -i '/^\[\[bin\]\]/,/^$/d; /^\[\[test\]\]/,/^$/d; s/^\[lib\]/autobins = false\n\n[lib]/' engine/core/Cargo.toml
echo "$new" > engine/UPSTREAM
rm -rf "$tmp"
(cd engine && cargo test --release -p gunbrew-engine)
echo "Engine updated: $old -> $new"
