#!/usr/bin/env bash
# Phase 3: simplified "Tick Players On Client Ticks" (+ loggers), label sel-fix2: the 8 chase jitter cells.
cd "$(dirname "$0")"
L=sel-fix2
mkdir -p out/$L
node run.js selenium $L combo 30 idle,forward regular,alt,gauss,gauss3 chase >> out/$L/run.log 2>&1
cp servers/selenium/ticklog.jsonl out/$L/ticklog.jsonl
echo "SELFIX2 DONE" >> out/$L/run.log
