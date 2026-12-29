#!/usr/bin/env bash
set -euo pipefail

dist="${1:-dist}"
if [[ ! -d "$dist" ]]; then
  echo "Package output directory not found: $dist" >&2
  exit 2
fi

deb="$(find "$dist" -maxdepth 1 -type f -name 'linden_*_amd64.deb' -print -quit)"
rpm_file="$(find "$dist" -maxdepth 1 -type f -name 'linden-*.rpm' -print -quit)"
archive="$(find "$dist" -maxdepth 1 -type f -name 'linden-*-linux-x86_64.tar.gz' -print -quit)"
for artifact in "$deb" "$rpm_file" "$archive"; do
  if [[ -z "$artifact" || ! -f "$artifact" ]]; then
    echo "Missing expected Linux package artifact: $artifact" >&2
    exit 1
  fi
done

# Validate package metadata and installed payload paths without installing system-wide.
deb_control="$(dpkg-deb -f "$deb" Package Version Architecture)"
grep -Fxq 'Package: linden' <<<"$deb_control"
grep -Fxq 'Architecture: amd64' <<<"$deb_control"
deb_contents="$(dpkg-deb --contents "$deb")"
grep -Fq './usr/bin/linden' <<<"$deb_contents"
grep -Fq './usr/bin/linden-search' <<<"$deb_contents"
grep -Fq './usr/share/applications/linden.desktop' <<<"$deb_contents"
grep -Fq './usr/share/icons/hicolor/scalable/apps/linden.svg' <<<"$deb_contents"
grep -Fq './usr/lib/linden/gecko/linden' <<<"$deb_contents"

