#!/bin/sh
# One-command pin gate: blood test + kernel checksum + native Metal golden.
# (WebGPU golden is checked in-browser: wl_wgpu golden() must equal the
#  goldens.tsv webgpu pin; see docs/M12-PARITY.md.)
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/blood:$PATH"
echo "== blood test"
blood test 2>&1 | tail -1
echo "== checksum"
node bench/check-sums.mjs 2>&1 | tail -1
echo "== native golden (rebuild kernel + ObjC host)"
bash scripts/build-native.sh 2>&1 | tail -1
./native/build/weblood_native --golden-only 2>&1 | grep GOLDEN
echo "== goldens.tsv"
cat bench/goldens.tsv
