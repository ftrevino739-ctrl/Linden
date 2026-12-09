#!/usr/bin/env python3
"""Extract a source-built Linden Gecko runtime for native OS packaging."""

from __future__ import annotations

import argparse
from pathlib import Path
import shutil


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path, help="Pinned Mozilla source checkout.")
    parser.add_argument("--platform", required=True, choices=("windows", "linux", "macos"))
    parser.add_argument("--output", required=True, type=Path, help="Destination directory for the Gecko runtime.")
    return parser.parse_args()


def copy_tree(source: Path, output: Path) -> None:
    if output.exists():
        shutil.rmtree(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source, output, symlinks=True)


def main() -> int:
    args = parse_args()
    source = args.source.resolve()
    dist = source / "obj-linden" / "dist"
    staged = dist / "bin"
    if not (staged / "application.ini").is_file():
        raise SystemExit(f"Expected a built Linden browser at {staged}; run mach build first.")

    output = args.output.resolve()
    if args.platform == "macos":
        apps = sorted(
            (path for path in dist.rglob("Linden.app") if (path / "Contents" / "MacOS" / "linden").is_file()),
            key=lambda path: (len(path.parts), str(path)),
        )
        if apps:
            copy_tree(apps[0] / "Contents", output)
            executable = output / "MacOS" / "linden"
        else:
            if not (staged / "linden").is_file():
                raise SystemExit(
                    "The macOS source build did not produce Linden.app/Contents/MacOS/linden "
                    "or obj-linden/dist/bin/linden."
                )
            copy_tree(staged, output)
            executable = output / "linden"
    else:
        name = "linden.exe" if args.platform == "windows" else "linden"
        candidate = staged / name
        if not candidate.is_file():
            raise SystemExit(
                f"The {args.platform} source build did not produce {candidate}; "
                "a Firefox-named executable is not an accepted substitute."
            )
        copy_tree(staged, output)
        executable = output / name

    if not executable.is_file():
        raise SystemExit(f"Extracted Linden Gecko executable is missing: {executable}")
    if args.platform != "windows":
        executable.chmod(executable.stat().st_mode | 0o111)

    print(f"Linden Gecko runtime: {executable}")
    print(f"Runtime directory: {output}")
    print(f"Files: {sum(1 for path in output.rglob('*') if path.is_file())}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
