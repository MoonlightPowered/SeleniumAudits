#!/usr/bin/env python3
"""Per rep (Selenium): V client ticks (pos records) vs V server player ticks (movement + fallback [+ tickend + watchdog]) between the first and last pos record."""
import json, collections, sys
lab = sys.argv[1]
ev = [json.loads(l) for l in open(f'out/{lab}/bot.combo.jsonl')]
tl = [json.loads(l) for l in open(f'out/{lab}/ticklog.jsonl')]
v = [e for e in tl if e['p'] == 'Vic' and e['ev'] in ('movement', 'fallback', 'tickend', 'watchdog')]
import bisect
ms = [e['ms'] for e in v]
pos = collections.defaultdict(list)
for e in ev:
    if e['ev'] == 'pos' and e.get('rep'):
        pos[e['rep']].append(e)
res = collections.defaultdict(collections.Counter)
mvdiff = collections.defaultdict(collections.Counter)
for rid, P in pos.items():
    cell = rid.rsplit('/', 1)[0]
    a, b = P[0]['ms'] + 25, P[-1]['ms'] - 25
    i, j = bisect.bisect_left(ms, a), bisect.bisect_right(ms, b)
    srv = v[i:j]
    nclient = sum(1 for p in P if a <= p['ms'] <= b)
    c = collections.Counter(e['ev'] for e in srv)
    res[cell][len(srv) - nclient] += 1
    mvdiff[cell][c['movement'] - nclient] += 1
for cell in sorted(res):
    print(f'{cell:28s} (server player ticks - client ticks): {dict(sorted(res[cell].items()))}   (movement ticks - client ticks): {dict(sorted(mvdiff[cell].items()))}')
