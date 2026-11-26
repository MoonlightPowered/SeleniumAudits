#!/usr/bin/env python3
"""Latency from the attacker's last attack packet (bot wall clock) to the victim receiving the knockback velocity packet."""
import json, math, collections, sys
for lab in sys.argv[1:]:
    ev = [json.loads(l) for l in open(f'out/{lab}/bot.combo.jsonl')]
    byrep = collections.defaultdict(list)
    for e in ev:
        if e['ev'] in ('atk', 'vel') and e.get('rep'):
            byrep[e['rep']].append(e)
    lat = collections.defaultdict(list)
    for rid, l in byrep.items():
        cell = rid.rsplit('/', 1)[0]
        last = None
        for e in l:
            if e['ev'] == 'atk':
                last = e
            elif math.hypot(e['raw'][0], e['raw'][2]) >= 1600 and last:
                lat[cell].append(e['ms'] - last['ms'])
    print(f'## {lab}')
    for cell in sorted(lat):
        v = sorted(lat[cell])
        q = lambda p: v[min(len(v) - 1, int(p * (len(v) - 1)))]
        print(f'  {cell:28s} n={len(v):4d} mean={sum(v)/len(v):6.2f} ms  p10={q(.1)} p50={q(.5)} p90={q(.9)} max={v[-1]}  dist={dict(sorted(collections.Counter(min(x, 60) // 5 * 5 for x in v).items()))}')
