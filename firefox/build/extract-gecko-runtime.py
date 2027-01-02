#!/usr/bin/env python3
"""Extract and normalize the pinned Mozilla Gecko runtime for Linden packaging.

Artifact Mode supplies Mozilla's prebuilt native browser executable. The local
source build compiles Linden's browser chrome and branding, while this staging
step renames the bundled platform launcher so Linden never resolves a system
Firefox installation or launches an external browser.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import plistlib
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


def rename_artifact_executable(directory: Path, platform: str) -> Path:
    """Normalize the launcher name inside the copied, bundled Gecko runtime."""
    if platform == "windows":
        target = directory / "linden.exe"
        source = target if target.is_file() else directory / "firefox.exe"
        if not source.is_file():
            raise SystemExit(
                f"Windows Gecko runtime did not contain firefox.exe or linden.exe in {directory}."
            )
        if source != target:
            source.replace(target)
        return target

    if platform == "linux":
        target = directory / "linden"
        source = target if (target.exists() or target.is_symlink()) else directory / "firefox"
        if not (source.exists() or source.is_symlink()):
            raise SystemExit(
                f"Linux Gecko runtime did not contain firefox or linden in {directory}."
            )

        target_binary = directory / "linden-bin"
        source_binary = target_binary if target_binary.exists() else directory / "firefox-bin"
        if source_binary.exists() and source_binary != target_binary:
            source_binary.replace(target_binary)

        launcher_is_symlink = source.is_symlink()
        launcher_link = os.readlink(source) if launcher_is_symlink else None
        if source != target:
            source.replace(target)

        if launcher_is_symlink:
            target.unlink()
            target.symlink_to(launcher_link.replace("firefox-bin", "linden-bin"))
        else:
            # The upstream Linux launcher is a text wrapper around firefox-bin.
            # Update only that wrapper; never rewrite binary payloads.
            try:
                launcher_text = target.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                launcher_text = ""
            if launcher_text and "firefox-bin" in launcher_text and target_binary.exists():
                target.write_text(launcher_text.replace("firefox-bin", "linden-bin"), encoding="utf-8")
                target.chmod(target.stat().st_mode | 0o111)
        return target

    raise ValueError(f"Unsupported launcher normalization platform: {platform}")


def set_application_metadata(directory: Path) -> None:
    for path in directory.rglob("application.ini"):
        text = path.read_text(encoding="utf-8", errors="replace")
        lines = text.splitlines()
        in_app = False
        updated = []
        for line in lines:
            if line.strip().startswith("["):
                in_app = line.strip().lower() == "[app]"
            if in_app and line.startswith("Name="):
                line = "Name=Linden"
            elif in_app and line.startswith("Vendor="):
                line = "Vendor=Linden"
            updated.append(line)
        path.write_text("\n".join(updated) + "\n", encoding="utf-8")


def normalize_macos_bundle(contents: Path) -> Path:
    macos_directory = contents / "MacOS"
    target = macos_directory / "linden"
    source = target if target.is_file() else macos_directory / "firefox"
    if not source.is_file():
        raise SystemExit(
            f"macOS Gecko runtime did not contain MacOS/firefox or MacOS/linden in {contents}."
        )
    if source != target:
        source.replace(target)
    target.chmod(target.stat().st_mode | 0o111)

    resources = contents / "Resources"
    upstream_icon = resources / "firefox.icns"
    linden_icon = resources / "linden.icns"
    if upstream_icon.is_file() and not linden_icon.exists():
        shutil.copy2(upstream_icon, linden_icon)

    info_plist = contents / "Info.plist"
    if info_plist.is_file():
        try:
            with info_plist.open("rb") as handle:
                metadata = plistlib.load(handle)
        except (OSError, plistlib.InvalidFileException) as error:
            raise SystemExit(f"Could not read the Gecko macOS Info.plist: {error}") from error
        metadata["CFBundleExecutable"] = "linden"
        metadata["CFBundleIdentifier"] = "io.linden.browser"
        metadata["CFBundleName"] = "Linden"
        metadata["CFBundleDisplayName"] = "Linden"
        if linden_icon.is_file():
            metadata["CFBundleIconFile"] = "linden"
        with info_plist.open("wb") as handle:
            plistlib.dump(metadata, handle, fmt=plistlib.FMT_BINARY, sort_keys=True)
    return target


NEW_TAB_AUTOCONFIG = """pref("general.config.filename", "linden.cfg");
pref("general.config.obscure_value", 0);
pref("general.config.sandbox_enabled", false);
"""

NEW_TAB_CONFIG = """// Linden defaults. Runs inside the packaged Gecko browser.
pref("browser.newtabpage.enabled", true);
pref("browser.search.defaultenginename", "Linden");
pref("browser.search.order.1", "Linden");
pref("browser.startup.homepage", "https://ftrevino739-ctrl.github.io/Linden/web-demo/");
try {
  const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
  AboutNewTab.newTabURL = "https://ftrevino739-ctrl.github.io/Linden/web-demo/";
} catch (error) {}
"""


def install_new_tab_override(directory: Path, platform: str) -> None:
    """Stage the Linden new-tab override at package-build time, not at runtime."""
    application_directory = directory / "Resources" if platform == "macos" else directory
    preferences_directory = application_directory / "defaults" / "pref"
    preferences_directory.mkdir(parents=True, exist_ok=True)
    (preferences_directory / "autoconfig.js").write_text(NEW_TAB_AUTOCONFIG, encoding="utf-8")
    (application_directory / "linden.cfg").write_text(NEW_TAB_CONFIG, encoding="utf-8")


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
            (
                path for path in dist.rglob("*.app")
                if (path / "Contents" / "Info.plist").is_file()
                and (
                    (path / "Contents" / "MacOS" / "linden").is_file()
                    or (path / "Contents" / "MacOS" / "firefox").is_file()
                )
            ),
            key=lambda path: (len(path.parts), str(path)),
        )
        if not apps:
            raise SystemExit(
                "macOS Gecko build did not produce a Firefox.app or Linden.app bundle "
                "with its Info.plist and browser executable."
            )
        copy_tree(apps[0] / "Contents", output)
        executable = normalize_macos_bundle(output)
    else:
        copy_tree(staged, output)
        executable = rename_artifact_executable(output, args.platform)

    if not executable.is_file():
        raise SystemExit(f"Extracted Linden Gecko executable is missing: {executable}")
    set_application_metadata(output)
    install_new_tab_override(output, args.platform)

    print(f"Linden Gecko runtime: {executable}")
    print(f"Runtime directory: {output}")
    print(f"Files: {sum(1 for path in output.rglob('*') if path.is_file())}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
