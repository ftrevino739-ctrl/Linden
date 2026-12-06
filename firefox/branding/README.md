# Linden brand assets

`linden-drop.svg` is the original Linden mark: a restrained champagne/antique-gold droplet with no neon glow.

`prepare-branding.py` copies Mozilla's unbranded Firefox branding directory into `browser/branding/linden`, sets the display name and macOS bundle ID to Linden, changes localized brand strings and replaces the default Nightly help/update links with Linden's GitHub Releases page. It replaces the About logo and wordmark, removes the purple About-dialog palette and keeps the Windows tile background in graphite.

ImageMagick 7 renders the drop into the Windows application, window, tab, private-browsing and document ICO files; the default PNG sizes; About images; and an ICNS container. On macOS, Xcode's `actool` compiles a fresh AppIcon asset catalog into `Assets.car`. The script does not reuse Mozilla's unbranded app icon catalog.

The generated assets are created in the external Mozilla source checkout, not copied into this repository. Install ImageMagick 7 and make sure `magick` is available on `PATH` before running the source-preparation script. macOS preparation also needs the Xcode command-line tools. The output can be rebuilt from the SVG at any time.

The platform mozconfigs select `--with-branding=browser/branding/linden`, set the executable name to `linden`, set the application basename to `Linden`, and give the distribution its own application ID, vendor and profile name. This keeps the product identity separate from Mozilla Firefox. It is a source-build milestone; the resulting Gecko application still needs a successful platform build, signing/notarization and visual QA.
