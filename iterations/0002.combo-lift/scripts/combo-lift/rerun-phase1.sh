#!/usr/bin/env bash
# One-off: rerun the cells lost to the PandaSpigot RCON hang (and Selenium blockhit for an identical harness).
cd "$(dirname "$0")"
( node run.js pandaspigot panda combo 30 blockhit regular,gauss chase; node run.js pandaspigot panda combo 30 idle regular wtap; echo "PANDA RERUN DONE" ) >> out/rerun-panda.log 2>&1 &
( node run.js selenium sel-baseline combo 30 blockhit regular,gauss chase; cp servers/selenium/ticklog.jsonl out/sel-baseline/ticklog.jsonl; echo "SEL RERUN DONE" ) >> out/rerun-sel.log 2>&1 &
wait
