#!/usr/bin/env bash
# A/A control: second independent PandaSpigot pass of the 8 chase jitter cells.
cd "$(dirname "$0")"
node run.js pandaspigot panda2 combo 30 idle,forward regular,alt,gauss,gauss3 chase >> out/run-panda2.log 2>&1
echo "PANDA2 DONE" >> out/run-panda2.log
