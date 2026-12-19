#!/usr/bin/env bash
# Usage: ./ROLLBACK.sh --test      or ./ROLLBACK.sh --restore
set -euo pipefail
cd -- "$(dirname -- "$0")"
base="交互提案.html"
live="模型联调版.html"
case "${1:-}" in
 --test)
   target="evidence/rollback-copy.html"
   if [[ -e "$target" ]]; then
     [[ ! -L "$target" && -f "$target" ]] && cmp -s "$target" "$base" || { echo "Unexpected test target"; exit 1; }
   fi
   cp -- "$live" "$target"
   ;;
 --restore)
   target="$live"
   ;;
 *) echo "Usage: ./ROLLBACK.sh --test | --restore"; exit 2 ;;
esac
[[ -f "$target" && ! -L "$target" && ! -L "$base" ]]
node backend/verify.mjs "$base" >/dev/null
node backend/verify.mjs "$target" | grep -Fq 'PASS model-client'
cp -- "$base" "$target"
cmp -s "$base" "$target"
node backend/verify.mjs "$target"
