#!/usr/bin/env python3
"""Mechanism check: airborne hits (V airborne client-side) at a fixed client spacing, grouped by V fallback ticks since the previous hit."""
import sys, collections
lab = sys.argv[1] if len(sys.argv) > 1 else 'sel-baseline'
sys.argv = sys.argv[:1]
import analyze as A
rows, hits, _ = A.analyse_build('sel', f'out/{lab}')
# extra player ticks since the previous hit: fallback ticks (baseline) or client-tick-end + watchdog ticks (fix)
for h in hits:
    if h['fbBetween'] != '':
        h['fbBetween'] = h['fbBetween'] + h['otherBetween']
        h['otherBetween'] = 0
prow, phits, _ = A.analyse_build('panda', 'out/panda')
print('| client spacing | V non-movement player ticks since prev hit (fallback / tick-end / watchdog) | n | mean vy | mean server motY before | mean V player ticks since prev hit |')
print('|---|---|---|---|---|---|')
for sp in (9, 10, 11):
    g = [h for h in hits if h['ord'] >= 2 and h['clientOnGround'] is False and h['spacing'] == sp and h['fbBetween'] != '']
    for k in sorted({h['fbBetween'] for h in g}):
        gg = [h for h in g if h['fbBetween'] == k]
        print(f"| {sp} | {k} | {len(gg)} | {A.mean([h['vy'] for h in gg]):.4f} | {A.mean([h['srvMotYBefore'] for h in gg]):.4f} | {A.mean([h['mvBetween'] + h['fbBetween'] + h['otherBetween'] for h in gg]):.2f} |")
    pg = [h for h in phits if h['ord'] >= 2 and h['clientOnGround'] is False and h['spacing'] == sp]
    print(f"| {sp} | PandaSpigot (all) | {len(pg)} | {A.mean([h['vy'] for h in pg]):.4f} | n/a | n/a |")
x = [h['fbBetween'] for h in hits if h['ord'] >= 2 and h['clientOnGround'] is False and h['spacing'] == 10 and h['fbBetween'] != '']
y = [h['vy'] for h in hits if h['ord'] >= 2 and h['clientOnGround'] is False and h['spacing'] == 10 and h['fbBetween'] != '']
print(f'\nSpearman(fallback ticks since previous hit, vy) for airborne hits at client spacing 10: {A.spearman(x, y):.3f} (n = {len(x)})')
