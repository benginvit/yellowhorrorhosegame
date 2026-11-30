#!/usr/bin/env bash
# Verifies nginx cache headers against a running site.
#
#   scripts/check-cache-headers.sh <base-url> [sound-path]
#
# Checks: "/" and an SPA route have "Cache-Control: no-cache"; the hashed JS
# bundle referenced by index.html has "immutable"; an unhashed sound file has
# no "immutable". Exits 1 on any failure.
set -euo pipefail

BASE="${1:?usage: $0 <base-url> [sound-path]}"
BASE="${BASE%/}"
SOUND="${2:-}"
FAIL=0

hdr() { curl -fsSI "$1" | tr -d '\r' | grep -i '^cache-control:' || true; }
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; FAIL=1; }

for path in / /some/spa/route; do
  if hdr "$BASE$path" | grep -qi 'no-cache'; then ok "$path no-cache"; else bad "$path missing no-cache"; fi
done

JS=$(curl -fsS "$BASE/" | grep -oE '/assets/[^"]+\.js' | head -1 || true)
if [ -z "$JS" ]; then
  bad "no /assets/*.js reference found in index.html"
elif hdr "$BASE$JS" | grep -qi 'immutable'; then ok "$JS immutable"; else bad "$JS missing immutable"; fi

if [ -n "$SOUND" ]; then
  if hdr "$BASE$SOUND" | grep -qi 'immutable'; then bad "$SOUND must not be immutable"; else ok "$SOUND not immutable"; fi
fi
exit $FAIL
