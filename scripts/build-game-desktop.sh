#!/bin/sh
# Builds native macOS desktop shells (WKWebView) for weblood games into dist/desktop/.
#   CubeRush.app        -> examples/game-cube-rush/index.html
#   PSXNightHaunt.app   -> examples/psx-night-haunt/index.html (the PSX Night Haunt game, same as the Bevy twin)
set -e
cd "$(dirname "$0")/.."
build_app() {
  NAME="$1"; BID="$2"; SRC="$3"
  APP="dist/desktop/$NAME.app"
  mkdir -p "$APP/Contents/MacOS"
  cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>$NAME</string>
<key>CFBundleIdentifier</key><string>$BID</string>
<key>CFBundleExecutable</key><string>$NAME</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
  swiftc -O -framework Cocoa -framework WebKit "$SRC" -o "$APP/Contents/MacOS/$NAME"
  echo "built $APP"
}
build_app CubeRush        dev.weblood.cuberush  desktop/cube-rush/main.swift
build_app PSXNightHaunt   dev.weblood.psxnight  desktop/psx-night-haunt/main.swift
