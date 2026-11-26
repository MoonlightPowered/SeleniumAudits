#!/usr/bin/env bash
# Regenerate logs/03.combo-lift.results.md (tables) and logs/03.combo-lift.hits.csv (per-hit data) from out/.
set -e
cd "$(dirname "$0")"
DOCS=../../logs
python3 analyze.py panda=out/panda sel-baseline=out/sel-baseline --md out/results.md --csv out/hits.csv > /dev/null
{
  cat results-header.md
  echo
  echo '## Diagnostics: per-hit sequences in the regular cells (PandaSpigot vs Selenium reps with 0 fallback ticks)'
  echo
  echo '```'
  python3 diag_regular.py
  echo '```'
  echo
  echo '## Diagnostics: airborne hits at fixed client spacing vs V fallback ticks since the previous hit (Selenium baseline)'
  echo
  python3 diag_mechanism.py
  echo
  echo '## Diagnostics: V server player ticks vs client ticks per rep (Selenium baseline)'
  echo
  echo '```'
  python3 diag_ticks.py sel-baseline
  echo '```'
  echo
  echo '## Diagnostics: attack packet -> knockback velocity packet latency (bot clock)'
  echo
  echo '```'
  python3 diag_latency.py panda sel-baseline
  echo '```'
  echo
  echo '## Full tables (analyze.py output)'
  cat out/results.md
} > $DOCS/03.combo-lift.results.md
cp out/hits.csv $DOCS/03.combo-lift.hits.csv
if [ -d out/sel-fix ] && [ -d out/panda2 ]; then
  python3 analyze.py panda=out/panda sel-baseline=out/sel-baseline sel-fix=out/sel-fix panda2=out/panda2 --md out/results-phase2.md --csv out/hits-all.csv > /dev/null
  {
    echo
    echo '---'
    echo
    cat results-header-phase2.md
    echo
    echo '## Phase 2 diagnostics: exact tick accounting between teleports'
    echo
    echo '```'
    python3 diag_ticks2.py sel-baseline
    python3 diag_ticks2.py sel-fix
    echo '```'
    echo
    echo '## Phase 2 diagnostics: airborne hits at fixed client spacing, sel-fix'
    echo
    python3 diag_mechanism.py sel-fix
    echo
    echo '## Phase 2 diagnostics: windowed tick counts per rep, sel-fix (edge effects of +-1 possible with delayed packets)'
    echo
    echo '```'
    python3 diag_ticks.py sel-fix
    echo '```'
    if [ -f out/regress-fix/regress.json ]; then
      echo
      echo '## Phase 2 functional regression checks (sel-fix)'
      echo
      echo '```'
      cat out/regress-fix/regress.json
      echo '```'
    fi
    echo
    echo '## Phase 2 full tables (panda reference; sel-baseline, sel-fix, panda2 = A/A control)'
    cat out/results-phase2.md
  } >> $DOCS/03.combo-lift.results.md
  cp out/hits-all.csv $DOCS/03.combo-lift.hits.csv
fi
echo "wrote $DOCS/03.combo-lift.results.md $DOCS/03.combo-lift.hits.csv"
