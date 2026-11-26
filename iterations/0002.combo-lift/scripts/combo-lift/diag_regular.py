#!/usr/bin/env python3
"""Diagnose regular-timing cells: per-rep hit sequences (spacing, vy, client onGround, server motY) for PandaSpigot vs Selenium reps with 0 V fallback ticks."""
import sys, collections, math
sys.argv = sys.argv[:1]
import analyze as A
cells = [('chase/idle', 'regular'), ('chase/forward', 'regular'), ('still/forward', 'regular'), ('wtap/idle', 'regular')]
data = {}
for lab, d in [('panda', 'out/panda'), ('sel', 'out/sel-baseline')]:
    rows, hits, _ = A.analyse_build(lab, d)
    data[lab] = (rows, hits)
for beh, tim in cells:
    print(f'\n## {beh}/{tim}')
    for lab in ('panda', 'sel'):
        rows, hits = data[lab]
        rr = [r for r in rows if r['beh'] == beh and r['tim'] == tim and (lab == 'panda' or r['vFallback'] == 0)]
        keep = {r['r'] for r in rr}
        hh = [h for h in hits if h['beh'] == beh and h['tim'] == tim and h['rep'] in keep]
        print(f'### {lab} ({len(rr)} reps{"" if lab == "panda" else ", 0 fallback"})')
        mh = collections.Counter(round(r['maxh'], 3) for r in rr)
        print('max height distribution:', dict(sorted(mh.items())))
        seqs = collections.Counter()
        for r in rr:
            hs = [h for h in hh if h['rep'] == r['r']]
            seqs[tuple((h['spacing'] if h['spacing'] != '' else 0, round(h['vy'], 4), h['clientOnGround']) for h in hs)] += 1
        print('hit sequences (spacing, vy, clientOnGround) -> count:')
        for k, v in seqs.most_common(8):
            print(f'  {v:3d} x {k}')
        by = collections.defaultdict(list)
        for h in hh:
            by[(h['ord'], h['spacing'])].append(h)
        print('per (ordinal, spacing): n, mean vy, mean server motY before')
        for k in sorted(by, key=lambda k: (k[0], k[1] if k[1] != '' else 0)):
            g = by[k]
            mot = [h['srvMotYBefore'] for h in g if h['srvMotYBefore'] != '']
            print(f'  ord {k[0]} spacing {k[1]}: n={len(g)} vy={A.mean([h["vy"] for h in g]):.4f} motY={A.mean(mot) if mot else float("nan"):.4f}')
