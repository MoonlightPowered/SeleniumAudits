#!/usr/bin/env bash
# Phase 4: ViaBackwards tick-end patch (ViaBackwards-Selenium repository). Selenium = jars/selenium-fix2.jar (ee502d53 + loggers) throughout.
# run-via-patch.sh panda <label>     stall cells on PandaSpigot (run twice, labels panda-stall and panda2-stall, for the A/A floor)
# run-via-patch.sh patched <label>   8 chase jitter cells + 4 stall cells; Selenium must run with jars/via/ViaBackwards-patched-*.jar
# run-via-patch.sh stock <label>     4 stall cells; Selenium must run with jars/via/ViaBackwards-stock-*.jar
# Install the ViaBackwards jar with ./servers.sh use-vb <jar> and restart Selenium between the patched and stock runs.
cd "$(dirname "$0")"
M=$1; L=$2
mkdir -p out/$L
case "$M" in
  panda) node run.js pandaspigot $L combo 30 idle,forward stall3,stall6 chase >> out/$L/run.log 2>&1 ;;
  patched)
    node run.js selenium $L combo 30 idle,forward regular,alt,gauss,gauss3 chase >> out/$L/run.log 2>&1
    node run.js selenium $L combo 30 idle,forward stall3,stall6 chase >> out/$L/run.log 2>&1 ;;
  stock) node run.js selenium $L combo 30 idle,forward stall3,stall6 chase >> out/$L/run.log 2>&1 ;;
esac
if [ "$M" != panda ]; then cp servers/selenium/ticklog.jsonl out/$L/ticklog.jsonl; fi
echo "RUN-VIA-PATCH DONE $M $L" >> out/$L/run.log
