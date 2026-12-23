#!/usr/bin/env bash
# Signs the Mac app built on Linux (electron-builder --mac zip) and zips it again. Used by .github/workflows/desktop.yml.
# The signature is ad-hoc: no certificate and no Apple account. Without it a Mac with an Apple chip says the app is damaged;
# with it, people open it once with Open Anyway (README).
# rcodesign is downloaded at a fixed version and checked against its sha256 before it runs.
set -euo pipefail

RCODESIGN_VERSION=0.29.0
RCODESIGN_SHA256=dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002 # apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz

tmp="${RUNNER_TEMP:-$(mktemp -d)}/mac-sign"
rm -rf "$tmp" && mkdir -p "$tmp"
name="apple-codesign-$RCODESIGN_VERSION-x86_64-unknown-linux-musl"
curl -fsSL -o "$tmp/rcodesign.tar.gz" "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/$RCODESIGN_VERSION/$name.tar.gz"
echo "$RCODESIGN_SHA256  $tmp/rcodesign.tar.gz" | sha256sum -c -
tar xzf "$tmp/rcodesign.tar.gz" -C "$tmp"
rc="$tmp/$name/rcodesign"

version=$(node -p 'require("./package.json").version')
for pair in mac-arm64:arm64 mac:x64; do
  dir=${pair%%:*} arch=${pair##*:}
  app="desktop/release/$dir/Wednesday.app"
  zip="desktop/release/Wednesday-$version-mac-$arch.zip"
  "$rc" sign "$app" > "$tmp/sign-$arch.log"
  python3 scripts/mac-zip.py "$app" "$zip"
  rm -f "$zip.blockmap" # made for the unsigned zip; the app does not update itself
  # check the file people download: unpacked, it is the signed app byte for byte (symlinks included), and every part is signed
  mkdir -p "$tmp/check-$arch" && unzip -q "$zip" -d "$tmp/check-$arch"
  diff -r --no-dereference "$app" "$tmp/check-$arch/Wednesday.app"
  "$rc" print-signature-info "$tmp/check-$arch/Wednesday.app/Contents/MacOS/Wednesday" | grep -q 'flags: CodeSignatureFlags(ADHOC)'
  signed=$("$rc" print-signature-info "$tmp/check-$arch/Wednesday.app" | grep -c 'flags: CodeSignatureFlags(ADHOC)')
  links=$(find "$tmp/check-$arch/Wednesday.app" -type l | wc -l)
  echo "$zip: $signed parts signed ad-hoc, $links symlinks"
  test "$signed" -ge 10 && test "$links" -ge 10
done
