#!/usr/bin/env bash
# Read and bump the app version in the NATIVE projects (not package.json):
#   Android: android/app/build.gradle    versionName / versionCode
#   iOS:     ios/*.xcodeproj/project.pbxproj  MARKETING_VERSION / CURRENT_PROJECT_VERSION
#
#   yarn version:print                  show version + build on both platforms
#   yarn version:bump [part]            bump, print a one-line summary
#   yarn version:bump:print [part]      bump, then print the full table
#
# part: build (default) | patch | minor | major
#   build  -> build number +1, version name unchanged
#   patch  -> 1.0 -> 1.0.1, build +1
#   minor  -> 1.0 -> 1.1,   build +1
#   major  -> 1.0 -> 2.0,   build +1
# Both platforms always end up on the same version and build. The new build is
# one higher than the highest current build of either platform, because the
# stores reject a build number that isn't higher than the last upload.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GRADLE="$ROOT/android/app/build.gradle"
PBXPROJ="$(ls "$ROOT"/ios/*.xcodeproj/project.pbxproj | head -1)"

android_name() { grep -E '^[[:space:]]*versionName ' "$GRADLE" | head -1 | awk '{print $2}' | tr -d '"'; }
android_code() { grep -E '^[[:space:]]*versionCode ' "$GRADLE" | head -1 | awk '{print $2}'; }
# Every build configuration (Debug/Release) must agree; print the distinct values.
ios_values() { grep -oE "$1 = [^;]+;" "$PBXPROJ" | sed -E "s/$1 = (.*);/\1/" | tr -d '"' | sort -u; }
ios_name() { ios_values MARKETING_VERSION; }
ios_build() { ios_values CURRENT_PROJECT_VERSION; }

print_versions() {
  local a_name a_code i_name i_build
  a_name="$(android_name)"; a_code="$(android_code)"
  i_name="$(ios_name | paste -sd, -)"; i_build="$(ios_build | paste -sd, -)"
  printf '%-8s  version %-8s build %s\n' "Android" "$a_name" "$a_code"
  printf '%-8s  version %-8s build %s\n' "iOS" "$i_name" "$i_build"
  if [[ "$a_name" != "$i_name" || "$a_code" != "$i_build" ]]; then
    echo "⚠ Platforms are out of sync (the next bump will sync them)."
  fi
}

# Highest of the given dotted versions.
max_version() { printf '%s\n' "$@" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1; }

next_name() {
  local current="$1" part="$2" major minor patch
  IFS=. read -r major minor patch <<<"$current"
  major="${major:-0}"; minor="${minor:-0}"; patch="${patch:-0}"
  case "$part" in
    major) major=$((major + 1)); minor=0; patch=0 ;;
    minor) minor=$((minor + 1)); patch=0 ;;
    patch) patch=$((patch + 1)) ;;
    build) ;;
  esac
  if [[ "$patch" -gt 0 ]]; then
    echo "$major.$minor.$patch"
  else
    echo "$major.$minor"
  fi
}

bump() {
  local part="$1"
  case "$part" in build | patch | minor | major) ;; *)
    echo "✗ Unknown part '$part' (use build, patch, minor or major)" >&2
    exit 1
  ;; esac

  local old_name old_build new_name new_build
  # shellcheck disable=SC2046
  old_name="$(max_version "$(android_name)" $(ios_name))"
  # shellcheck disable=SC2046
  old_build="$(printf '%s\n' "$(android_code)" $(ios_build) | sort -n | tail -1)"
  new_name="$(next_name "$old_name" "$part")"
  new_build=$((old_build + 1))

  sed -E -i '' \
    -e "s/^([[:space:]]*versionCode )[0-9]+/\1$new_build/" \
    -e "s/^([[:space:]]*versionName )\"[^\"]*\"/\1\"$new_name\"/" \
    "$GRADLE"
  sed -E -i '' \
    -e "s/CURRENT_PROJECT_VERSION = [^;]+;/CURRENT_PROJECT_VERSION = $new_build;/g" \
    -e "s/MARKETING_VERSION = [^;]+;/MARKETING_VERSION = $new_name;/g" \
    "$PBXPROJ"

  # Read the files back: fail loudly if any edit didn't land.
  if [[ "$(android_name)" != "$new_name" || "$(android_code)" != "$new_build" ||
    "$(ios_name)" != "$new_name" || "$(ios_build)" != "$new_build" ]]; then
    echo "✗ Version files did not update as expected:" >&2
    print_versions >&2
    exit 1
  fi

  echo "✓ $old_name ($old_build) → $new_name ($new_build) on Android + iOS"
}

cmd="${1:-print}"
shift || true
show=false
part=build
for arg in "$@"; do
  case "$arg" in
    --print) show=true ;;
    *) part="$arg" ;;
  esac
done

case "$cmd" in
  print) print_versions ;;
  bump)
    bump "$part"
    if $show; then
      echo
      print_versions
    fi
    ;;
  *)
    echo "Usage: version.sh print | bump [build|patch|minor|major] [--print]" >&2
    exit 1
    ;;
esac
