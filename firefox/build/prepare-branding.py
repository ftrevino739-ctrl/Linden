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
import sys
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



def patch_browser_app_identity(source_directory: Path) -> None:
    configure_path = source_directory / "browser" / "moz.configure"
    if not configure_path.is_file():
        raise SystemExit(f"Firefox browser moz.configure was not found at {configure_path}")

    original = configure_path.read_text(encoding="utf-8")
    replacements = (
        (
            'imply_option("MOZ_APP_VENDOR", "Mozilla")',
            'imply_option("MOZ_APP_VENDOR", "Linden")',
        ),
        (
            'imply_option("MOZ_APP_ID", "{ec8030f7-c20a-464f-9b0e-13a3a9e97384}")',
            'imply_option("MOZ_APP_ID", "{4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3}")',
        ),
    )
    updated = original
    for upstream_line, linden_line in replacements:
        if updated.count(linden_line) == 1 and upstream_line not in updated:
            continue
        if updated.count(upstream_line) != 1 or linden_line in updated:
            raise SystemExit(
                "Mozilla's browser/moz.configure no longer matches the pinned "
                "application identity defaults; update the Linden branding patch."
            )
        updated = updated.replace(upstream_line, linden_line, 1)

    if updated != original:
        configure_path.write_text(updated, encoding="utf-8")

def replace_brand_names(branding_directory: Path) -> None:
    property_pattern = re.compile(
        r"^(brandShorterName|brandShortName|brandFullName)\s*=.*$",
        re.MULTILINE,
    )
    entity_pattern = re.compile(
        r'^(<!ENTITY\s+(?:brandShorterName|brandShortName|brandFullName)\s+")([^"]*)(".*>)$',
        re.MULTILINE,
    )

    for properties_file in branding_directory.rglob("brand.properties"):
        original = properties_file.read_text(encoding="utf-8")
        updated = property_pattern.sub(
            lambda match: match.group(1) + "=" + ADDON_NAME,
            original,
        )
        properties_file.write_text(updated, encoding="utf-8")

    for entity_file in branding_directory.rglob("*.dtd"):
        original = entity_file.read_text(encoding="utf-8")
        updated = entity_pattern.sub(
            lambda match: match.group(1) + ADDON_NAME + match.group(3),
            original,
        )
        entity_file.write_text(updated, encoding="utf-8")


def update_branding_resources(branding_directory: Path) -> None:
    preferences_path = branding_directory / "pref" / "firefox-branding.js"
    if not preferences_path.is_file():
        raise SystemExit(f"Firefox branding preferences were not found at {preferences_path}")

    preferences = preferences_path.read_text(encoding="utf-8")
    preferences, replaced_urls = re.subn(
        r"https://nightly\.mozilla\.org",
        "https://github.com/ftrevino739-ctrl/Linden/releases",
        preferences,
    )
    if replaced_urls < 2:
        raise SystemExit(
            "The Mozilla branding preferences did not contain both expected Nightly update URLs."
        )
    preferences_path.write_text(preferences, encoding="utf-8")

    about_stylesheet = branding_directory / "content" / "aboutDialog.css"
    if not about_stylesheet.is_file():
        raise SystemExit(f"Firefox About dialog stylesheet was not found at {about_stylesheet}")
    stylesheet = about_stylesheet.read_text(encoding="utf-8")
    stylesheet = stylesheet.replace("#130829", "#101113")
    stylesheet = stylesheet.replace(
        "hsla(235, 43%, 10%, 0.5)",
        "rgba(255, 255, 255, 0.055)",
    )
    about_stylesheet.write_text(stylesheet, encoding="utf-8")

    for manifest_name in (
        "firefox.VisualElementsManifest.xml",
        "private_browsing.VisualElementsManifest.xml",
    ):
        manifest_path = branding_directory / manifest_name
        if not manifest_path.is_file():
            raise SystemExit(f"Windows Visual Elements manifest was not found at {manifest_path}")
        manifest = manifest_path.read_text(encoding="utf-8")
        manifest, replaced_colors = re.subn(
            r"BackgroundColor='[^']+'",
            "BackgroundColor='#101113'",
            manifest,
        )
        if replaced_colors != 1:
            raise SystemExit(f"Could not update the background color in {manifest_name}")
        manifest_path.write_text(manifest, encoding="utf-8")



def write_wordmark(destination: Path) -> None:
    wordmark = """<!-- Linden wordmark. The application mark is the companion drop SVG. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 372 99" role="img" aria-label="Linden">
  <text x="0" y="76" fill="context-fill" font-family="Arial, sans-serif"
        font-size="82" font-weight="600" letter-spacing="-3">Linden</text>
</svg>
"""
    destination.write_text(wordmark, encoding="utf-8")


