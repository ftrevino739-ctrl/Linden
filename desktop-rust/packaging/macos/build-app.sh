#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: build-app.sh <linden-binary> <output-app> [version] [icon.icns] [gecko-dist-bin]" >&2
  exit 2
fi

binary="$1"
app="$2"
version="${3:-0.3.0}"
icon_path="${4:-}"
gecko_directory="${5:-}"
search_binary="${LINDEN_SEARCH_BINARY:-$(dirname "$binary")/linden-search}"
script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ ! -f "$binary" ]]; then
  echo "Linden binary not found: $binary" >&2
  exit 1
fi
if [[ ! -x "$search_binary" ]]; then
  echo "Linden Search companion binary not found or not executable: $search_binary" >&2
  exit 1
fi
if [[ -n "$icon_path" && ! -f "$icon_path" ]]; then
  echo "Linden icon not found: $icon_path" >&2
  exit 1
fi
if [[ -n "$gecko_directory" ]]; then
  if [[ ! -d "$gecko_directory" ]]; then
    echo "Gecko runtime directory not found: $gecko_directory" >&2
    exit 1
  fi
  if [[ ! -x "$gecko_directory/linden" && ! -x "$gecko_directory/firefox" && ! -x "$gecko_directory/MacOS/linden" && ! -x "$gecko_directory/Contents/MacOS/linden" && ! -x "$gecko_directory/Firefox.app/Contents/MacOS/firefox" ]]; then
    echo "Gecko runtime directory has no supported browser executable: $gecko_directory" >&2
    exit 1
  fi
fi

contents="$app/Contents"
resources="$contents/Resources"
mkdir -p "$contents/MacOS" "$resources"
install -m 755 "$binary" "$contents/MacOS/linden-core"
install -m 755 "$search_binary" "$contents/MacOS/linden-search"
command -v swiftc >/dev/null 2>&1 || {
  echo "swiftc is required to build the macOS Launch Services bridge" >&2
  exit 1
}
launcher_arm64="$contents/MacOS/LindenLaunch-arm64"
launcher_x86_64="$contents/MacOS/LindenLaunch-x86_64"
swiftc -target arm64-apple-macosx12.0 -O -framework AppKit -framework Foundation \
  "$script_directory/LindenLaunch.swift" -o "$launcher_arm64"
swiftc -target x86_64-apple-macosx12.0 -O -framework AppKit -framework Foundation \
  "$script_directory/LindenLaunch.swift" -o "$launcher_x86_64"
lipo -create "$launcher_arm64" "$launcher_x86_64" -output "$contents/MacOS/LindenLaunch"
rm "$launcher_arm64" "$launcher_x86_64"

icon_plist=""
if [[ -n "$icon_path" ]]; then
  install -m 644 "$icon_path" "$resources/linden.icns"
  icon_plist='  <key>CFBundleIconFile</key><string>linden</string>'
fi

if [[ -n "$gecko_directory" ]]; then
  mkdir -p "$resources/Gecko"
  cp -a "$gecko_directory/." "$resources/Gecko/"
fi

cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Linden</string>
  <key>CFBundleDisplayName</key><string>Linden</string>
  <key>CFBundleIdentifier</key><string>io.linden.browser</string>
  <key>CFBundleExecutable</key><string>LindenLaunch</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  $icon_plist
  <key>CFBundleURLTypes</key>
  <array>
    <dict>
      <key>CFBundleURLName</key><string>Web URLs</string>
      <key>CFBundleURLSchemes</key>
      <array><string>http</string><string>https</string></array>
    </dict>
  </array>
  <key>CFBundleDocumentTypes</key>
  <array>
    <dict>
      <key>CFBundleTypeName</key><string>HTML document</string>
      <key>CFBundleTypeRole</key><string>Viewer</string>
      <key>LSHandlerRank</key><string>Alternate</string>
      <key>CFBundleTypeExtensions</key>
      <array><string>html</string><string>htm</string><string>xhtml</string></array>
      <key>LSItemContentTypes</key>
      <array><string>public.html</string><string>public.xhtml</string></array>
    </dict>
  </array>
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
