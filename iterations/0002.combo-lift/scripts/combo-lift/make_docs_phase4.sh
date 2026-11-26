#!/usr/bin/env bash
# Append the "Phase 4: ViaBackwards tick-end patch" section to logs/03.combo-lift.results.md and the Phase 4 hit rows to
# logs/03.combo-lift.hits.csv. Append only (earlier sections stay byte-identical); refuses to run twice.
set -e
cd "$(dirname "$0")"
DOCS=../../logs
if grep -q '^# Phase 4: ViaBackwards tick-end patch' $DOCS/03.combo-lift.results.md; then echo "Phase 4 already in the results file"; exit 1; fi
python3 analyze.py panda=out/panda via-patched=out/via-patched sel-fix2=out/sel-fix2 panda2=out/panda2 --md out/results-phase4-chase.md > /dev/null
python3 analyze.py panda-stall=out/panda-stall via-stock=out/via-stock via-patched=out/via-patched panda2-stall=out/panda2-stall \
  --md out/results-phase4-stall.md --csv out/hits-phase4.csv > /dev/null
table() { # functional check table from results JSON files
  python3 - "$@" <<'EOF'
import json, sys
print('| test | result | check |')
print('|---|---|---|')
for f in sys.argv[1:]:
    for r in json.load(open(f)):
        name = r['name']
        tid, _, rest = name.partition(' ')
        print(f"| {tid} | {'PASS' if r['pass'] else 'FAIL'} | {rest} |")
EOF
}
{
  cat results-header-phase4.md
  echo
  echo '## Chase jitter cells, via-patched (each build vs panda; literal criterion / after rounding)'
  echo
  sed -n '/^### Consolidated per cell/,/^### Within-server/p' out/results-phase4-chase.md | grep -E '^\|' | grep -vE '\| stall[0-9]' | grep -v 'n/a / n/a'
  echo
  echo '## Stall cells (each build vs panda-stall; literal criterion / after rounding)'
  echo
  sed -n '/^### Consolidated per cell/,/^### Within-server/p' out/results-phase4-stall.md | grep -E '^\|' | grep -v 'n/a / n/a'
  echo
  echo '## Airborne hits at client spacing 10 (n, mean vy, mean server motY before)'
  echo
  python3 diag_spacing10.py panda-stall panda2-stall via-stock via-patched | grep -E '^\|' | grep -vE '^\| all |\| (regular|alt|gauss|gauss3) \|'
  echo
  python3 diag_spacing10.py panda panda2 sel-fix2 via-patched | grep -E '^\|' | grep -vE '^\| all |\| stall[0-9]'
  echo
  echo '## Exact tick accounting between teleports (via-patched, via-stock)'
  echo
  echo '```'
  python3 diag_ticks2.py via-patched
  python3 diag_ticks2.py via-stock
  echo '```'
  echo
  for L in via-patched via-stock; do
    echo "### Server-side tick counts per rep, $L"
    echo
    sed -n "/^### Server-side tick counts per rep, $L\$/,/^####/p" out/results-phase4-stall.md | grep -E '^\|'
    echo
  done
  echo '## Functional checks, via-patched'
  echo
  table out/regress-via-patched/regress.json out/regress-kick-via-patched/regress-kick.json out/regress-via-via-patched/regress-via.json
  echo
  echo '## Functional checks, via-stock (same scripts, "timer" expectations)'
  echo
  table out/regress-via-stock/regress.json out/regress-kick-via-stock/regress-kick.json out/regress-via-via-stock/regress-via.json
  echo
  echo 'Full details: scripts/combo-lift/out/regress{,-kick,-via}-via-{patched,stock}/*.json. Full tables: out/results-phase4-{chase,stall}.md.'
  echo
  echo '## Phase 4 full tables, stall cells (panda-stall reference; via-stock, via-patched, panda2-stall = A/A control)'
  cat out/results-phase4-stall.md
} >> $DOCS/03.combo-lift.results.md
tail -n +2 out/hits-phase4.csv >> $DOCS/03.combo-lift.hits.csv
echo "appended Phase 4 to $DOCS/03.combo-lift.results.md and $(($(wc -l < out/hits-phase4.csv) - 1)) rows to $DOCS/03.combo-lift.hits.csv"
