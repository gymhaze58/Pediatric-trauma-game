#!/bin/sh
# Bring a finished patient's pictures into the game: tools/install_art.sh case3
set -e
cd "$(dirname "$0")/.."
c=$1; d=game/assets/$c
[ -f art/$c/ANIM_READY ] || { echo "art/$c is not finished"; exit 1; }
mkdir -p $d/anim
cp art/$c/ov_*.png art/$c/patient_*.png art/$c/closeup_*.jpg art/$c/logroll.jpg art/$c/manifest.json $d/
cp art/$c/anim/*.webp art/$c/anim/anim.json $d/anim/
rm -f $d/PLACEHOLDER
python3 tools/build_manifests.py
