#!/usr/bin/env bash
# ==============================================================================
# Skrypt automatycznego budowania pliku instalacyjnego .APK dla Samsung Galaxy S22
# Aplikacja: Fluent Buddy – AI English Speaking Coach (v3.19.0)
# Docelowa architektura S22: Android 13/14/15 (One UI 5/6/7, ARM64-v8a, minSdk 26)
# ==============================================================================

set -e

APP_URL="${1:-https://ais-pre-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app}"
MANIFEST_URL="${APP_URL%/}/manifest.webmanifest"
OUTPUT_DIR="./android-s22-apk"

echo "=================================================================="
echo "📱 Budowanie pakietu instalacyjnego .APK na Samsung Galaxy S22"
echo "🌐 Adres aplikacji: ${APP_URL}"
echo "📄 Manifest PWA:    ${MANIFEST_URL}"
echo "=================================================================="

if ! command -v npx &> /dev/null; then
  echo "❌ Błąd: Wymagany jest Node.js (npx). Zainstaluj Node.js v20+."
  exit 1
fi

mkdir -p "${OUTPUT_DIR}"
cp ./twa-manifest.json "${OUTPUT_DIR}/twa-manifest.json"
cd "${OUTPUT_DIR}"

echo "➡️ Krok 1/2: Aktualizacja projektu Android TWA z pliku twa-manifest.json..."
npx @bubblewrap/cli update --manifest="./twa-manifest.json"

echo "➡️ Krok 2/2: Kompilacja i podpisywanie pliku FluentBuddy-S22.apk..."
npx @bubblewrap/cli build

if [ -f "app-release-signed.apk" ]; then
  cp app-release-signed.apk ../FluentBuddy-Samsung-S22.apk
  echo "=================================================================="
  echo "✅ GOTOWE! Plik instalacyjny na Samsung Galaxy S22 został utworzony:"
  echo "📦 $(pwd)/../FluentBuddy-Samsung-S22.apk"
  echo "📲 Prześlij plik na telefon S22 (przez USB, Google Drive lub Quick Share)"
  echo "   i kliknij go w aplikacji 'Moje pliki' (My Files) na telefonie."
  echo "=================================================================="
fi
