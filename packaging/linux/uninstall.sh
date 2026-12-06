#!/usr/bin/env sh
set -eu
rm -f "${HOME}/.local/bin/linden"
rm -f "${HOME}/.local/share/applications/linden.desktop"
rm -f "${HOME}/.local/share/icons/hicolor/scalable/apps/linden.svg"
printf '%s\n' 'Removed Linden launcher files. User profile and browsing data were kept.'