def run_imagemagick(arguments: list[str]) -> None:
    executable = shutil.which("magick") or shutil.which("convert")
    if executable is None:
        raise SystemExit(
            "ImageMagick was not found. Install ImageMagick 6 or 7 and make sure "
            "'magick' or 'convert' is on PATH."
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
            (512, "about.png"),
            (512, "about-logo.png"),
            (1024, "about-logo@2x.png"),
            (512, "about-logo-private.png"),
            (1024, "about-logo-private@2x.png"),
        ]:
            shutil.copy2(image_directory / f"linden-{size}.png", content_directory / name)

        generated_ico = image_directory / "linden.ico"
        run_imagemagick([
            str(master_image),
            "-define", "icon:auto-resize=256,128,64,48,32,24,16",
            "-depth", "8",
            str(generated_ico),
        ])
        for icon_name in (
            "firefox.ico",
            "firefox64.ico",
            "document.ico",
            "newwindow.ico",
            "newtab.ico",
            "pbmode.ico",
            "document_pdf.ico",
        ):
            shutil.copy2(generated_ico, icons_directory / icon_name)

        create_icns(icons_directory / "firefox.icns", image_directory)
        shutil.copy2(icons_directory / "firefox.icns", icons_directory / "document.icns")
        if sys.platform == "darwin":
            generate_macos_asset_catalog(branding_directory, image_directory)


def generate_macos_asset_catalog(branding_directory: Path, image_directory: Path) -> None:
    xcrun = shutil.which("xcrun")
    if xcrun is None:
        raise SystemExit(
            "xcrun was not found. Install the Xcode command-line tools to create Linden's macOS Assets.car."
        )

    with tempfile.TemporaryDirectory(prefix="linden-assets-") as temporary_directory:
        temporary_path = Path(temporary_directory)
        catalog_directory = temporary_path / "LindenAssets.xcassets"
        icon_set_directory = catalog_directory / "AppIcon.appiconset"
        output_directory = temporary_path / "compiled"
        icon_set_directory.mkdir(parents=True)
        output_directory.mkdir()

        image_definitions = []
        for size in [16, 32, 128, 256, 512]:
            for scale in (1, 2):
                pixel_size = size * scale
                filename = f"linden-{size}-{scale}x.png"
                shutil.copy2(
                    image_directory / f"linden-{pixel_size}.png",
                    icon_set_directory / filename,
                )
                image_definitions.append({
                    "filename": filename,
                    "idiom": "mac",
                    "scale": f"{scale}x",
                    "size": f"{size}x{size}",
                })

        (icon_set_directory / "Contents.json").write_text(
            json.dumps(
                {
                    "images": image_definitions,
                    "info": {"author": "xcode", "version": 1},
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        partial_plist = temporary_path / "asset-info.plist"
        try:
            subprocess.run(
                [
                    xcrun,
                    "actool",
                    "--compile", str(output_directory),
                    "--platform", "macosx",
                    "--minimum-deployment-target", "10.15",
                    "--app-icon", "AppIcon",
                    "--output-partial-info-plist", str(partial_plist),
                    str(catalog_directory),
                ],
                check=True,
            )
        except subprocess.CalledProcessError as error:
            raise SystemExit(
                f"Apple asset catalog compilation failed with exit code {error.returncode}."
            ) from error

        compiled_assets = output_directory / "Assets.car"
        if not compiled_assets.is_file():
            raise SystemExit("actool completed without producing Assets.car.")
        shutil.copy2(compiled_assets, branding_directory / "Assets.car")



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
        "MOZ_MACBUNDLE_ID=io.linden.browser",
        configure_text,
        flags=re.MULTILINE,
    )
    if display_name_count != 1 or bundle_id_count != 1:
        raise SystemExit(
            "Mozilla's configure.sh did not contain the expected display-name and macOS bundle settings."
        )
    configure_path.write_text(configure_text, encoding="utf-8")

    patch_browser_app_identity(source_directory)
    replace_brand_names(target_branding)
    update_branding_resources(target_branding)
    content_directory = target_branding / "content"
    shutil.copy2(drop_svg, content_directory / "about-logo.svg")
    write_wordmark(content_directory / "about-wordmark.svg")
    write_wordmark(content_directory / "firefox-wordmark.svg")

    marker_path.write_text(
        json.dumps(
            {
                "brand": "Linden",
                "source": "browser/branding/unofficial",
                "mac_bundle_id": "io.linden.browser",
                "icon_rendering": "skipped" if skip_icon_rendering else "ImageMagick 7",
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    if not skip_icon_rendering:
        generate_icons(target_branding, drop_svg)
    if sys.platform != "darwin" or skip_icon_rendering:
        (target_branding / "Assets.car").unlink(missing_ok=True)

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
