#!/usr/bin/env python3
"""Exact-ish tick accounting without window edge effects.

At every teleport the victim receives (two per rep, during the reset, when its delay queue is off and drained), take
D = (server cumulative player ticks of V: movement + fallback/watchdog + tick-end, from the last ticklog line before the teleport)
    - (V's client tick counter when the teleport arrived).
If every client tick produces exactly one player tick, D only rises by one per teleport (the teleport confirmation).
Every extra (fallback) tick raises D by one; every missing tick lowers it. Reported per cell: the change of D across the cell.
Usage: diag_ticks2.py <label>
"""
import json, sys, bisect, collections
lab = sys.argv[1]
ev = [json.loads(l) for l in open(f'out/{lab}/bot.combo.jsonl')]
tl = [json.loads(l) for l in open(f'out/{lab}/ticklog.jsonl')]
v = [e for e in tl if e['p'] == 'Vic']
ms = [e['ms'] for e in v]
def total(e):
    return e['mv'] + e['fb'] + e.get('te', 0)
# cell of each teleport: the next rep's cell
reps = [e for e in ev if e['ev'] == 'rep']
rep_ms = [e['ms'] for e in reps]
anchors = []
for e in ev:
    if e['ev'] == 'tp' and e.get('rep') is None:
        i = bisect.bisect_right(ms, e['ms']) - 1
        if i < 0:
            continue
        j = bisect.bisect_left(rep_ms, e['ms'])
        if j >= len(reps) or reps[j]['ms'] - e['ms'] > 5000:
            continue  # teleport not followed by a rep (set-aside data, end of a run)
        cell = reps[j]['id'].rsplit('/', 1)[0]
        anchors.append((e['ms'], cell, total(v[i]) - e['vct']))
# a bot restart resets the client counter: split into segments where D jumps by more than 1000
per_cell = collections.defaultdict(list)
prev = None
for ms_, cell, d in anchors:
    if prev is not None and abs(d - prev[2]) < 1000 and prev[1] == cell:
        per_cell[cell].append(d - prev[2])
    prev = (ms_, cell, d)
print(f'## {lab}: excess player ticks between consecutive teleports = change of D - 1 (each interval contains one teleport, whose')
print('## confirmation packet costs one extra player tick); 0 = exactly one player tick per client tick')
for cell in sorted(per_cell):
    x = [d - 1 for d in per_cell[cell]]
    print(f'  {cell:28s} intervals={len(x):3d} excess sum={sum(x):5d}  per-interval dist={dict(sorted(collections.Counter(x).items()))}')
