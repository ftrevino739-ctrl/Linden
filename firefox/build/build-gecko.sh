#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repository_root="$(cd -- "$script_directory/../.." && pwd)"
source_directory="${HOME}/mozilla-source/firefox"
prepare_only=0
package_build=0

usage() {
  cat <<'USAGE'
Usage: build-gecko.sh [--prepare-only] [--package] [Firefox source directory]

  --prepare-only  Pin source, generate Linden branding, and install mozconfig.
  --package       Build, stage a Mozilla-signed Linden Start XPI, and run mach package.
                  Requires LINDEN_SIGNED_XPI to point to the signed .xpi.
USAGE
}

for argument in "$@"; do
  case "$argument" in
    --prepare-only) prepare_only=1 ;;
    --package) package_build=1 ;;
    --help|-h) usage; exit 0 ;;
    -*)
      printf 'Unknown option: %s\n' "$argument" >&2
      usage
      exit 2
      ;;
    *)
      source_directory="$argument"
      ;;
  esac
done

bash "$script_directory/prepare-source.sh" "$source_directory"
if (( prepare_only == 1 )); then
  printf 'Preparation complete. No Firefox build was started.\n'
  exit 0
fi

if [[ ! -x "$source_directory/mach" ]]; then
  printf 'Firefox mach entry point is missing or not executable in %s\n' "$source_directory" >&2
  exit 2
fi

# Firefox Artifact Mode needs the Git remote and exact changeset to walk
# back from a shallow Git clone to the matching Taskcluster-built revision.
source_git_repository="$(git -C "$source_directory" remote get-url origin)"
source_git_changeset="$(git -C "$source_directory" rev-parse HEAD)"
if [[ -z "$source_git_repository" || -z "$source_git_changeset" ]]; then
  printf 'Could not resolve the pinned Mozilla Git remote and changeset.\n' >&2
  exit 2
fi
export MOZ_SOURCE_GIT_REPO="$source_git_repository"
export MOZ_SOURCE_GIT_CHANGESET="$source_git_changeset"
printf 'Artifact source: %s @ %s\n' "$MOZ_SOURCE_GIT_REPO" "$MOZ_SOURCE_GIT_CHANGESET"

(
  cd "$source_directory"
  ./mach build
)

object_directory="$source_directory/obj-linden"
application_directory="$object_directory/dist/bin"
if [[ ! -f "$application_directory/application.ini" ]]; then
  printf 'Firefox build did not create %s/application.ini\n' "$application_directory" >&2
  printf 'Inspect the mach build output and the configured MOZ_OBJDIR.\n' >&2
  exit 1
fi

if (( package_build == 1 )); then
  if [[ -n "${LINDEN_SIGNED_XPI:-}" ]]; then
    case "$LINDEN_SIGNED_XPI" in
      *.xpi) ;;
      *)
        printf 'LINDEN_SIGNED_XPI must point to a .xpi file.\n' >&2
        exit 2
        ;;
    esac
    bash "$script_directory/stage-distribution.sh" "$application_directory" "$LINDEN_SIGNED_XPI"
  else
    printf 'No signed Linden Start XPI supplied; new tabs still open Linden Pages through autoconfig.\n'
    bash "$script_directory/stage-distribution.sh" "$application_directory"
  fi
  (
    cd "$source_directory"
    ./mach package
  )
  printf 'Packaged Linden Gecko output is under %s/dist\n' "$object_directory"
else
  printf 'Linden Gecko build completed. Run it from the source tree with:\n'
  printf '  cd "%s" && ./mach run\n' "$source_directory"
  printf 'To create a release package, obtain a Mozilla-signed XPI and rerun with --package.\n'
fi
