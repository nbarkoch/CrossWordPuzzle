#!/usr/bin/env bash
# Build a Play-ready Android App Bundle signed with the Word Wave upload key.
#
#   yarn build:aab
#
# The key's path, alias and passwords come from ~/.gradle/gradle.properties
# (WORDWAVE_UPLOAD_*). The bundle is copied to dist/ as
# wordwave-<versionName>-<versionCode>.aab.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROPS="$HOME/.gradle/gradle.properties"
GRADLE_FILE="$ROOT/android/app/build.gradle"
EXPECTED_ALIAS="wordwave-upload"

prop() { grep -E "^$1=" "$PROPS" 2>/dev/null | head -1 | cut -d= -f2-; }

STORE_FILE="$(prop WORDWAVE_UPLOAD_STORE_FILE)"
STORE_PASS="$(prop WORDWAVE_UPLOAD_STORE_PASSWORD)"
if [[ -z "$STORE_FILE" || -z "$STORE_PASS" ]]; then
  echo "✗ WORDWAVE_UPLOAD_* is missing from $PROPS" >&2
  exit 1
fi
if [[ ! -f "$STORE_FILE" ]]; then
  echo "✗ Keystore not found: $STORE_FILE" >&2
  exit 1
fi

VERSION_CODE="$(grep -E '^\s*versionCode ' "$GRADLE_FILE" | awk '{print $2}')"
VERSION_NAME="$(grep -E '^\s*versionName ' "$GRADLE_FILE" | awk '{print $2}' | tr -d '"')"
echo "▶ Building Word Wave $VERSION_NAME ($VERSION_CODE)"
echo "  Play needs a higher versionCode than any bundle already uploaded."

cd "$ROOT/android"
./gradlew --quiet bundleRelease

AAB="$ROOT/android/app/build/outputs/bundle/release/app-release.aab"
if [[ ! -f "$AAB" ]]; then
  echo "✗ Build finished but no bundle at $AAB" >&2
  exit 1
fi

# Make sure it was signed with the upload key and not the debug fallback.
KEY_SHA="$(keytool -list -v -keystore "$STORE_FILE" -storepass "$STORE_PASS" -alias "$EXPECTED_ALIAS" \
  | grep 'SHA256:' | awk '{print $2}')"
AAB_SHA="$(keytool -printcert -jarfile "$AAB" | grep 'SHA256:' | head -1 | awk '{print $2}')"
if [[ -z "$KEY_SHA" || "$KEY_SHA" != "$AAB_SHA" ]]; then
  echo "✗ The bundle is not signed with the upload key." >&2
  echo "  upload key: ${KEY_SHA:-?}" >&2
  echo "  bundle:     ${AAB_SHA:-unsigned}" >&2
  exit 1
fi

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/wordwave-$VERSION_NAME-$VERSION_CODE.aab"
cp "$AAB" "$OUT"
echo "✓ Signed with the upload key"
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
