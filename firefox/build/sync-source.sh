#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
lock_file="$script_directory/source-lock.json"
source_directory="${1:-${HOME}/mozilla-source/firefox}"

if [[ ! -f "$lock_file" ]]; then
  printf 'Firefox source lock not found: %s\n' "$lock_file" >&2
  exit 2
fi
command -v git >/dev/null 2>&1 || {
  printf 'Git is required to synchronize the pinned Firefox source.\n' >&2
  exit 2
}
command -v python3 >/dev/null 2>&1 || {
  printf 'Python 3 is required to read the Firefox source lock.\n' >&2
  exit 2
}

lock_value() {
  python3 - "$lock_file" "$1" <<'PY'
import json
import sys

with open(sys.argv[1], encoding="utf-8") as source_lock:
    lock = json.load(source_lock)
value = lock.get(sys.argv[2])
if not isinstance(value, str) or not value:
    raise SystemExit(f"Invalid or missing source-lock field: {sys.argv[2]}")
print(value)
PY
}

repository="${LINDEN_FIREFOX_REPOSITORY:-$(lock_value repository)}"
revision="${LINDEN_FIREFOX_REVISION:-$(lock_value revision)}"
expected_version="${LINDEN_FIREFOX_VERSION:-$(lock_value version)}"

if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  printf 'Firefox revision must be a full 40-character Git commit SHA: %s\n' "$revision" >&2
  exit 2
fi

if [[ -e "$source_directory" && ! -d "$source_directory" ]]; then
  printf 'Firefox source path is not a directory: %s\n' "$source_directory" >&2
  exit 2
fi

mkdir -p "$source_directory"
if [[ ! -d "$source_directory/.git" ]]; then
  if [[ -n "$(find "$source_directory" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    printf 'Refusing to initialize a non-empty, non-Git source directory: %s\n' "$source_directory" >&2
    exit 2
  fi
  git -C "$source_directory" init
fi

# Never discard tracked local edits. Generated Linden branding is untracked
# and is intentionally preserved when this script is run a second time.
if ! git -C "$source_directory" diff --quiet || ! git -C "$source_directory" diff --cached --quiet; then
  printf 'Firefox source contains tracked local changes. Commit or back them up before syncing the pinned revision.\n' >&2
  exit 2
fi

remote_name=""
while IFS= read -r candidate; do
  [[ -n "$candidate" ]] || continue
  candidate_url="$(git -C "$source_directory" remote get-url "$candidate")"
  if [[ "$candidate_url" == "$repository" ]]; then
    remote_name="$candidate"
    break
  fi
done < <(git -C "$source_directory" remote)

if [[ -z "$remote_name" ]]; then
  remote_name="linden-upstream"
  suffix=1
  while git -C "$source_directory" remote get-url "$remote_name" >/dev/null 2>&1; do
    remote_name="linden-upstream-$suffix"
    suffix=$((suffix + 1))
  done
  git -C "$source_directory" remote add "$remote_name" "$repository"
fi

current_revision="$(git -C "$source_directory" rev-parse HEAD 2>/dev/null || true)"
if [[ "$current_revision" != "$revision" ]]; then
  printf 'Fetching pinned Firefox %s (%s)\n' "$expected_version" "$revision"
  git -C "$source_directory" fetch --no-tags --depth=1 "$remote_name" "$revision"
  git -C "$source_directory" checkout --detach --force FETCH_HEAD
fi

actual_revision="$(git -C "$source_directory" rev-parse HEAD)"
actual_version="$(tr -d '\r\n' < "$source_directory/browser/config/version.txt")"
if [[ "$actual_revision" != "$revision" ]]; then
  printf 'Firefox checkout mismatch: expected %s, got %s\n' "$revision" "$actual_revision" >&2
  exit 1
fi
if [[ "$actual_version" != "$expected_version" ]]; then
  printf 'Firefox version mismatch: expected %s, got %s\n' "$expected_version" "$actual_version" >&2
  exit 1
fi
if [[ ! -f "$source_directory/mach" ]]; then
  printf 'Pinned source does not contain the Firefox mach entry point.\n' >&2
  exit 1
fi

printf 'Pinned Mozilla Firefox source ready.\n'
printf '  Version: %s\n' "$actual_version"
printf '  Revision: %s\n' "$actual_revision"
printf '  Source: %s\n' "$source_directory"
