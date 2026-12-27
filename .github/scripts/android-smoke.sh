#!/bin/sh
# POSIX shell script: invoked by the Android emulator action with /bin/sh.
set -eu
mkdir -p "$GITHUB_WORKSPACE/linden-mobile-smoke"

dump_failure_diagnostics() {
  status=$?
  if [ "$status" -ne 0 ]; then
    adb logcat -d -t 1800 2>/dev/null | grep -Ei 'AndroidRuntime|FATAL EXCEPTION|Gecko|Linden|crash|fatal' > "$GITHUB_WORKSPACE/linden-mobile-smoke/failure-logcat.txt" || true
    adb shell dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity|io.linden.browser' > "$GITHUB_WORKSPACE/linden-mobile-smoke/failure-activity.txt" || true
    echo "===== Linden Android failure diagnostics ====="
    cat "$GITHUB_WORKSPACE/linden-mobile-smoke/failure-logcat.txt" 2>/dev/null || true
    cat "$GITHUB_WORKSPACE/linden-mobile-smoke/failure-activity.txt" 2>/dev/null || true
  fi
  exit "$status"
}
trap dump_failure_diagnostics EXIT
adb wait-for-device
booted=0
for attempt in $(seq 1 90); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    booted=1
    break
  fi
  sleep 2
done
if [ "$booted" != "1" ]; then
  adb logcat -d -t 1200 > "$GITHUB_WORKSPACE/linden-mobile-smoke/emulator-boot.log" || true
  echo "Android emulator did not finish booting." >&2
  exit 1
fi

installed=0
for attempt in 1 2 3; do
  if adb install app/Linden-Android-debug.apk; then
    installed=1
    break
  fi
  adb kill-server || true
  sleep 3
  adb start-server
  adb wait-for-device
  sleep 4
done
if [ "$installed" != "1" ]; then
  adb logcat -d -t 1500 > "$GITHUB_WORKSPACE/linden-mobile-smoke/install-failure.log" || true
  echo "Could not install Linden after three ADB attempts." >&2
  exit 1
fi

# Confirm that the bundled GeckoView opens a live HTTPS page.
adb logcat -c
adb shell am start -n io.linden.browser/.MainActivity -d 'https://example.com/'
for attempt in $(seq 1 45); do
  if adb logcat -d -s LindenGecko:I | grep -Fq 'LOCATION=https://example.com/'; then break; fi
  sleep 2
done
adb logcat -d -s LindenGecko:I | grep -F 'LOCATION=https://example.com/'
adb logcat -d -s LindenGecko:I | grep -F 'TITLE=Example Domain'

# Confirm that external URLs are delivered to the existing Linden activity.
adb logcat -c
adb shell am start -n io.linden.browser/.MainActivity -d 'https://example.org/intent-followup'
for attempt in $(seq 1 45); do
  if adb logcat -d -s LindenGecko:I | grep -Fq 'LOCATION=https://example.org/intent-followup'; then break; fi
  sleep 2
done
adb logcat -d -s LindenGecko:I | grep -F 'LOCATION=https://example.org/intent-followup'

# Search for a real topic already present in Linden's committed first-party index.
python3 - <<'PY'
import json
with open("web-demo/search-index.json", encoding="utf-8") as handle:
    documents = json.load(handle).get("documents", [])
assert any("javascript" in (item.get("title", "") + " " + item.get("description", "") + " " + item.get("content", "")).casefold() for item in documents), "The committed Linden index has no JavaScript pages for the Android search smoke test."
PY
adb shell am force-stop io.linden.browser
adb logcat -c
adb shell am start -n io.linden.browser/.MainActivity -d 'JavaScript'
for attempt in $(seq 1 60); do
  if adb logcat -d -s LindenGecko:I | grep -Fq 'SEARCH_RENDERED=JavaScript' &&
     adb logcat -d -s LindenGecko:I | grep -Eq 'SEARCH_RESULTS=[1-9][0-9]*'; then break; fi
  sleep 2
done
adb logcat -d -s LindenGecko:I | grep -F 'SEARCH_RENDERED=JavaScript'
adb logcat -d -s LindenGecko:I | grep -E 'SEARCH_RESULTS=[1-9][0-9]*'
adb logcat -d -s LindenGecko:I | grep -F 'TITLE=Search | Linden'
if adb logcat -d -s LindenGecko:I | grep -Eiq 'LOCATION=https://(search[.]brave[.]com|html[.]duckduckgo[.]com)/'; then
  echo 'Linden unexpectedly navigated to an excluded search provider.' >&2
  exit 1
fi

# Save evidence and tap a result from GeckoView's accessibility tree.
adb exec-out screencap -p > "$GITHUB_WORKSPACE/linden-mobile-smoke/javascript-search.png"
adb shell uiautomator dump /sdcard/linden-window.xml >/dev/null
adb pull /sdcard/linden-window.xml "$GITHUB_WORKSPACE/linden-mobile-smoke/javascript-search-ui.xml" >/dev/null
python3 - "$GITHUB_WORKSPACE/linden-mobile-smoke/javascript-search-ui.xml" > "$GITHUB_WORKSPACE/linden-mobile-smoke/result-tap.txt" <<'PY'
import re, sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
candidates = []
for node in root.iter("node"):
    if node.attrib.get("clickable") != "true":
        continue
    label = (node.attrib.get("text") or node.attrib.get("content-desc") or "").strip()
    if not label or label.casefold() in {
        "ir", "linden", "search", "buscar", "‹", "›", "↻", "all", "web",
        "images", "videos", "news", "maps", "shopping", "more", "todas",
        "imágenes", "noticias", "mapas", "compras"
    }:
        continue
    match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.attrib.get("bounds", ""))
    if not match:
        continue
    x1, y1, x2, y2 = map(int, match.groups())
    if y1 < 240 or x2 <= x1 or y2 <= y1:
        continue
    candidates.append((y1, (x1+x2)//2, (y1+y2)//2, label))
if not candidates:
    print("No clickable search-result node was exposed by GeckoView accessibility.", file=sys.stderr)
    sys.exit(1)
candidates.sort()
_, x, y, label = candidates[0]
print(f"{x} {y}")
print(f"Selected result: {label}", file=sys.stderr)
PY
read tap_x tap_y < "$GITHUB_WORKSPACE/linden-mobile-smoke/result-tap.txt"
adb shell input tap "$tap_x" "$tap_y"
for attempt in $(seq 1 45); do
  if adb logcat -d -s LindenGecko:I | grep -E 'LOCATION=https?://' | grep -Ev 'https://example.org/search|search.brave.com|duckduckgo.com' | grep -q .; then break; fi
  sleep 2
done
adb logcat -d -s LindenGecko:I | grep -E 'LOCATION=https?://' | grep -Ev 'https://example.org/search|search.brave.com|duckduckgo.com' | grep -q .
adb logcat -d -s LindenGecko:I > "$GITHUB_WORKSPACE/linden-mobile-smoke/gecko.log"