work="$(mktemp -d)"
search_pid=""
cleanup() {
  if [[ -n "$search_pid" ]]; then kill "$search_pid" 2>/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
deb_root="$work/deb-root"
mkdir -p "$deb_root"
dpkg-deb -x "$deb" "$deb_root"
deb_desktop="$deb_root/usr/share/applications/linden.desktop"
grep -Fq 'MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;' "$deb_desktop"
if grep -Fq './usr/lib/linden/gecko/linden' <<<"$deb_contents"; then
  echo "Bundled Gecko runtime is present in the DEB."
fi

rpm_metadata="$(rpm -qp --qf '%{NAME} %{VERSION} %{ARCH}' "$rpm_file")"
expected_version="$(dpkg-deb -f "$deb" Version)"
[[ "$rpm_metadata" == "linden $expected_version x86_64" ]] || {
  echo "Unexpected RPM metadata: $rpm_metadata" >&2
  exit 1
}
rpm_contents="$(rpm -qlp "$rpm_file")"
grep -Fxq '/usr/bin/linden' <<<"$rpm_contents"
grep -Fxq '/usr/bin/linden-search' <<<"$rpm_contents"
grep -Fxq '/usr/share/applications/linden.desktop' <<<"$rpm_contents"
grep -Fxq '/usr/share/icons/hicolor/scalable/apps/linden.svg' <<<"$rpm_contents"
grep -Fxq '/usr/lib/linden/gecko/linden' <<<"$rpm_contents"
if grep -Fxq '/usr/lib/linden/gecko/linden' <<<"$rpm_contents"; then
  echo "Bundled Gecko runtime is present in the RPM."
fi

# Verify the portable bundle and exercise install, launch and uninstall using
# an isolated HOME with spaces. No system paths or the real user profile change.
bundle="$work/extracted"
mkdir -p "$bundle"
tar -xzf "$archive" -C "$bundle"
portable="$bundle/linden-linux-x64"
for required in linden linden-search linden.desktop linden.svg install.sh uninstall.sh; do
  [[ -f "$portable/$required" ]] || {
    echo "Portable bundle is missing $required" >&2
    exit 1
  }
done
[[ -x "$portable/linden" && -x "$portable/linden-search" && -x "$portable/install.sh" && -x "$portable/uninstall.sh" ]]
[[ -x "$portable/gecko/linden" ]] || {
  echo "Portable Linden package does not include its Gecko runtime" >&2
  exit 1
}

# Run the actual packaged Gecko before replacing it with the launcher-test stub.
# The second launch renders Linden Pages search results in the packaged Gecko;
# default-engine selection is covered by the Gecko preference regression tests.
gecko_profile="$work/gecko-headless-profile"
gecko_screenshot="$work/gecko-headless.png"
mkdir -p "$gecko_profile"
timeout 90s "$portable/gecko/linden" --headless --no-remote --profile "$gecko_profile" --screenshot "$gecko_screenshot" "https://ftrevino739-ctrl.github.io/Linden/web-demo/"
[[ -s "$gecko_screenshot" && "$(stat -c%s "$gecko_screenshot")" -gt 1024 ]] || {
  echo "Bundled Linden Gecko did not render Linden Pages in headless mode." >&2
  exit 1
}
search_profile="$work/gecko-search-profile"
search_screenshot="$work/gecko-search.png"
mkdir -p "$search_profile"
timeout 90s "$portable/gecko/linden" --headless --no-remote --profile "$search_profile" --screenshot "$search_screenshot" "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q=linden%20browser%20integration%20smoke"
[[ -s "$search_screenshot" && "$(stat -c%s "$search_screenshot")" -gt 1024 ]] || {
  echo "Bundled Linden Gecko did not render the Linden search-results page." >&2
  exit 1
}

home="$work/home with spaces"
mkdir -p "$home"
export HOME="$home"
export XDG_DATA_HOME="$home/.local/share"
cat > "$portable/gecko/linden" <<'FAKE'
#!/usr/bin/env sh
printf '%s\n' "$@" > "$LINDEN_TEST_ARG_LOG"
FAKE
chmod +x "$portable/gecko/linden"
unset LINDEN_FIREFOX_BIN LINDEN_GECKO_BIN LINDEN_GECKO_DIR
export LINDEN_TEST_ARG_LOG="$work/gecko-args.log"

HOME="$home" "$portable/install.sh"
installed="$home/.local/bin/linden"
desktop_file="$home/.local/share/applications/linden.desktop"
[[ -x "$installed" && -x "$home/.local/bin/linden-search" && -f "$desktop_file" && -f "$home/.local/share/icons/hicolor/scalable/apps/linden.svg" ]]
grep -Fq "Exec=\"$installed\" %u" "$desktop_file"
grep -Fq 'MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;' "$desktop_file"

export LINDEN_SEARCH_PORT=18787
runtime_path="$("$installed" --print-gecko)"
[[ "$runtime_path" == "$HOME/.local/share/linden/gecko/linden" ]] || {
  echo "Linden did not resolve the bundled Gecko executable: $runtime_path" >&2
  exit 1
}
"$installed" --open https://example.org/package-smoke-test
for attempt in $(seq 1 50); do
  if curl -fsS "http://127.0.0.1:$LINDEN_SEARCH_PORT/health" | grep -Fq '"name":"Linden Search Gateway"'; then
    break
  fi
  sleep 0.1
done
search_pid="$(pgrep -n -x linden-search || true)"
curl -fsS "http://127.0.0.1:$LINDEN_SEARCH_PORT/health" | grep -Fq '"runtime":"rust"'
unset LINDEN_SEARCH_PORT
if [[ -n "$search_pid" ]]; then kill "$search_pid" || true; search_pid=""; fi
# Gecko starts asynchronously; wait for the fake runtime to receive the request.
for attempt in $(seq 1 50); do
  [[ -f "$LINDEN_TEST_ARG_LOG" ]] && break
  sleep 0.1
done
[[ -f "$LINDEN_TEST_ARG_LOG" ]] || {
  echo "Gecko launch did not reach the test runtime" >&2
  exit 1
}
grep -Fxq -- '-profile' "$LINDEN_TEST_ARG_LOG"
grep -Fxq -- 'https://example.org/package-smoke-test' "$LINDEN_TEST_ARG_LOG"
profile="$XDG_DATA_HOME/linden/GeckoProfile"
[[ -f "$profile/user.js" && -f "$profile/chrome/userChrome.css" ]]

HOME="$home" "$portable/uninstall.sh"
[[ ! -e "$installed" && ! -e "$home/.local/bin/linden-search" && ! -e "$desktop_file" ]]
# Uninstall removes only the launcher integration, never browsing profile data.
[[ -f "$profile/user.js" && -f "$profile/chrome/userChrome.css" ]]

echo "Linux package smoke tests passed: DEB, RPM, portable install/launch/uninstall."
