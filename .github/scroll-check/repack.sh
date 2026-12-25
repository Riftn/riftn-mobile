#!/usr/bin/env bash
# repack.sh <base.apk>: one app per patch in variants/, sharing the base's native code.
# Only the JavaScript differs, so there is nothing to compile.
set -euo pipefail
BASE=$1
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
KS="$RUNNER_TEMP/check.jks"
keytool -genkeypair -keystore "$KS" -storepass checkcheck -keypass checkcheck -alias check -keyalg RSA -validity 30 -dname CN=check 2>/dev/null
HERMESC=node_modules/hermes-compiler/hermesc/linux64-bin/hermesc
for P in .github/scroll-check/variants/*.patch; do
  N=$(basename "$P" .patch)
  git apply "$P"
  rm -rf "$RUNNER_TEMP/js"; mkdir -p "$RUNNER_TEMP/js/assets" out
  npx expo export:embed --platform android --dev false --minify false --entry-file index.ts \
    --bundle-output "$RUNNER_TEMP/js/plain.js" --assets-dest "$RUNNER_TEMP/js/res" > "$RUNNER_TEMP/js/log" 2>&1 || { tail -30 "$RUNNER_TEMP/js/log"; exit 1; }
  $HERMESC -emit-binary -max-diagnostic-width=80 -O -w -out "$RUNNER_TEMP/js/assets/index.android.bundle" "$RUNNER_TEMP/js/plain.js"
  cp "$BASE" "$RUNNER_TEMP/one.apk"
  zip -q -d "$RUNNER_TEMP/one.apk" assets/index.android.bundle 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/MANIFEST.MF' || true
  (cd "$RUNNER_TEMP/js" && zip -q -0 "$RUNNER_TEMP/one.apk" assets/index.android.bundle)
  "$TOOLS/zipalign" -f -P 16 4 "$RUNNER_TEMP/one.apk" "out/$N.apk"
  "$TOOLS/apksigner" sign --ks "$KS" --ks-pass pass:checkcheck "out/$N.apk"
  ls -la "out/$N.apk"; git apply -R "$P"
done
