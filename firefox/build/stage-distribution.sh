#!/usr/bin/env bash
set -euo pipefail

addon_id="linden-start@linden.browser"
script_directory="$(cd -- "$(dirname -- "$0")" && pwd)"
repository_root="$(cd -- "$script_directory/../.." && pwd)"

usage() {
  printf 'Usage: bash stage-distribution.sh <Firefox install root or .app> <Mozilla-signed Linden Start XPI>\n' >&2
}

if [[ $# -ne 2 ]]; then
  usage
  exit 2
fi

application_path="$(cd -- "$1" && pwd)"
signed_xpi="$(cd -- "$(dirname -- "$2")" && pwd)/$(basename -- "$2")"

if [[ "$application_path" == *.app ]]; then
  resource_directory="$application_path/Contents/Resources"
else
  resource_directory="$application_path"
fi

if [[ ! -f "$resource_directory/application.ini" ]]; then
  printf 'Firefox application.ini was not found in %s\n' "$resource_directory" >&2
  printf 'Pass an unpacked Firefox install directory or the macOS .app bundle.\n' >&2
  exit 2
fi

if [[ ! -f "$signed_xpi" || "$signed_xpi" != *.xpi ]]; then
  printf 'A signed .xpi file is required.\n' >&2
  exit 2
fi

python3 - "$signed_xpi" "$addon_id" <<'PY'
import json
import sys
import zipfile

xpi_path, expected_id = sys.argv[1:3]
required = {
    "manifest.json",
    "META-INF/manifest.mf",
    "META-INF/mozilla.sf",
    "META-INF/mozilla.rsa",
}

try:
    with zipfile.ZipFile(xpi_path) as archive:
        missing = sorted(required - set(archive.namelist()))
        if missing:
            raise SystemExit(
                "XPI lacks Mozilla signature metadata or is incomplete: " + ", ".join(missing)
            )
        manifest = json.loads(archive.read("manifest.json"))
except (OSError, zipfile.BadZipFile, json.JSONDecodeError) as error:
    raise SystemExit("Could not read the signed XPI: " + str(error))

addon_id = manifest.get("browser_specific_settings", {}).get("gecko", {}).get("id")
if addon_id != expected_id:
    raise SystemExit("XPI add-on ID does not match Linden Start: " + repr(addon_id))
PY

distribution_directory="$resource_directory/distribution"
extension_directory="$distribution_directory/extensions"
profile_chrome_directory="$resource_directory/browser/defaults/profile/chrome"

mkdir -p "$extension_directory" "$profile_chrome_directory"
install -m 0644 "$repository_root/firefox/distribution/distribution.ini" \
  "$distribution_directory/distribution.ini"
install -m 0644 "$repository_root/firefox/distribution/policies.json" \
  "$distribution_directory/policies.json"
install -m 0644 "$signed_xpi" "$extension_directory/$addon_id.xpi"
install -m 0644 "$repository_root/firefox/theme/userChrome.css" \
  "$profile_chrome_directory/userChrome.css"

printf 'Staged Linden defaults in %s\n' "$resource_directory"
printf 'Firefox installs the signed extension on first profile startup.\n'
printf 'Staging writes only to the application directory. Use a dedicated Linden profile for first startup.\n'
