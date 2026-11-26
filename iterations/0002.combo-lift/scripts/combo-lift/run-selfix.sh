#!/usr/bin/env bash
# Phase 2: Selenium with the "Tick Players On Client Ticks" fix (+ loggers), label sel-fix. Same harness as the final Phase 1 data.
cd "$(dirname "$0")"
L=sel-fix
mkdir -p out/$L
run() { node run.js selenium $L combo 30 "$@" >> out/$L/run.log 2>&1; }
run idle,forward regular,alt,gauss,gauss3 chase
run forward regular,alt,gauss,gauss3 still
run idlesword,block,blockhit regular,gauss chase
run idle regular wtap
cp servers/selenium/ticklog.jsonl out/$L/ticklog.jsonl
echo "SELFIX DONE" >> out/$L/run.log
