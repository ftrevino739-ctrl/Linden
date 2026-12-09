#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: build-packages.sh <linden-binary> <output-directory> [version] [gecko-dist-bin]" >&2
  exit 2
fi

binary="$1"
out="$2"
search_binary="${LINDEN_SEARCH_BINARY:-$(dirname "$binary")/linden-search}"
version="${3:-0.3.0}"
gecko_directory="${4:-${LINDEN_GECKO_DIR:-}}"
repo_root="$(cd "$(dirname "$0")/../../.." && pwd)"
desktop_file="$repo_root/desktop-rust/packaging/linux/linden.desktop"
icon_file="$repo_root/firefox/branding/linden-drop.svg"
portable_install="$repo_root/packaging/linux/install.sh"
portable_uninstall="$repo_root/packaging/linux/uninstall.sh"

for required in "$binary" "$search_binary" "$desktop_file" "$icon_file" "$portable_install" "$portable_uninstall"; do
  if [[ ! -f "$required" ]]; then
    echo "Required packaging input not found: $required" >&2
    exit 1
  fi
done

if [[ -z "$gecko_directory" || ! -d "$gecko_directory" ]]; then
  echo "A source-built Linden Gecko runtime directory is required; system Firefox is not a supported fallback." >&2
  exit 1
fi
if [[ ! -x "$gecko_directory/linden" ]]; then
  echo "The Gecko runtime must contain the source-built executable named linden: $gecko_directory" >&2
  exit 1
fi

command -v dpkg-deb >/dev/null 2>&1 || {
  echo "dpkg-deb is required to build the Debian package" >&2
  exit 1
}
command -v rpmbuild >/dev/null 2>&1 || {
  echo "rpmbuild is required to build the Fedora/RPM package" >&2
  exit 1
}

mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

stage="$work/stage"
install -D -m 755 "$binary" "$stage/usr/bin/linden"
install -D -m 755 "$search_binary" "$stage/usr/bin/linden-search"
install -D -m 644 "$desktop_file" "$stage/usr/share/applications/linden.desktop"
install -D -m 644 "$icon_file" "$stage/usr/share/icons/hicolor/scalable/apps/linden.svg"

portable="$work/portable/linden-linux-x64"
mkdir -p "$portable"
install -m 755 "$binary" "$portable/linden"
install -m 755 "$search_binary" "$portable/linden-search"
install -m 644 "$desktop_file" "$portable/linden.desktop"
install -m 644 "$icon_file" "$portable/linden.svg"
install -m 755 "$portable_install" "$portable/install.sh"
install -m 755 "$portable_uninstall" "$portable/uninstall.sh"

runtime_dependency="Provides: linden-gecko-runtime"
if [[ -n "$gecko_directory" ]]; then
  install -d "$stage/usr/lib/linden/gecko" "$portable/gecko"
  cp -a "$gecko_directory/." "$stage/usr/lib/linden/gecko/"
  cp -a "$gecko_directory/." "$portable/gecko/"
  runtime_dependency="Provides: linden-gecko-runtime
Depends: libc6 (>= 2.17), libstdc++6, libgtk-3-0, libdbus-glib-1-2, libasound2, libxt6, libnss3, libx11-xcb1, libxcomposite1, libxdamage1, libxrandr2, libgbm1, libpango-1.0-0, libxfixes3, libxrender1, libxext6"
fi

tar -czf "$out/linden-${version}-linux-x86_64.tar.gz" -C "$work/portable" linden-linux-x64

deb="$work/deb"
mkdir -p "$deb/DEBIAN"
cp -a "$stage/." "$deb/"
cat > "$deb/DEBIAN/control" <<CONTROL
Package: linden
Version: $version
Section: web
Priority: optional
Architecture: amd64
Maintainer: Linden Project
$runtime_dependency
Description: Linden Gecko browser
 Linden starts the bundled source-built Gecko browser with an isolated Linden profile.
CONTROL
dpkg-deb --build --root-owner-group "$deb" "$out/linden_${version}_amd64.deb"

rpm_top="$work/rpmbuild"
mkdir -p "$rpm_top/BUILD" "$rpm_top/RPMS" "$rpm_top/SOURCES" "$rpm_top/SPECS" "$rpm_top/SRPMS"
cp "$binary" "$rpm_top/SOURCES/linden"
cp "$search_binary" "$rpm_top/SOURCES/linden-search"
cp "$desktop_file" "$rpm_top/SOURCES/linden.desktop"
cp "$icon_file" "$rpm_top/SOURCES/linden.svg"

rpm_recommends=""
rpm_gecko_install=""
rpm_gecko_files=""
if [[ -n "$gecko_directory" ]]; then
  mkdir -p "$rpm_top/SOURCES/gecko"
  cp -a "$gecko_directory/." "$rpm_top/SOURCES/gecko/"
  rpm_recommends="Requires: gtk3, dbus-glib, alsa-lib, libXt, nss, libX11-xcb, libXcomposite, libXdamage, libXrandr, mesa-libgbm, pango, libXfixes, libXrender, libXext"
  rpm_gecko_install="install -d %{buildroot}/usr/lib/linden/gecko
cp -a \"$rpm_top/SOURCES/gecko/.\" %{buildroot}/usr/lib/linden/gecko/"
  rpm_gecko_files="/usr/lib/linden/gecko"
fi

cat > "$rpm_top/SPECS/linden.spec" <<SPEC
Name: linden
Version: $version
Release: 1%{?dist}
Source0: linden
Source1: linden-search
Source2: linden.desktop
Source3: linden.svg
Summary: Linden Gecko browser
License: MPL-2.0
BuildArch: x86_64
$rpm_recommends

%description
Linden starts Gecko with an isolated Linden profile.

%prep

%build

%install
mkdir -p %{buildroot}/usr/bin %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/scalable/apps
install -m 755 %{SOURCE0} %{buildroot}/usr/bin/linden
install -m 755 %{SOURCE1} %{buildroot}/usr/bin/linden-search
install -m 644 %{SOURCE2} %{buildroot}/usr/share/applications/linden.desktop
install -m 644 %{SOURCE3} %{buildroot}/usr/share/icons/hicolor/scalable/apps/linden.svg
$rpm_gecko_install

%files
/usr/bin/linden
/usr/bin/linden-search
/usr/share/applications/linden.desktop
/usr/share/icons/hicolor/scalable/apps/linden.svg
$rpm_gecko_files

%changelog
* Sun Dec 06 2026 Linden Project <maintainers@linden.browser> - $version-1
- Initial cross-platform package.
SPEC

rpmbuild -bb "$rpm_top/SPECS/linden.spec" --define "_topdir $rpm_top"
find "$rpm_top/RPMS" -type f -name '*.rpm' -exec cp {} "$out/" \;

echo "Packages created in $out"
