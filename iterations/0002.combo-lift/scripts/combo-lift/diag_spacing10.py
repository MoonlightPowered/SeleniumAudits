#!/usr/bin/env python3
"""Airborne hits (V airborne client-side) at client spacing 10, chase jitter cells only, per build and cell: n, mean vy, mean server motY before."""
import sys, collections
builds = sys.argv[1:]
sys.argv = sys.argv[:1]
import analyze as A
CELLS = [f'chase/{b}' for b in ('idle', 'forward')]
rows = {}
for lab in builds:
    _, hits, _ = A.analyse_build(lab, f'out/{lab}')
    for h in hits:
        if h['beh'] in CELLS and h['ord'] >= 2 and h['clientOnGround'] is False and h['spacing'] == 10:
            rows.setdefault((h['beh'], h['tim']), {}).setdefault(lab, []).append(h)
print('| cell | timing | ' + ' | '.join(f'{l}: n, vy, motY' for l in builds) + ' |')
print('|---|---|' + '---|' * len(builds))
tot = collections.defaultdict(list)
for (beh, tim), d in sorted(rows.items()):
    cells = []
    for l in builds:
        g = d.get(l, [])
        tot[l] += g
        mot = [h['srvMotYBefore'] for h in g if h['srvMotYBefore'] != '']
        cells.append(f"{len(g)}, {A.mean([h['vy'] for h in g]):.4f}, {A.mean(mot) if mot else float('nan'):.4f}")
    print(f'| {beh} | {tim} | ' + ' | '.join(cells) + ' |')
cells = []
for l in builds:
    g = tot[l]; mot = [h['srvMotYBefore'] for h in g if h['srvMotYBefore'] != '']
    cells.append(f"{len(g)}, {A.mean([h['vy'] for h in g]):.4f}, {A.mean(mot) if mot else float('nan'):.4f}")
print('| all | | ' + ' | '.join(cells) + ' |')
