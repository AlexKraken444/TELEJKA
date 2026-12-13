#!/bin/bash
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d)
app="$out/Payload/TelejkaAir.app"
mkdir -p "$app"
xcrun swiftc -swift-version 5 -parse-as-library Radio.swift Check.swift -o "$out/check"
"$out/check"
xcrun --sdk iphoneos swiftc -swift-version 5 -parse-as-library -target arm64-apple-ios16.0 -sdk "$(xcrun --sdk iphoneos --show-sdk-path)" -O Air.swift Radio.swift -o "$app/TelejkaAir"
cp Info.plist Icon*.png ../../public/air/message.mp3 "$app/"
plutil -lint "$app/Info.plist"
codesign --force --sign - "$app"
(cd "$out" && zip -qr TelejkaAir.ipa Payload)
cp "$out/TelejkaAir.ipa" .
