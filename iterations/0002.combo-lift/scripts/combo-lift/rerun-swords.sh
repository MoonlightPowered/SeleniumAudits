#!/usr/bin/env bash
# One-off: rerun the sword cells after the per-rep sword fix (the first runs broke the attacker's sword mid-cell).
cd "$(dirname "$0")"
( node run.js pandaspigot panda combo 30 idlesword,block,blockhit regular,gauss chase; echo "PANDA SWORDS DONE" ) >> out/rerun-swords-panda.log 2>&1 &
( node run.js selenium sel-baseline combo 30 idlesword,block,blockhit regular,gauss chase; cp servers/selenium/ticklog.jsonl out/sel-baseline/ticklog.jsonl; echo "SEL SWORDS DONE" ) >> out/rerun-swords-sel.log 2>&1 &
wait
