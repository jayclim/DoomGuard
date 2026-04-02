#!/bin/bash

ANDROID_HOME="$HOME/Library/Android/sdk"
AVD_NAME="Samsung_S24_Ultra"

echo "🚀 Starting $AVD_NAME emulator..."

# Check if the emulator is already running
if $ANDROID_HOME/platform-tools/adb devices 2>/dev/null | grep -q "emulator"; then
  echo "✅ Emulator already running"
else
  $ANDROID_HOME/emulator/emulator -avd "$AVD_NAME" &
  echo "⏳ Waiting for emulator to boot..."
  $ANDROID_HOME/platform-tools/adb wait-for-device shell 'while [[ -z $(getprop sys.boot_completed) ]]; do sleep 1; done'
  echo "✅ Emulator booted"
fi

echo "📦 Building and launching app..."
npx expo run:android --localhost
