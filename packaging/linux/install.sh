#!/usr/bin/env sh
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
bin_dir="${HOME}/.local/bin"
app_dir="${HOME}/.local/share/applications"
icon_dir="${HOME}/.local/share/icons/hicolor/scalable/apps"
install -d "$bin_dir" "$app_dir" "$icon_dir"
install -m 0755 "$source_dir/linden" "$bin_dir/linden"
# Desktop Entry Exec values must quote executable paths containing spaces.
escaped_bin_dir=$(printf '%s' "$bin_dir" | sed 's/[\\&|]/\\&/g')
sed "s|^Exec=.*|Exec=\"$escaped_bin_dir/linden\" %U|" "$source_dir/linden.desktop" > "$app_dir/linden.desktop"
install -m 0644 "$source_dir/linden.svg" "$icon_dir/linden.svg"
printf '%s\\n' 'Linden launcher installed in ~/.local. Mozilla Firefox must be installed separately until Linden ships its own Gecko build.'
