#!/bin/sh
# The bundled pictures, from scratch: rendered by render-backgrounds.swift, then WebP with no
# metadata (cwebp -metadata none) at 1280 x 720, at most 150 KB each, into backgrounds/. The same
# script and files as @ciranda/backdrop-react-native, so both packages ship the same pictures.
# Needs swift and cwebp (macOS).
set -e
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
swift scripts/render-backgrounds.swift "$tmp"
mkdir -p backgrounds
for name in mist linen lamp dusk; do
  cwebp -quiet -q 82 -metadata none "$tmp/$name.png" -o "backgrounds/$name.webp"
done
rm -rf "$tmp"
ls -l backgrounds
