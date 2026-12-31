#!/bin/sh
# Builds the macOS native host: the SAME Blood kernel as a staticlib + the ObjC
# Metal host. Run: ./scripts/build-native.sh && native/build/weblood_native
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/blood:$PATH"
mkdir -p native/build
blood build wl.root.root --emit staticlib --release --opt 2 -o native/build/libweblood.a --emit-header native/build/weblood.h
clang -fobjc-arc -O2 -framework Cocoa -framework Metal -framework QuartzCore \
  native/main.m native/build/libweblood.a -o native/build/weblood_native
echo "built native/build/weblood_native ($(wc -c < native/build/weblood_native | tr -d ' ') bytes + $(wc -c < native/build/libweblood.a | tr -d ' ') B kernel)"
