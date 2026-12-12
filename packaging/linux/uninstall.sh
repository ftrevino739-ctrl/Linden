#!/usr/bin/env sh
set -eu
rm -f "${HOME}/.local/bin/linden"
rm -f "${HOME}/.local/bin/linden-search"
rm -f "${HOME}/.local/share/applications/linden.desktop"
rm -f "${HOME}/.local/share/icons/hicolor/scalable/apps/linden.svg"
rm -rf "${HOME}/.local/share/linden/gecko"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${HOME}/.local/share/applications" >/dev/null 2>&1 || true
fi
printf '%s\n' 'Removed Linden launcher files. User profile and browsing data were kept.'
