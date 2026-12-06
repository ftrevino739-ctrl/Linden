#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: build-app.sh <linden-binary> <output-app> [version]" >&2
  exit 2
fi

binary="$1"
app="$2"
version="${3:-0.2.0}"

if [[ ! -f "$binary" ]]; then
  echo "Linden binary not found: $binary" >&2
  exit 1
fi

contents="$app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
install -m 755 "$binary" "$contents/MacOS/linden"
cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Linden</string>
  <key>CFBundleDisplayName</key><string>Linden</string>
  <key>CFBundleIdentifier</key><string>io.linden.browser</string>
  <key>CFBundleExecutable</key><string>linden</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
</dict>
</plist>
PLIST

if command -v plutil >/dev/null 2>&1; then
  plutil -lint "$contents/Info.plist"
fi

echo "Created $app"
