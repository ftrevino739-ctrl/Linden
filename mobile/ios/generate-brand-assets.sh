#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_dir/../.." && pwd)"
logo="$repo_root/firefox/branding/linden-drop.svg"
mark_dir="$script_dir/Linden/Assets.xcassets/LindenMark.imageset"
icon_dir="$script_dir/Linden/Assets.xcassets/AppIcon.appiconset"

if ! command -v magick >/dev/null 2>&1; then
  echo "ImageMagick 7 (magick) is required to generate Linden iOS icon assets." >&2
  exit 1
fi
if [[ ! -s "$logo" ]]; then
  echo "Linden source SVG logo is missing: $logo" >&2
  exit 1
fi

mkdir -p "$mark_dir" "$icon_dir"
magick -background none -density 600 "$logo" -resize 70%x80% "$mark_dir/LindenMark.png"
magick -background '#101113' -density 600 "$logo" -resize 70%x80% -gravity center -extent 1024x1024 "$icon_dir/AppIcon.png"

identify "$mark_dir/LindenMark.png" "$icon_dir/AppIcon.png"
test -s "$mark_dir/LindenMark.png"
test -s "$icon_dir/AppIcon.png"
