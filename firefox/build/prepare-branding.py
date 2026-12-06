#!/usr/bin/env python3
"""Stage Linden's name and drop artwork into a Mozilla Firefox source checkout."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile


REPOSITORY_BRANDING = Path(__file__).resolve().parents[1] / "branding"
SOURCE_BRANDING = Path("browser/branding/unofficial")
TARGET_BRANDING = Path("browser/branding/linden")
ADDON_NAME = "Linden"


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create the Linden Firefox branding directory from Mozilla's unbranded source assets."
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=Path.home() / "mozilla-source" / "firefox",
        help="Mozilla Firefox source checkout.",
    )
    parser.add_argument(
        "--skip-icon-rendering",
        action="store_true",
        help="Copy and update text/SVG branding without generating PNG, ICO and ICNS assets.",
    )
    return parser.parse_args()


def replace_brand_names(branding_directory: Path) -> None:
    property_pattern = re.compile(
        r"^(brandShorterName|brandShortName|brandFullName)\s*=.*$",
        re.MULTILINE,
    )
    entity_pattern = re.compile(
        r'^(<!ENTITY\s+(?:brandShorterName|brandShortName|brandFullName)\s+")[^"]*(".*>)$',
        re.MULTILINE,
    )

    for properties_file in branding_directory.rglob("brand.properties"):
        original = properties_file.read_text(encoding="utf-8")
        updated = property_pattern.sub(lambda match: match.group(1) + "=" + ADDON_NAME, original)
        properties_file.write_text(updated, encoding="utf-8")

    for entity_file in branding_directory.rglob("*.dtd"):
        original = entity_file.read_text(encoding="utf-8")
        updated = entity_pattern.sub(lambda match: match.group(1) + ADDON_NAME + match.group(2), original)
        entity_file.write_text(updated, encoding="utf-8")


def write_wordmark(destination: Path) -> None:
    wordmark = """<!-- Linden wordmark. The application mark is the companion drop SVG. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 372 99" role="img" aria-label="Linden">
  <text x="0" y="76" fill="context-fill" font-family="Arial, sans-serif"
        font-size="82" font-weight="600" letter-spacing="-3">Linden</text>
