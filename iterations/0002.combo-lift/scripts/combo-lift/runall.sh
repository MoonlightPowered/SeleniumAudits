#!/usr/bin/env bash
# runall.sh <pandaspigot|selenium> <label> [reps=30]
# Runs the full matrix against an already started server, appending to out/<label>/bot.combo.jsonl.
# On Selenium, ticklog.jsonl from the run dir is copied to out/<label>/ at the end (the log is cumulative; analysis joins by time).
set -e
cd "$(dirname "$0")"
S=$1; L=$2; N=${3:-30}
mkdir -p out/$L
run() { node run.js "$S" "$L" combo "$N" "$@" 2>&1 | tee -a out/$L/run.log; }
# Jitter cells: attacker still (as briefed) and chasing (needed for airborne hits).
run idle,forward regular,alt,gauss,gauss3 still
run idle,forward regular,alt,gauss,gauss3 chase
# Theory A (blocking), swords on both bots.
run idlesword,block,blockhit regular,gauss chase
# Theory B (w-tap).
run idle regular wtap
if [ "$S" = selenium ]; then cp servers/selenium/ticklog.jsonl out/$L/ticklog.jsonl; fi
echo "ALL DONE $S $L"
