#!/bin/sh
# Builds CubeRush.app (native macOS WKWebView shell for examples/game-cube-rush) into dist/desktop/.
set -e
cd "$(dirname "$0")/.."
mkdir -p dist/desktop/CubeRush.app/Contents/MacOS
cat > dist/desktop/CubeRush.app/Contents/Info.plist <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>CubeRush</string>
<key>CFBundleIdentifier</key><string>dev.weblood.cuberush</string>
<key>CFBundleExecutable</key><string>CubeRush</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
swiftc -O -framework Cocoa -framework WebKit desktop/cube-rush/main.swift -o dist/desktop/CubeRush.app/Contents/MacOS/CubeRush
echo "built dist/desktop/CubeRush.app  (double-click or: open dist/desktop/CubeRush.app)"