</svg>
"""
    destination.write_text(wordmark, encoding="utf-8")


def run_imagemagick(arguments: list[str]) -> None:
    executable = shutil.which("magick")
    if executable is None:
        raise SystemExit(
            "ImageMagick 7 was not found. Install it, make sure 'magick' is on PATH, "
            "then run prepare-branding.py again."
        )
    try:
        subprocess.run([executable, *arguments], check=True)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"ImageMagick failed with exit code {error.returncode}.") from error


def create_icns(output_path: Path, png_directory: Path) -> None:
    icon_chunks = [
        (16, "icp4"),
        (32, "icp5"),
        (64, "icp6"),
        (128, "ic07"),
        (256, "ic08"),
        (512, "ic09"),
        (1024, "ic10"),
    ]
    payload = bytearray()

    for size, chunk_name in icon_chunks:
        image_bytes = (png_directory / f"linden-{size}.png").read_bytes()
        payload.extend(chunk_name.encode("ascii"))
        payload.extend(struct.pack(">I", len(image_bytes) + 8))
        payload.extend(image_bytes)

    output_path.write_bytes(b"icns" + struct.pack(">I", len(payload) + 8) + payload)


def generate_icons(branding_directory: Path, drop_svg: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="linden-branding-") as temporary_directory:
        image_directory = Path(temporary_directory)
        master_image = image_directory / "linden-1024.png"

        run_imagemagick([
            "-background", "none",
            "-density", "600",
            str(drop_svg),
            "-resize", "768x896",
            "-gravity", "center",
            "-extent", "1024x1024",
            str(master_image),
        ])

        sizes = [16, 22, 24, 32, 48, 64, 70, 128, 150, 256, 512, 1024]
        for size in sizes:
            run_imagemagick([
                str(master_image),
                "-resize", f"{size}x{size}",
                str(image_directory / f"linden-{size}.png"),
            ])

        icons_directory = branding_directory
        content_directory = branding_directory / "content"

        for size in [16, 22, 24, 32, 48, 64, 128, 256]:
            shutil.copy2(
                image_directory / f"linden-{size}.png",
                icons_directory / f"default{size}.png",
            )

        for size, name in [
            (70, "PrivateBrowsing_70.png"),
            (150, "PrivateBrowsing_150.png"),
            (70, "VisualElements_70.png"),
            (150, "VisualElements_150.png"),
        ]:
            shutil.copy2(image_directory / f"linden-{size}.png", icons_directory / name)

        for size, name in [
            (512, "about-logo.png"),
            (1024, "about-logo@2x.png"),
            (512, "about-logo-private.png"),
            (1024, "about-logo-private@2x.png"),
        ]:
            shutil.copy2(image_directory / f"linden-{size}.png", content_directory / name)

        run_imagemagick([
            str(master_image),
            "-define", "icon:auto-resize=256,128,64,48,32,24,16",
            "-depth", "8",
            str(icons_directory / "firefox.ico"),
        ])
        shutil.copy2(icons_directory / "firefox.ico", icons_directory / "firefox64.ico")
        create_icns(icons_directory / "firefox.icns", image_directory)


def prepare_branding(source_directory: Path, skip_icon_rendering: bool) -> Path:
    source_directory = source_directory.resolve()
    source_branding = source_directory / SOURCE_BRANDING
    target_branding = source_directory / TARGET_BRANDING
    drop_svg = REPOSITORY_BRANDING / "linden-drop.svg"

    if not (source_directory / "mach").is_file():
        raise SystemExit(f"Firefox source checkout not found at {source_directory}")
    if not (source_branding / "moz.build").is_file():
        raise SystemExit(f"Mozilla unbranded assets not found at {source_branding}")
    if not drop_svg.is_file():
        raise SystemExit(f"Linden drop artwork not found at {drop_svg}")

    marker_path = target_branding / ".linden-branding.json"
    if target_branding.exists() and not marker_path.is_file():
        raise SystemExit(
            f"{target_branding} already exists and is not marked as Linden-generated. "
            "Move it aside before preparing branding."
        )
    if target_branding.exists():
        shutil.rmtree(target_branding)

    shutil.copytree(source_branding, target_branding)

    configure_path = target_branding / "configure.sh"
    if not configure_path.is_file():
        raise SystemExit(f"Mozilla branding configure.sh was not found in {target_branding}")

    configure_text = configure_path.read_text(encoding="utf-8")
    configure_text, display_name_count = re.subn(
        r"^MOZ_APP_DISPLAYNAME=.*$",
        "MOZ_APP_DISPLAYNAME=Linden",
        configure_text,
        flags=re.MULTILINE,
    )
    configure_text, bundle_id_count = re.subn(
        r"^MOZ_MACBUNDLE_ID=.*$",
        "MOZ_MACBUNDLE_ID=com.linden.browser",
        configure_text,
        flags=re.MULTILINE,
    )
    if display_name_count != 1 or bundle_id_count != 1:
        raise SystemExit(
            "Mozilla's configure.sh did not contain the expected display-name and macOS bundle settings."
        )
    configure_path.write_text(configure_text, encoding="utf-8")

    replace_brand_names(target_branding)
    content_directory = target_branding / "content"
    shutil.copy2(drop_svg, content_directory / "about-logo.svg")
    write_wordmark(content_directory / "about-wordmark.svg")
    write_wordmark(content_directory / "firefox-wordmark.svg")

    marker_path.write_text(
        json.dumps(
            {
                "brand": "Linden",
                "source": "browser/branding/unofficial",
                "mac_bundle_id": "com.linden.browser",
                "icon_rendering": "skipped" if skip_icon_rendering else "ImageMagick 7",
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    if not skip_icon_rendering:
        generate_icons(target_branding, drop_svg)

    return target_branding


def main() -> int:
    arguments = parse_arguments()
    target = prepare_branding(arguments.source, arguments.skip_icon_rendering)
    print(f"Linden branding prepared in {target}")
    if arguments.skip_icon_rendering:
        print("Raster icons were not generated; rerun without --skip-icon-rendering for a full brand build.")
    else:
        print("Generated application PNG, ICO and ICNS assets from Linden's drop mark.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
