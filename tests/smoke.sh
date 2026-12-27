#!/bin/bash
# 使い方: bash build.sh のあとに bash tests/smoke.sh
# アプリを起動し、落ちないことと猫のウィンドウが出ていることを確かめる
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/smoke
xcrun swiftc -swift-version 5 tests/smoke.swift -o build/smoke-check
echo "起動前"; build/smoke-check cursor visible
screencapture -x build/smoke/before.png
APP="build/Paw Pointer.app/Contents/MacOS/PawPointer"
echo "最初の設定(追いかける)"
"$APP" 2> build/smoke/default.log &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
sleep 4
build/smoke-check move
build/smoke-check cursor visible
if ! kill -0 $PID 2>/dev/null; then echo "アプリが落ちました"; cat build/smoke/default.log; exit 1; fi
kill $PID; wait $PID 2>/dev/null || true
if grep -q "cat.js のエラー" build/smoke/default.log; then cat build/smoke/default.log; exit 1; fi
sleep 1
echo "置き換えるモード"
"$APP" -mode replace -scale 0.7 2> build/smoke/app.log &
PID=$!
sleep 4
build/smoke-check move
build/smoke-check cursor hidden
screencapture -x build/smoke/click.png
for i in 1 2 3 4 5 6; do screencapture -x build/smoke/t$i.png; done
sleep 2
screencapture -x build/smoke/rest.png
build/smoke-check blend build/smoke/click.png dump
for i in 1 2 3 4 5 6; do build/smoke-check blend build/smoke/t$i.png; done
build/smoke-check blend build/smoke/rest.png dump
build/smoke-check colors
sleep 3
screencapture -x build/smoke/sit.png || true
if ! kill -0 $PID 2>/dev/null; then echo "アプリが落ちました"; cat build/smoke/app.log; exit 1; fi
use() { top -l 2 -s 4 -pid $PID -stats cpu,mem | tail -1; }
echo "止まっているときのCPU(%)とメモリ: $(use)"
sleep 22
echo "寝ているときのCPU(%)とメモリ: $(use)"
kill $PID; wait $PID 2>/dev/null || true
sleep 1
echo "終了後"; build/smoke-check cursor visible
cat build/smoke/app.log
if grep -q "cat.js のエラー" build/smoke/app.log; then exit 1; fi
echo "起動の確認が終わりました"
