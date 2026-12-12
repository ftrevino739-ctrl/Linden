#!/usr/bin/env sh
# Runtime copied here is the source-built Linden Gecko product, never system Firefox.
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
bin_dir="${HOME}/.local/bin"
app_dir="${HOME}/.local/share/applications"
icon_dir="${HOME}/.local/share/icons/hicolor/scalable/apps"
install -d "$bin_dir" "$app_dir" "$icon_dir"
install -m 0755 "$source_dir/linden" "$bin_dir/linden"
install -m 0755 "$source_dir/linden-search" "$bin_dir/linden-search"
# Desktop Entry Exec values must quote executable paths containing spaces.
escaped_bin_dir=$(printf '%s' "$bin_dir" | sed 's/[\\&|]/\\&/g')
sed "s|^Exec=.*|Exec=\"$escaped_bin_dir/linden\" %u|" "$source_dir/linden.desktop" > "$app_dir/linden.desktop"
install -m 0644 "$source_dir/linden.svg" "$icon_dir/linden.svg"
if [ -d "$source_dir/gecko" ]; then
  install -d "$HOME/.local/share/linden/gecko"
  cp -R "$source_dir/gecko/." "$HOME/.local/share/linden/gecko/"
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$app_dir" >/dev/null 2>&1 || true
fi
printf '%s\n' 'Linden and its local Rust search service are installed in ~/.local. The bundled Gecko runtime is installed in ~/.local/share/linden/gecko; no system Firefox installation is used.'
