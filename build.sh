#!/bin/bash
# Paw Pointer.app を作る。--install を付けると、アプリケーションフォルダに入れて開く
set -euo pipefail
cd "$(dirname "$0")"

if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo "Swiftのコンパイラがありません。先に xcode-select --install を実行してください。" >&2
  exit 1
fi

APP="build/Paw Pointer.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
xcrun swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" Sources/*.swift -o "$APP/Contents/MacOS/PawPointer"
cp Resources/Info.plist "$APP/Contents/Info.plist"
cp Resources/cat.js Resources/meow.wav Resources/AppIcon.icns "$APP/Contents/Resources/"
codesign --force --sign - "$APP"
echo "できました: $PWD/$APP"

if [ "${1:-}" = "--install" ]; then
  pkill -x PawPointer 2>/dev/null && sleep 1 || true
  rm -rf "/Applications/Paw Pointer.app"
  cp -R "$APP" /Applications/
  open "/Applications/Paw Pointer.app"
  echo "アプリケーションフォルダに入れて開きました。メニューバーの猫のアイコンから設定できます。"
fi
