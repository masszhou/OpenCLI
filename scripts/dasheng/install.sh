#!/usr/bin/env bash
# Install only committed files. No Chrome access, pairing, daemon reload or PATH edits.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
repo=$(git rev-parse --show-toplevel)
cd "$repo"
if [[ -n "$(git status --porcelain --untracked-files=normal)" ]]; then
  echo 'Use a clean checkout of the reviewed commit.' >&2
  exit 1
fi
sha=$(git rev-parse --verify HEAD)
base="$HOME/.local/share/opencli-dasheng/builds"
target="$base/$sha"
mkdir -p "$base"
if [[ -e "$target" || -L "$target" ]]; then
  echo "Already exists, refusing to replace $target" >&2
  exit 1
fi
stage=$(mktemp -d "$base/.build.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/src" "$stage/out" "$stage/home"
git archive "$sha" | tar -xf - -C "$stage/src"
cd "$stage/src"
export npm_config_cache="${npm_config_cache:-$HOME/.npm}"
export HOME="$stage/home" OPENCLI_CONFIG_DIR="$stage/home/config" OPENCLI_CACHE_DIR="$stage/home/cache"
export CONTINUOUS_INTEGRATION=1
unset OPENCLI_PROFILE OPENCLI_CDP_ENDPOINT OPENCLI_ALLOWED_EXTENSION_IDS OPENCLI_DAEMON_PORT
flags=(--ignore-scripts --no-audit --no-fund --prefer-offline)
npm ci "${flags[@]}"
npm --prefix extension ci "${flags[@]}"
npm run check
npm --prefix extension run typecheck
npm --prefix extension run build
cmp extension/dist/background.js "$repo/extension/dist/background.js"
cmp cli-manifest.json "$repo/cli-manifest.json"
node_modules/.bin/vitest run --project extension
node_modules/.bin/vitest run --project unit src/daemon.test.ts src/user-config.test.ts src/browser/daemon-client.test.ts
node --import tsx --test scripts/dasheng/*.test.mjs

out="$stage/out"
node extension/scripts/package-release.mjs --out "$out/extension"
mkdir -p "$out/config" "$out/scripts/dasheng" "$out/docs/zh"
cp -R dist clis skills package.json package-lock.json cli-manifest.json LICENSE "$out/"
cp -R docs/guide "$out/docs/"
cp -R docs/zh/guide "$out/docs/zh/"
cp scripts/dasheng/{cli,pair,integrity}.mjs "$out/scripts/dasheng/"
cp extension/package-lock.json "$out/extension-lock.json"
printf '%s\n' "$sha" > "$out/SOURCE"
printf 'node %s\nnpm %s\n' "$(node -v)" "$(npm -v)" > "$out/TOOLCHAIN"
cd "$out"
npm ci --omit=dev "${flags[@]}"
node --input-type=module -e '
  import { DASHENG_EXTENSION_ID as id } from "./dist/src/dasheng.js";
  import { writeFileSync } from "node:fs";
  writeFileSync("config/config.json", JSON.stringify({allowedExtensionIds: [id]}) + "\n", {flag:"wx", mode:0o600});
'
chmod 700 scripts/dasheng/cli.mjs
node scripts/dasheng/cli.mjs --version
node scripts/dasheng/integrity.mjs --create
cd "$repo"
# All build and test outputs are disposable until the final move.
mv "$out" "$target"
printf 'Installed %s\nLoad unpacked in 大圣 only: %s/extension\n' "$target" "$target"
