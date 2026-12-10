#!/usr/bin/env python3
"""Fast, network-free tests for Linden's reproducible Gecko build helpers."""

from __future__ import annotations

import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "firefox" / "build"
LOCK_PATH = BUILD / "source-lock.json"
SCRIPT_PATH = BUILD / "sync-source.sh"
BRANDING_SCRIPT = BUILD / "prepare-branding.py"


def load_branding_module():
    spec = importlib.util.spec_from_file_location("linden_prepare_branding", BRANDING_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError("Could not load Linden branding script")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class GeckoBuildTests(unittest.TestCase):
    def test_build_shell_helpers_have_valid_bash_syntax(self):
        scripts = (
            "sync-source.sh",
            "prepare-source.sh",
            "build-gecko.sh",
            "stage-distribution.sh",
        )
        for script in scripts:
            with self.subTest(script=script):
                subprocess.run(
                    ["bash", "-n", str(BUILD / script)],
                    check=True,
                    capture_output=True,
                    text=True,
                )

    def test_source_lock_is_a_full_commit_and_matches_version_files(self):
        lock = json.loads(LOCK_PATH.read_text(encoding="utf-8"))
        self.assertEqual(lock["repository"], "https://github.com/mozilla-firefox/firefox.git")
        self.assertEqual(lock["track"], "release")
        self.assertRegex(lock["revision"], r"^[0-9a-f]{40}$")
        self.assertEqual(lock["version"], "162.0")
        self.assertTrue(lock["verified_at"])

    def test_all_platform_mozconfigs_share_the_linden_build_contract(self):
        required = (
            "ac_add_options --enable-project=browser",
            "ac_add_options --enable-artifact-builds",
            "ac_add_options --with-app-name=linden",
            "ac_add_options --with-app-basename=Linden",
            "export MOZ_APP_VENDOR=Linden",
            "export MOZ_APP_PROFILE=linden",
            "ac_add_options --with-branding=browser/branding/linden",
            "mk_add_options MOZ_OBJDIR=@TOPSRCDIR@/obj-linden",
            "mk_add_options MOZ_PARALLEL_BUILD=2",
        )
        for platform in ("linux", "macos", "win"):
            with self.subTest(platform=platform):
                config = (BUILD / f"mozconfig.{platform}").read_text(encoding="utf-8")
                for setting in required:
                    self.assertIn(setting, config)

    def test_branding_preparation_is_repeatable_and_keeps_user_data_outside_firefox(self):
        branding = load_branding_module()
        with tempfile.TemporaryDirectory(prefix="linden-gecko-brand-") as temp:
            source = Path(temp) / "firefox"
            source_branding = source / "browser" / "branding" / "unofficial"
            (source_branding / "pref").mkdir(parents=True)
            (source_branding / "content").mkdir(parents=True)
            (source / "browser" / "config").mkdir(parents=True)
            (source / "mach").write_text("#!/usr/bin/env python3\n", encoding="utf-8")
            (source / "browser" / "config" / "version.txt").write_text("162.0\n", encoding="utf-8")
            (source / "browser" / "moz.configure").write_text(
                'imply_option("MOZ_APP_VENDOR", "Mozilla")\\n'
                'imply_option("MOZ_APP_ID", "{ec8030f7-c20a-464f-9b0e-13a3a9e97384}")\\n',
                encoding="utf-8",
            )
            (source_branding / "moz.build").write_text("# fixture\n", encoding="utf-8")
            (source_branding / "configure.sh").write_text(
                "MOZ_APP_DISPLAYNAME=Firefox\nMOZ_MACBUNDLE_ID=org.mozilla.firefox\n",
                encoding="utf-8",
            )
            (source_branding / "pref" / "firefox-branding.js").write_text(
                'pref("app.update.url", "https://nightly.mozilla.org/a");\n'
                'pref("app.update.url.details", "https://nightly.mozilla.org/b");\n',
                encoding="utf-8",
            )
            (source_branding / "content" / "aboutDialog.css").write_text(
                "#130829 { color: black; }\n"
                "hsla(235, 43%, 10%, 0.5)\n",
                encoding="utf-8",
            )
            for name in (
                "firefox.VisualElementsManifest.xml",
                "private_browsing.VisualElementsManifest.xml",
            ):
                (source_branding / name).write_text(
                    "<VisualElements BackgroundColor='#000000' />\n",
                    encoding="utf-8",
                )
            (source_branding / "brand.properties").write_text(
                "brandShorterName=Firefox\nbrandShortName=Firefox\nbrandFullName=Firefox Browser\n",
                encoding="utf-8",
            )
            (source_branding / "brand.dtd").write_text(
                '<!ENTITY brandShortName "Firefox">\n',
                encoding="utf-8",
            )

            target = branding.prepare_branding(source, skip_icon_rendering=True)
            properties = (target / "brand.properties").read_text(encoding="utf-8")
            dtd = (target / "brand.dtd").read_text(encoding="utf-8")
            configure = (target / "configure.sh").read_text(encoding="utf-8")
            marker = json.loads((target / ".linden-branding.json").read_text(encoding="utf-8"))

            self.assertIn("brandShortName=Linden", properties)
            self.assertIn('brandShortName "Linden"', dtd)
            self.assertIn("MOZ_APP_DISPLAYNAME=Linden", configure)
            self.assertIn("MOZ_MACBUNDLE_ID=io.linden.browser", configure)
            self.assertEqual(marker["brand"], "Linden")
            self.assertTrue((target / "content" / "about-logo.svg").is_file())
            self.assertTrue((target / "content" / "about-wordmark.svg").is_file())
            self.assertFalse((target / "Assets.car").exists())

            # A marker written by Linden makes a subsequent run safe and repeatable.
            branding.prepare_branding(source, skip_icon_rendering=True)
            self.assertTrue((target / ".linden-branding.json").is_file())

    def test_branding_refuses_to_replace_an_unowned_directory(self):
        branding = load_branding_module()
        with tempfile.TemporaryDirectory(prefix="linden-gecko-owned-") as temp:
            source = Path(temp) / "firefox"
            source_branding = source / "browser" / "branding" / "unofficial"
            (source_branding / "pref").mkdir(parents=True)
            (source_branding / "content").mkdir(parents=True)
            (source / "mach").write_text("fixture\n", encoding="utf-8")
            target = source / "browser" / "branding" / "linden"
            target.mkdir()
            (target / "KEEP.txt").write_text("user file\n", encoding="utf-8")
            with self.assertRaises(SystemExit):
                branding.prepare_branding(source, skip_icon_rendering=True)
            self.assertEqual((target / "KEEP.txt").read_text(encoding="utf-8"), "user file\n")

    def test_source_sync_checks_commit_version_and_preserves_tracked_edits(self):
        with tempfile.TemporaryDirectory(prefix="linden-gecko-sync-") as temp:
            temp_path = Path(temp)
            upstream = temp_path / "upstream"
            source = temp_path / "source"
            upstream.mkdir()
            source.mkdir()
            subprocess.run(["git", "init", "-b", "main", str(upstream)], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(upstream), "config", "user.name", "Linden Tests"], check=True)
            subprocess.run(["git", "-C", str(upstream), "config", "user.email", "tests@linden.invalid"], check=True)
            (upstream / "mach").write_text("#!/usr/bin/env python3\n", encoding="utf-8")
            (upstream / "browser" / "config").mkdir(parents=True)
            (upstream / "browser" / "config" / "version.txt").write_text("7.8.9\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(upstream), "add", "."], check=True)
            subprocess.run(["git", "-C", str(upstream), "commit", "-m", "Firefox fixture"], check=True, capture_output=True)
            revision = subprocess.check_output(["git", "-C", str(upstream), "rev-parse", "HEAD"], text=True).strip()

            environment = os.environ.copy()
            environment.update({
                "LINDEN_FIREFOX_REPOSITORY": str(upstream),
                "LINDEN_FIREFOX_REVISION": revision,
                "LINDEN_FIREFOX_VERSION": "7.8.9",
            })
            subprocess.run(["bash", str(SCRIPT_PATH), str(source)], check=True, env=environment, capture_output=True, text=True)
            actual = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
            self.assertEqual(actual, revision)

            tracked_version = source / "browser" / "config" / "version.txt"
            tracked_version.write_text("local edit\n", encoding="utf-8")
            result = subprocess.run(
                ["bash", str(SCRIPT_PATH), str(source)],
                env=environment,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("tracked local changes", result.stderr)
            self.assertEqual(tracked_version.read_text(encoding="utf-8"), "local edit\n")


if __name__ == "__main__":
    unittest.main(verbosity=2)
