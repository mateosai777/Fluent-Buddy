#!/usr/bin/env bash
set -euo pipefail

# Reproducible Native Android APK Builder for Fluent Buddy (Samsung Galaxy S22 / Android 8.0-15)
# Automatically installs OpenJDK 17 + Android SDK 34 if missing in the container,
# compiles Vite dist/ bundle, generates ota-manifest.json, builds & signs FluentBuddy-Samsung-S22.apk,
# and commits/pushes the release to Git / GitHub.

SDK="${ANDROID_SDK_ROOT:-/tmp/android-sdk}"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
WORK="/tmp/apk-build"

if ! command -v javac >/dev/null 2>&1; then
  echo "0/6 Installing OpenJDK 17 headless..."
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-17-jdk-headless zip unzip curl >/dev/null 2>&1
fi

if [ ! -f "$BT/aapt2" ] || [ ! -f "$ANDROID_JAR" ]; then
  echo "0/6 Provisioning Android SDK 34 & Build-Tools 34.0.0..."
  mkdir -p "$SDK/cmdline-tools"
  curl -sSL "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -o /tmp/cmdline-tools.zip
  unzip -q -o /tmp/cmdline-tools.zip -d "$SDK/cmdline-tools"
  rm -rf "$SDK/cmdline-tools/latest"
  mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -f /tmp/cmdline-tools.zip
  yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
  "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "platforms;android-34" "build-tools;34.0.0" >/dev/null
fi

echo "0/6 Creating backup of previous release before building & pushing to GitHub..."
mkdir -p backups/releases
PREV_VER=$(node -e '
try {
  const m = JSON.parse(require("fs").readFileSync("public/ota-manifest.json", "utf8"));
  process.stdout.write(String(m.version || "3.21.8").replace(/^v/i, ""));
} catch {
  process.stdout.write("previous");
}
')
STAMP=$(date -u +"%Y-%m-%d_%H-%M-%S")
if [ -f "public/ota-manifest.json" ]; then
  cp -f "public/ota-manifest.json" "backups/releases/ota-manifest-v${PREV_VER}-backup-${STAMP}.json"
fi
tar -czf "backups/releases/release_backup_v${PREV_VER}_before_v3.21.8_${STAMP}.tar.gz" \
  src server server.ts package.json index.html CLAUDE.md PROJECT_IDENTITY.md public/ota-manifest.json 2>/dev/null || true
echo "   -> Saved previous release backup: backups/releases/release_backup_v${PREV_VER}_before_v3.21.8_${STAMP}.tar.gz"

echo "1/6 Building Vite production bundle..."
npm run build

echo "2/6 Generating SHA-256 ota-manifest.json..."
node -e '
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const distDir = path.resolve("dist");
const pubDir = path.resolve("public");
function walk(dir, base, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(base, full).replace(/\\/g, "/");
    if (e.isDirectory()) walk(full, base, out);
    else if (e.isFile() && !rel.endsWith(".apk") && rel !== "ota-manifest.json") {
      const buf = fs.readFileSync(full);
      out.push({
        path: rel,
        sha256: crypto.createHash("sha256").update(buf).digest("hex"),
        size: buf.length
      });
    }
  }
  return out;
}
const now = new Date();
const dd = String(now.getDate()).padStart(2, '0');
const mm = String(now.getMonth() + 1).padStart(2, '0');
const yy = String(now.getFullYear()).slice(-2);
const hh = String(now.getHours()).padStart(2, '0');
const min = String(now.getMinutes()).padStart(2, '0');
const buildLabel = `${dd}${mm}${yy}-${hh}${min}`;

const manifest = {
  version: "3.21.10",
  buildNumber: 3295,
  buildLabel,
  builtAt: now.toISOString(),
  commitHash: `v3.21.10-${buildLabel}`,
  githubRepo: "mateosai777/Fluent-Buddy",
  githubBranch: "main",
  files: walk(distDir, distDir)
};
fs.writeFileSync(path.join(distDir, "ota-manifest.json"), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(pubDir, "ota-manifest.json"), JSON.stringify(manifest, null, 2));
'

rm -rf "$WORK"
mkdir -p "$WORK/res/values" "$WORK/res/xml" "$WORK/assets/www" "$WORK/gen" "$WORK/classes" "$WORK/dex"
cp -r android-apk/res/* "$WORK/res/"

for density in mipmap-mdpi mipmap-hdpi mipmap-xhdpi mipmap-xxhdpi mipmap-xxxhdpi; do
  mkdir -p "$WORK/res/$density"
  cp public/pwa-192x192.png "$WORK/res/$density/ic_launcher.png"
  cp public/pwa-192x192.png "$WORK/res/$density/ic_launcher_round.png"
done

echo "3/6 Packaging production web assets..."
cp -r dist/* "$WORK/assets/www/"
rm -f "$WORK/assets/www/"*.apk "$WORK/assets/www/FluentBuddy-Instalator-Samsung-S22.html"

echo "4/6 Compiling & linking Android resources (aapt2)..."
"$BT/aapt2" compile --dir "$WORK/res" -o "$WORK/compiled-res.zip"
"$BT/aapt2" link \
  -I "$ANDROID_JAR" \
  --manifest android-apk/AndroidManifest.xml \
  --java "$WORK/gen" \
  -A "$WORK/assets" \
  --auto-add-overlay \
  -o "$WORK/unaligned.apk" \
  "$WORK/compiled-res.zip"

echo "5/6 Compiling MainActivity.java & DEX (javac + d8)..."
javac --release 11 \
  -classpath "$ANDROID_JAR" \
  -d "$WORK/classes" \
  android-apk/src/app/fluentbuddy/s22/MainActivity.java \
  "$WORK/gen/app/fluentbuddy/s22/R.java"

"$BT/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "$WORK/classes/app/fluentbuddy/s22/"*.class
zip -q -j -u "$WORK/unaligned.apk" "$WORK/dex/classes.dex"

echo "6/6 Aligning & signing APK (zipalign + apksigner v2+v3)..."
"$BT/zipalign" -f -p 4 "$WORK/unaligned.apk" "$WORK/aligned.apk"

if [ ! -f "$WORK/fluentbuddy-s22.keystore" ]; then
  keytool -genkeypair -noprompt \
    -keystore "$WORK/fluentbuddy-s22.keystore" \
    -alias fluentbuddy \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass fluentbuddy2026 -keypass fluentbuddy2026 \
    -dname "CN=FluentBuddy, OU=Android, O=FluentBuddy, L=Warsaw, C=PL"
fi

"$BT/apksigner" sign \
  --ks "$WORK/fluentbuddy-s22.keystore" \
  --ks-key-alias fluentbuddy \
  --ks-pass pass:fluentbuddy2026 \
  --key-pass pass:fluentbuddy2026 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out public/FluentBuddy-Android.apk \
  "$WORK/aligned.apk"

cp public/FluentBuddy-Android.apk android-apk/FluentBuddy-Android.apk
cp public/FluentBuddy-Android.apk dist/FluentBuddy-Android.apk
"$BT/apksigner" verify --verbose public/FluentBuddy-Android.apk
ls -lh public/FluentBuddy-Android.apk
