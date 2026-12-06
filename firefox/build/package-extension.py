#!/usr/bin/env python3
"""Create an unsigned Linden Start XPI for Mozilla Add-ons signing."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import tempfile
import zipfile

ADDON_ID = "linden-start@linden.browser"
SOURCE_DIRECTORY = Path(__file__).resolve().parents[1] / "newtab"


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Package Linden Start as an unsigned XPI for Mozilla signing."
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=SOURCE_DIRECTORY,
        help="Firefox WebExtension source directory.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent / "artifacts" / "linden-start-unsigned.xpi",
        help="Path for the unsigned XPI file.",
    )
    return parser.parse_args()


def main() -> int:
    arguments = parse_arguments()
    source_directory = arguments.source.resolve()
    output_path = arguments.output.resolve()
    manifest_path = source_directory / "manifest.json"

    if not manifest_path.is_file():
        raise SystemExit(f"manifest.json not found in {source_directory}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    addon_id = manifest.get("browser_specific_settings", {}).get("gecko", {}).get("id")
    if addon_id != ADDON_ID:
        raise SystemExit(
            f"Unexpected Gecko add-on ID: {addon_id!r}; expected {ADDON_ID!r}"
        )

    files = sorted(
        path for path in source_directory.rglob("*")
        if path.is_file()
        and ".git" not in path.parts
        and "__pycache__" not in path.parts
        and path.name != ".DS_Store"
    )
    if not files:
        raise SystemExit(f"No extension files found in {source_directory}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=output_path.name + ".",
        suffix=".tmp",
        dir=output_path.parent,
    )
    os.close(descriptor)
    temporary_path = Path(temporary_name)

    try:
        with zipfile.ZipFile(
            temporary_path,
            mode="w",
            compression=zipfile.ZIP_DEFLATED,
            compresslevel=9,
        ) as archive:
            for file_path in files:
                archive.write(file_path, file_path.relative_to(source_directory).as_posix())

        with zipfile.ZipFile(temporary_path, mode="r") as archive:
            invalid_entry = archive.testzip()
            if invalid_entry is not None:
                raise SystemExit(f"XPI archive check failed at {invalid_entry}")
            packaged_manifest = json.loads(archive.read("manifest.json"))
            packaged_id = (
                packaged_manifest.get("browser_specific_settings", {})
                .get("gecko", {})
                .get("id")
            )
            if packaged_id != ADDON_ID:
                raise SystemExit("Packaged XPI manifest does not match Linden's add-on ID.")

        os.replace(temporary_path, output_path)
    finally:
        temporary_path.unlink(missing_ok=True)

    print(f"Created unsigned XPI: {output_path}")
    print("Upload this file to addons.mozilla.org for signing before release packaging.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
