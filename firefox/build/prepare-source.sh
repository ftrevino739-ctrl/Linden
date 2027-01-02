#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repository_root="$(cd -- "${script_directory}/../.." && pwd)"
source_directory="${1:-${HOME}/mozilla-source/firefox}"

bash "${script_directory}/sync-source.sh" "${source_directory}"

if [[ ! -f "${source_directory}/mach" ]]; then
  printf 'Firefox source was not found at %s\n' "${source_directory}" >&2
  printf 'Run Mozilla bootstrap.py first, then pass the resulting firefox source directory to this script.\n' >&2
  exit 2
fi

case "$(uname -s)" in
  Linux) platform="linux" ;;
  Darwin) platform="macos" ;;
  *)
    printf 'Unsupported build host: %s\n' "$(uname -s)" >&2
    exit 2
    ;;
esac

python3 "${repository_root}/firefox/build/prepare-branding.py" --source "${source_directory}"

config_source="${repository_root}/firefox/build/mozconfig.${platform}"
cp -- "${config_source}" "${source_directory}/mozconfig"

printf 'Firefox source: %s\n' "${source_directory}"
printf 'Linden mozconfig: %s\n' "${source_directory}/mozconfig"
printf 'Next steps:\n'
printf '  cd "%s"\n' "${source_directory}"
printf '  ./mach build\n'
printf '  ./mach run\n'
