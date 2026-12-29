#!/usr/bin/env bash
# Fetches the free voice model for "Lockie in your voice" (Admin, AI Tutor). Safe to run again: it does
# nothing when the model is already there. The server only stores these files, the Admin's browser runs them.
# Pocket TTS by Kyutai, CC BY 4.0, in the ONNX form published by the sherpa-onnx project.
set -euo pipefail

cd "$(dirname "$0")/../.."
VOICE_DIR="${LOCKIE_VOICE_DIR:-$PWD/.lockie-voice}"
MODEL_DIR="$VOICE_DIR/model"
NAME="sherpa-onnx-pocket-tts-int8-2026-01-26"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$NAME.tar.bz2"
SHA256="f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293"
FILES=(encoder.onnx text_conditioner.onnx lm_main.int8.onnx lm_flow.int8.onnx decoder.int8.onnx vocab.json token_scores.json LICENSE)

ready=1
for file in "${FILES[@]}"; do [ -s "$MODEL_DIR/$file" ] || ready=0; done
if [ "$ready" = 1 ]; then echo "Voice model is already here."; exit 0; fi

mkdir -p "$MODEL_DIR"
chmod 700 "$VOICE_DIR"
work="$(mktemp -d "$VOICE_DIR/download.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT

echo "==> Downloading the voice model (about 100 MB)..."
curl -fL --retry 3 --connect-timeout 20 -o "$work/model.tar.bz2" "$URL"
echo "$SHA256  $work/model.tar.bz2" | sha256sum -c --quiet - || { echo "ERROR: the download is damaged. Run this again."; exit 1; }

echo "==> Unpacking..."
if command -v bzip2 >/dev/null; then
  tar --no-same-owner -xjf "$work/model.tar.bz2" -C "$work"
else
  python3 -c 'import sys, tarfile; tarfile.open(sys.argv[1]).extractall(sys.argv[2])' "$work/model.tar.bz2" "$work"
fi
for file in "${FILES[@]}"; do
  chmod 600 "$work/$NAME/$file"
  mv -f "$work/$NAME/$file" "$MODEL_DIR/$file"
done
echo "Voice model is ready."
