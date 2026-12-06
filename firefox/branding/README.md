# Linden brand assets

`linden-drop.svg` is the original Linden mark: a restrained champagne/antique-gold droplet with no neon glow.

`prepare-branding.py` copies Mozilla's unbranded Firefox branding directory into `browser/branding/linden`, sets the application display name and macOS bundle identifier to Linden, updates the localized brand-name fields, and replaces the About artwork and wordmark. It renders the SVG into the application PNG/ICO/ICNS assets using ImageMagick 7.

The generated assets are created in the external Mozilla source checkout, not copied into this repository. Install ImageMagick 7 and make sure `magick` is available on `PATH` before running the source-preparation script. The output can be rebuilt from the SVG at any time.

The source preparation scripts select `--with-branding=browser/branding/linden` on Windows, Linux and macOS. This is a source-build milestone; the resulting Gecko application still needs build verification, signature/notarization, and visual QA.
