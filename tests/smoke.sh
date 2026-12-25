#!/bin/bash
# 使い方: bash build.sh のあとに bash tests/smoke.sh
# アプリを起動し、落ちないことと猫のウィンドウが出ていることを確かめる
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/smoke
xcrun swiftc -swift-version 5 tests/smoke.swift -o build/smoke-check
"build/Paw Pointer.app/Contents/MacOS/PawPointer" 2> build/smoke/app.log &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
sleep 4
build/smoke-check
screencapture -x build/smoke/click.png || echo "画面の撮影はできませんでした"
sleep 3
screencapture -x build/smoke/sit.png || true
if ! kill -0 $PID 2>/dev/null; then echo "アプリが落ちました"; cat build/smoke/app.log; exit 1; fi
ps -o %cpu=,rss= -p $PID | awk '{print "CPU " $1 "% / メモリ " int($2/1024) "MB"}'
cat build/smoke/app.log
if grep -q "cat.js のエラー" build/smoke/app.log; then exit 1; fi
echo "起動の確認が終わりました"
