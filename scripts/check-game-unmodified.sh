#!/bin/sh
# Verifies the vendored three.js game files are byte-identical to upstream.
set -e
cd "$(dirname "$0")/.."
EXPECTED="$(grep -oE '^[0-9a-f]{64}  index\.html$' games/sunny-meadow/UPSTREAM.md | cut -d' ' -f1)"
ACTUAL="$(shasum -a 256 games/sunny-meadow/index.html | cut -d' ' -f1)"
if [ "$EXPECTED" != "$ACTUAL" ]; then echo "FAIL sunny-meadow index.html modified $(echo $ACTUAL) != $(echo $EXPECTED)"; exit 1; fi
echo "ok sunny-meadow index.html unmodified ($ACTUAL)"
(cd games/catapult-blade && shasum -a 256 -q -c UNMODIFIED.sha256 >/dev/null && echo "ok catapult-blade unmodified (18 files)") || { echo FAIL catapult-blade modified; exit 1; }
(cd games/turbo-tour && shasum -a 256 -q -c UNMODIFIED.sha256 >/dev/null && echo "ok turbo-tour unmodified ($(wc -l < UNMODIFIED.sha256 | tr -d ' ') files)") || { echo "FAIL turbo-tour modified"; exit 1; }
(cd games/games-fps && shasum -a 256 -q -c UNMODIFIED.sha256 >/dev/null && echo "ok games-fps unmodified ($(wc -l < UNMODIFIED.sha256 | tr -d ' ') files)") || { echo "FAIL games-fps modified"; exit 1; }
(cd games/cannon-fps && shasum -a 256 -q -c UNMODIFIED.sha256 >/dev/null && echo "ok cannon-fps unmodified ($(wc -l < UNMODIFIED.sha256 | tr -d ' ') files)") || { echo "FAIL cannon-fps modified"; exit 1; }
shasum -a 256 -q -c games/dist/UNMODIFIED-cannon-es.sha256 >/dev/null && echo "ok games/dist/cannon-es.js unmodified" || { echo "FAIL games/dist/cannon-es.js modified"; exit 1; }
shasum -a 256 -q -c games/UNMODIFIED-three-build.sha256 >/dev/null && echo "ok games/build/three.module.js unmodified (r160 build)" || { echo "FAIL games/build/three.module.js modified"; exit 1; }
