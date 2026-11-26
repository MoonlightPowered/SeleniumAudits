#!/usr/bin/env python3
"""Combo-lift analysis.

Usage: python3 analyze.py <ref_label>=<dir> <label>=<dir> [...] [--md out.md] [--csv hits.csv]
The first pair is the reference (PandaSpigot). Each dir holds bot.combo.jsonl and, for Selenium, ticklog.jsonl.
"""
import json
import math
import sys
from collections import defaultdict, Counter

GROUND_Y = 4.0
VICTIM, ATTACKER = 'Vic', 'Att'


def load_jsonl(path):
    out = []
    try:
        with open(path) as f:
            for line in f:
                line = line.strip()
                if line:
                    out.append(json.loads(line))
    except FileNotFoundError:
        return None
    return out


def mann_whitney(a, b):
    """Two-sided Mann-Whitney U, normal approximation with tie and continuity correction. Returns (U, p)."""
    n1, n2 = len(a), len(b)
    if n1 == 0 or n2 == 0:
        return float('nan'), float('nan')
    allv = sorted([(v, 0) for v in a] + [(v, 1) for v in b])
    ranks = [0.0] * len(allv)
    i = 0
    ties = 0.0
    while i < len(allv):
        j = i
        while j + 1 < len(allv) and allv[j + 1][0] == allv[i][0]:
            j += 1
        r = (i + j) / 2 + 1
        for k in range(i, j + 1):
            ranks[k] = r
        t = j - i + 1
        ties += t ** 3 - t
        i = j + 1
    r1 = sum(r for r, (_, g) in zip(ranks, allv) if g == 0)
    u1 = r1 - n1 * (n1 + 1) / 2
    n = n1 + n2
    mu = n1 * n2 / 2
    var = n1 * n2 / 12 * ((n + 1) - ties / (n * (n - 1)))
    if var <= 0:
        return u1, 1.0
    z = (abs(u1 - mu) - 0.5) / math.sqrt(var)
    p = math.erfc(max(z, 0) / math.sqrt(2))
    return u1, min(1.0, p)


def spearman(x, y):
    def rank(v):
        s = sorted(range(len(v)), key=lambda i: v[i])
        r = [0.0] * len(v)
        i = 0
        while i < len(s):
            j = i
            while j + 1 < len(s) and v[s[j + 1]] == v[s[i]]:
                j += 1
            for k in range(i, j + 1):
                r[s[k]] = (i + j) / 2 + 1
            i = j + 1
        return r
    if len(x) < 3:
        return float('nan')
    return pearson(rank(x), rank(y))


def pearson(x, y):
    n = len(x)
    if n < 3:
        return float('nan')
    mx, my = sum(x) / n, sum(y) / n
    sx = math.sqrt(sum((a - mx) ** 2 for a in x))
    sy = math.sqrt(sum((b - my) ** 2 for b in y))
    if sx == 0 or sy == 0:
        return float('nan')
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sx * sy)


def mean(v):
    return sum(v) / len(v) if v else float('nan')


def quart(v):
    if not v:
        return 'n/a'
    s = sorted(v)
    q = lambda p: s[min(len(s) - 1, int(round(p * (len(s) - 1))))]
    return f'{s[0]:.4f}/{q(0.25):.4f}/{q(0.5):.4f}/{q(0.75):.4f}/{s[-1]:.4f}'


def analyse_build(label, d):
    bot = load_jsonl(f'{d}/bot.combo.jsonl')
    tick = load_jsonl(f'{d}/ticklog.jsonl')
    reps = {}
    order = []
    for e in bot:
        ev = e['ev']
        if ev == 'rep':
            reps[e['id']] = {'id': e['id'], 'beh': e.get('aMode', 'still') + '/' + e['beh'], 'tim': e['tim'], 'r': e['r'], 'start': e['ms'], 'vel': [], 'pos': [], 'atk': [], 'tp': [],
                             'phaseA': e['phaseA'], 'phaseV': e['phaseV'], 'hp': [], 'vatk': [], 'wtap': [], 'ahurt': [], 'atp': [], 'ahp': []}
            order.append(e['id'])
        elif ev in ('vel', 'pos', 'atk', 'tp', 'hp', 'vatk', 'wtap', 'ahurt', 'atp', 'ahp') and e.get('rep') in reps:
            reps[e['rep']][ev].append(e)
        elif ev == 'repEnd' and e['id'] in reps:
            reps[e['id']]['end'] = e['ms']
            reps[e['id']]['sent'] = e['sent']
            reps[e['id']]['skipped'] = e['skipped']
            reps[e['id']]['rconErrors'] = e.get('rconErrors', 0)
    others = [e for e in bot if e['ev'] in ('kick', 'end', 'error', 'ticks_timeout')]

    # Server tick log, grouped by player, sorted by ms.
    tl = defaultdict(list)
    if tick:
        for e in tick:
            e['_idx'] = len(tl[e['p']])
            tl[e['p']].append(e)

    rows = []
    hits = []
    for rid in order:
        R = reps[rid]
        if 'end' not in R or R.get('rconErrors', 0) > 0:
            continue  # incomplete rep, or a rep where a reset/heal command failed
        # A knockback always has >= ~0.4 horizontal here; small velocity packets (landing resyncs) are not hits.
        allvel = [v for v in R['vel'] if any(v['raw'])]
        vel = [v for v in allvel if math.hypot(v['raw'][0], v['raw'][2]) / 8000 >= 0.2]
        nonhit = [v for v in allvel if v not in vel]
        pos = R['pos']
        posby = {p['vct']: p for p in pos}
        row = {'label': label, 'id': rid, 'beh': R['beh'], 'tim': R['tim'], 'r': R['r'], 'hits': len(vel), 'tp': len(R['tp']),
               'zeroVel': len(R['vel']) - len(allvel), 'nonHitVel': len(nonhit), 'nonHitVelRaw': [v['raw'] for v in nonhit], 'sent': R['sent'], 'vatk': len(R['vatk']), 'atp': len(R['atp'])}
        row['maxh'] = max((p['p'][1] for p in pos), default=GROUND_Y) - GROUND_Y
        if vel:
            first, last = vel[0]['vct'], vel[-1]['vct']
            land = next((p for p in pos if p['vct'] > last and p['og']), None)
            row['airtime'] = (land['vct'] - first) if land else float('nan')
            p0 = posby.get(first) or min(pos, key=lambda p: abs(p['vct'] - first))
            row['dist'] = math.hypot(land['p'][0] - p0['p'][0], land['p'][2] - p0['p'][2]) if land else float('nan')
        else:
            row['airtime'] = row['dist'] = float('nan')
        # Server side (Selenium ticklog): counter deltas within [start, end] for V and A.
        srv = {}
        kbs = []
        for who in (VICTIM, ATTACKER):
            lines = [e for e in tl.get(who, []) if R['start'] <= e['ms'] <= R['end']]
            cnt = Counter(e['ev'] for e in lines)
            srv[who] = cnt
            if who == VICTIM:
                kbs = [e for e in lines if e['ev'] == 'kb']
                vfall = [e for e in lines if e['ev'] in ('fallback', 'watchdog', 'tickend')]
        row['srv'] = bool(tick)
        row['vFallback'] = srv[VICTIM].get('fallback', 0)
        row['vMovement'] = srv[VICTIM].get('movement', 0)
        row['vTickEnd'] = srv[VICTIM].get('tickend', 0)
        row['vWatchdog'] = srv[VICTIM].get('watchdog', 0)
        row['aFallback'] = srv[ATTACKER].get('fallback', 0)
        row['aTickEnd'] = srv[ATTACKER].get('tickend', 0)
        row['aWatchdog'] = srv[ATTACKER].get('watchdog', 0)
        row['kbCount'] = len(kbs)
        atl = tl.get(ATTACKER, [])
        hps = R['hp']
        prev_t = None
        prev_vct = None
        vtl = tl.get(VICTIM, [])
        for i, v in enumerate(vel):
            pb = posby.get(v['vct'])
            h = {'label': label, 'beh': R['beh'], 'tim': R['tim'], 'rep': R['r'], 'ord': i + 1, 'vct': v['vct'], 'ms': v['ms'],
                 'vx': v['raw'][0] / 8000, 'vy': v['raw'][1] / 8000, 'vz': v['raw'][2] / 8000,
                 'clientOnGround': pb['og'] if pb else '', 'clientY': (pb['p'][1] - GROUND_Y) if pb else '',
                 'spacing': (v['vct'] - prev_vct) if prev_vct is not None else '',
                 'repFallback': row['vFallback'], 'srvTick': '', 'srvMotYBefore': '', 'srvOnGround': '', 'fbBetween': '', 'mvBetween': '',
                 'otherBetween': '', 'hSpeed': math.hypot(v['raw'][0], v['raw'][2]) / 8000, 'hpDelta': '', 'clientSprintHit': '',
                 'srvSprintExtra': '', 'srvASprint': '', 'srvVBlocking': '', 'srvVUsing': ''}
            # client-side estimate of the sprint extra: |v_new - v_pre/2| horizontally (~0.4 plain, ~0.9 sprint)
            if pb and 'v' in pb:
                ex = math.hypot(h['vx'] - pb['v'][0] / 2, h['vz'] - pb['v'][2] / 2)
                h['clientSprintHit'] = ex > 0.65
            # health delta: first health drop at or after this hit
            nxt = vel[i + 1]['vct'] if i + 1 < len(vel) else 10 ** 9
            drop = next((x for x in hps if v['vct'] <= x['vct'] < nxt and x['hp'] < x['prev']), None)
            if drop:
                h['hpDelta'] = round(drop['prev'] - drop['hp'], 3)
            if tick and i < len(kbs):
                k = kbs[i]
                h['srvTick'] = k['t']
                h['srvMotYBefore'] = k['before'][1]
                h['srvOnGround'] = k['og']
                h['srvSprintExtra'] = any(e['ev'] == 'kbx' and e['t'] == k['t'] for e in vtl[k['_idx'] + 1:k['_idx'] + 3])
                att = [e for e in atl if e['ev'] == 'attack' and e['t'] == k['t'] and e['ms'] <= k['ms']]
                if att:
                    h['srvASprint'] = att[-1]['aSprint']
                    h['srvVBlocking'] = att[-1].get('vBlocking', '')
                    h['srvVUsing'] = att[-1].get('vUsing', '')
                if prev_t is not None:
                    between = vtl[prev_t + 1:k['_idx']]  # file order: everything logged for V between the two hits
                    c = Counter(e['ev'] for e in between)
                    h['fbBetween'] = c.get('fallback', 0)
                    h['mvBetween'] = c.get('movement', 0)
                    h['otherBetween'] = c.get('tickend', 0) + c.get('watchdog', 0)
                prev_t = k['_idx']
            prev_vct = v['vct']
            hits.append(h)
        rows.append(row)
    return rows, hits, others


def cell_stats(rows, hits):
    st = {}
    st['n'] = len(rows)
    st['hits/rep'] = mean([r['hits'] for r in rows])
    st['hitdist'] = dict(sorted(Counter(r['hits'] for r in rows).items()))
    st['vy1'] = [h['vy'] for h in hits if h['ord'] == 1]
    st['vyA'] = [h['vy'] for h in hits if h['ord'] >= 2]
    st['maxh'] = [r['maxh'] for r in rows]
    st['air'] = [r['airtime'] for r in rows if not math.isnan(r['airtime'])]
    st['dist'] = [r['dist'] for r in rows if not math.isnan(r['dist'])]
    st['fb'] = mean([r['vFallback'] for r in rows]) if rows and rows[0]['srv'] else None
    st['fbdist'] = dict(sorted(Counter(r['vFallback'] for r in rows).items())) if rows and rows[0]['srv'] else None
    st['spacing'] = [h['spacing'] for h in hits if h['spacing'] != '']
    st['vyAir'] = [h['vy'] for h in hits if h['clientOnGround'] is False]
    st['hs'] = [h['hSpeed'] for h in hits]
    st['hsA'] = [h['hSpeed'] for h in hits if h['ord'] >= 2]
    st['hp'] = [h['hpDelta'] for h in hits if h['hpDelta'] != '']
    st['csprint'] = [h['clientSprintHit'] for h in hits if h['clientSprintHit'] != '']
    st['ssprint'] = [h['srvSprintExtra'] for h in hits if h['srvSprintExtra'] != '']
    st['sblock'] = [h['srvVBlocking'] for h in hits if h['srvVBlocking'] != '']
    st['sasprint'] = [h['srvASprint'] for h in hits if h['srvASprint'] != '']
    st['vatk'] = mean([r['vatk'] for r in rows])
    st['atp'] = sum(r['atp'] for r in rows)
    return st


def compare_rounded(ref, oth):
    """Supplementary: same test after rounding vy to 0.001 and heights to 0.01, which removes the 1/8000 velocity rounding difference
    (PandaSpigot truncates vy*8000, the Selenium/Via path rounds it)."""
    r = lambda v, d: [round(x, d) for x in v]
    return compare({**ref, 'vyA': r(ref['vyA'], 3), 'maxh': r(ref['maxh'], 2)}, {**oth, 'vyA': r(oth['vyA'], 3), 'maxh': r(oth['maxh'], 2)})


def compare(ref, oth):
    if not ref['n'] or not oth['n']:
        return float('nan'), float('nan'), float('nan'), float('nan'), 'n/a'
    dvy = mean(oth['vyA']) - mean(ref['vyA'])
    dh = mean(oth['maxh']) - mean(ref['maxh'])
    _, pvy = mann_whitney(ref['vyA'], oth['vyA'])
    _, ph = mann_whitney(ref['maxh'], oth['maxh'])
    if not ref['vyA'] or not oth['vyA']:
        # no airborne hits in this cell: only the max-height half of the criterion can be judged
        return dvy, dh, pvy, ph, ('PASS*' if abs(dh) <= 0.05 and not ph <= 0.01 else 'FAIL*')
    ok = abs(dvy) <= 0.01 and abs(dh) <= 0.05 and pvy > 0.01 and ph > 0.01
    return dvy, dh, pvy, ph, ('PASS' if ok else 'FAIL')


def main():
    args = sys.argv[1:]
    md_path = csv_path = None
    pairs = []
    i = 0
    while i < len(args):
        if args[i] == '--md':
            md_path = args[i + 1]; i += 2; continue
        if args[i] == '--csv':
            csv_path = args[i + 1]; i += 2; continue
        pairs.append(args[i].split('=', 1)); i += 1
    builds = []
    allhits = []
    for label, d in pairs:
        rows, hits, others = analyse_build(label, d)
        builds.append((label, rows, hits, others))
        allhits += hits
    out = []
    p = out.append
    BEH_ORDER = ['still/idle', 'still/forward', 'chase/idle', 'chase/forward', 'chase/idlesword', 'chase/block', 'chase/blockhit', 'wtap/idle']
    TIM_ORDER = ['regular', 'alt', 'gauss', 'gauss3', 'stall3', 'stall6']
    cells = sorted({(r['beh'], r['tim']) for _, rows, _, _ in builds for r in rows},
                   key=lambda c: (BEH_ORDER.index(c[0]) if c[0] in BEH_ORDER else 99, c[0],
                                  TIM_ORDER.index(c[1]) if c[1] in TIM_ORDER else 9))
    ref_label = builds[0][0]
    summary = []
    for beh, tim in cells:
        p(f'\n### {beh} / {tim}\n')
        p('| metric | ' + ' | '.join(b[0] for b in builds) + ' |')
        p('|---|' + '---|' * len(builds))
        stats = []
        for label, rows, hits, _ in builds:
            rr = [r for r in rows if r['beh'] == beh and r['tim'] == tim]
            hh = [h for h in hits if h['beh'] == beh and h['tim'] == tim]
            stats.append(cell_stats(rr, hh))
        line = lambda name, f: p(f'| {name} | ' + ' | '.join(f(s) for s in stats) + ' |')
        line('n reps', lambda s: str(s['n']))
        line('hits/rep (dist)', lambda s: f"{s['hits/rep']:.2f} {s['hitdist']}")
        line('hit spacing, client ticks (mean; dist)', lambda s: f"{mean(s['spacing']):.2f}; {dict(sorted(Counter(s['spacing']).items()))}")
        line('vy hit #1 mean', lambda s: f"{mean(s['vy1']):.4f}")
        line('vy hit #1 min/q1/med/q3/max', lambda s: quart(s['vy1']))
        line('vy hits #2+ mean (n)', lambda s: f"{mean(s['vyA']):.4f} ({len(s['vyA'])})")
        line('vy hits #2+ min/q1/med/q3/max', lambda s: quart(s['vyA']))
        line('vy of hits with V airborne client-side: mean (n); MWU p vs ref', lambda s: f"{mean(s['vyAir']):.4f} ({len(s['vyAir'])}); p = {mann_whitney(stats[0]['vyAir'], s['vyAir'])[1]:.3g}")
        line('max height mean (blocks)', lambda s: f"{mean(s['maxh']):.4f}")
        line('airtime mean (client ticks)', lambda s: f"{mean(s['air']):.2f}")
        line('horizontal distance mean', lambda s: f"{mean(s['dist']):.3f}")
        line('horizontal speed, all hits / hits #2+ (mean)', lambda s: f"{mean(s['hs']):.4f} / {mean(s['hsA']):.4f}")
        line('V health lost per accepted hit (mean; dist)', lambda s: f"{mean(s['hp']):.3f}; {dict(sorted(Counter(s['hp']).items()))}" if s['hp'] else 'n/a')
        line('sprint-extra hits: client estimate / server kbx', lambda s: (f"{sum(s['csprint'])}/{len(s['csprint'])}" if s['csprint'] else 'n/a') + ' / ' + (f"{sum(s['ssprint'])}/{len(s['ssprint'])}" if s['ssprint'] else 'n/a'))
        line('server: A isSprinting at accepted hits', lambda s: f"{sum(1 for x in s['sasprint'] if x is True)}/{len(s['sasprint'])}" if s['sasprint'] else 'n/a')
        line('server: V blocking at accepted hits', lambda s: f"{sum(1 for x in s['sblock'] if x is True)}/{len(s['sblock'])}" if s['sblock'] else 'n/a')
        line('V attacks sent/rep (blockhit); A teleports', lambda s: f"{s['vatk']:.1f}; {s['atp']}")
        line('V fallback ticks/rep (dist)', lambda s: 'n/a' if s['fb'] is None else f"{s['fb']:.2f} {s['fbdist']}")
        for k in range(1, len(builds)):
            dvy, dh, pvy, ph, ok = compare(stats[0], stats[k])
            p(f'\n{builds[k][0]} vs {ref_label}: d(vy #2+) = {dvy:+.4f} (MWU p = {pvy:.3g}), d(max height) = {dh:+.4f} (MWU p = {ph:.3g}) -> **{ok}**')
            _, _, rpvy, rph, rok = compare_rounded(stats[0], stats[k])
            p(f'  - supplementary, rounded (vy 0.001, h 0.01): p vy = {rpvy:.3g}, p h = {rph:.3g} -> {rok}')
            summary.append((beh, tim, builds[k][0], dvy, pvy, dh, ph, ok, rpvy, rph, rok))
            # restricted to reps with 0 V fallback ticks
            label, rows, hits, _ = builds[k]
            rr = [r for r in rows if r['beh'] == beh and r['tim'] == tim]
            if rr and rr[0]['srv']:
                zero = {r['r'] for r in rr if r['vFallback'] == 0}
                hh = [h for h in hits if h['beh'] == beh and h['tim'] == tim and h['rep'] in zero]
                s0 = cell_stats([r for r in rr if r['r'] in zero], hh)
                if s0['n'] and s0['vyA']:
                    dvy, dh, pvy, ph, ok = compare(stats[0], s0)
                    _, _, rpvy, rph, rok = compare_rounded(stats[0], s0)
                    p(f'  - restricted, rounded: p vy = {rpvy:.3g}, p h = {rph:.3g} -> {rok}')
                    p(f'  - restricted to {s0["n"]} reps with 0 V fallback ticks: vy #2+ mean {mean(s0["vyA"]):.4f}, max h {mean(s0["maxh"]):.4f};'
                      f' d(vy) = {dvy:+.4f} (p = {pvy:.3g}), d(h) = {dh:+.4f} (p = {ph:.3g}) -> {ok}')
                else:
                    p(f'  - restricted to reps with 0 V fallback ticks: {s0["n"]} reps')
    # Summary table
    p('\n### Pass/fail summary\n')
    p('PASS* / FAIL*: the cell has no hits #2+ (no airborne hits), judged on max height only.\n')
    p('| behaviour | timing | build | d vy #2+ | p vy | d max h | p h | result (brief criterion) | p vy / p h after rounding | result after rounding |')
    p('|---|---|---|---|---|---|---|---|---|---|')
    for beh, tim, lab, dvy, pvy, dh, ph, ok, rpvy, rph, rok in summary:
        p(f'| {beh} | {tim} | {lab} | {dvy:+.4f} | {pvy:.3g} | {dh:+.4f} | {ph:.3g} | **{ok}** | {rpvy:.3g} / {rph:.3g} | {rok} |')
    # Consolidated: every build vs the reference per cell, literal and rounded criteria side by side
    labels = [b[0] for b in builds[1:]]
    if len(labels) > 1:
        p('\n### Consolidated per cell (each build vs ' + ref_label + '; literal criterion / after rounding)\n')
        p('| cell | timing | ' + ' | '.join(f'{l}: d vy, d h' for l in labels) + ' | ' + ' | '.join(f'{l}: result' for l in labels) + ' |')
        p('|---|---|' + '---|' * (2 * len(labels)))
        by = {(b, t, l): (dvy, dh, ok, rok) for b, t, l, dvy, pvy, dh, ph, ok, rpvy, rph, rok in summary}
        for beh, tim in cells:
            vals = [by.get((beh, tim, l)) for l in labels]
            p(f'| {beh} | {tim} | ' + ' | '.join('n/a' if v is None else f'{v[0]:+.4f}, {v[1]:+.4f}' for v in vals) + ' | '
              + ' | '.join('n/a' if v is None else f'{v[2]} / {v[3]}' for v in vals) + ' |')
    # Within-server: blocking vs not blocking (same swords, same attacker mode)
    p('\n### Within-server: block / blockhit vs idlesword\n')
    p('| build | timing | variant | d vy #2+ | p vy | d max h | p h | d hp lost/hit | result vs idlesword |')
    p('|---|---|---|---|---|---|---|---|---|')
    for label, rows, hits, _ in builds:
        for tim in ('regular', 'gauss'):
            def st_of(beh):
                rr = [r for r in rows if r['beh'] == beh and r['tim'] == tim]
                hh = [h for h in hits if h['beh'] == beh and h['tim'] == tim]
                return cell_stats(rr, hh)
            base = st_of('chase/idlesword')
            if not base['n']:
                continue
            for var in ('chase/block', 'chase/blockhit'):
                o2 = st_of(var)
                if not o2['n']:
                    continue
                dvy, dh, pvy, ph, ok = compare(base, o2)
                p(f'| {label} | {tim} | {var} | {dvy:+.4f} | {pvy:.3g} | {dh:+.4f} | {ph:.3g} | {mean(o2["hp"]) - mean(base["hp"]):+.3f} | {ok} |')
    # Selenium internals
    for label, rows, hits, others in builds:
        if not rows or not rows[0]['srv']:
            continue
        p(f'\n### Server-side tick counts per rep, {label}\n')
        p('| behaviour | timing | V movement | V fallback | V tick-end | V watchdog | A fallback | A tick-end | A watchdog | kb lines = hits |')
        p('|---|---|---|---|---|---|---|---|---|---|')
        for beh, tim in cells:
            rr = [r for r in rows if r['beh'] == beh and r['tim'] == tim]
            if not rr:
                continue
            f = lambda k: f"{mean([r[k] for r in rr]):.2f} (max {max(r[k] for r in rr)}, total {sum(r[k] for r in rr)})"
            p(f"| {beh} | {tim} | {mean([r['vMovement'] for r in rr]):.1f} | {f('vFallback')} | {f('vTickEnd')} | {f('vWatchdog')} | {f('aFallback')} | {f('aTickEnd')} | {f('aWatchdog')} | {sum(r['kbCount'] == r['hits'] for r in rr)}/{len(rr)} |")
        # correlations
        hh = [h for h in hits if h['ord'] >= 2]
        p(f'\n#### Fallback ticks vs airborne vy, {label}\n')
        byrep = defaultdict(list)
        for h in hh:
            byrep[(h['beh'], h['tim'], h['rep'])].append(h['vy'])
        repfb = {(r['beh'], r['tim'], r['r']): r['vFallback'] for r in rows}
        xs = [repfb[k] for k in byrep]
        ys = [mean(v) for v in byrep.values()]
        p(f'- per rep (all cells, n = {len(xs)}): Spearman(fallback ticks, mean vy #2+) = {spearman(xs, ys):.3f}, Pearson = {pearson(xs, ys):.3f}')
        for beh, tim in cells:
            ks = [k for k in byrep if k[0] == beh and k[1] == tim]
            if ks:
                x = [repfb[k] for k in ks]; y = [mean(byrep[k]) for k in ks]
                p(f'  - {beh}/{tim}: Spearman = {spearman(x, y):.3f} (n = {len(ks)})')
        hb = [h for h in hh if h['fbBetween'] != '']
        if hb:
            x = [h['fbBetween'] for h in hb]; y = [h['vy'] for h in hb]
            p(f'- per hit (hits #2+, n = {len(hb)}): Spearman(V fallback ticks since previous hit, vy) = {spearman(x, y):.3f}')
            p('\n| V fallback ticks since previous hit | n hits | mean vy | mean server motY before | mean client spacing (ticks) | mean V player ticks since prev hit |')
            p('|---|---|---|---|---|---|')
            for k in sorted(set(x)):
                g = [h for h in hb if h['fbBetween'] == k]
                p(f"| {k} | {len(g)} | {mean([h['vy'] for h in g]):.4f} | {mean([h['srvMotYBefore'] for h in g]):.4f} | {mean([h['spacing'] for h in g]):.2f} | {mean([h['mvBetween'] + h['fbBetween'] + h['otherBetween'] for h in g]):.2f} |")
    # Anomalies
    p('\n### Anomalies\n')
    for label, rows, hits, others in builds:
        tps = sum(r['tp'] for r in rows)
        zv = sum(r['zeroVel'] for r in rows)
        mism = [r['id'] for r in rows if r['srv'] and r['kbCount'] != r['hits']]
        nh = Counter()
        for r in rows:
            nh[r['beh'] + '/' + r['tim']] += r['nonHitVel']
        p(f'- {label}: non-knockback velocity packets to V during reps (horizontal < 0.2, excluded from hits), per cell: {dict((k, v) for k, v in nh.items() if v)};'
          f' examples {[x for r in rows for x in r["nonHitVelRaw"]][:4]}')
        p(f'- {label}: {len(rows)} reps; teleports (position packets) during reps: {tps}; zero-velocity packets during reps: {zv};'
          f' kick/end/error/timeout events: {len(others)} {[o["ev"] + ":" + str(o.get("reason", o.get("msg", ""))) for o in others][:5]};'
          f' reps where kb lines != hits: {len(mism)} {mism[:5]}')
    text = '\n'.join(out)
    print(text)
    if md_path:
        with open(md_path, 'w') as f:
            f.write(text + '\n')
    if csv_path:
        cols = ['label', 'beh', 'tim', 'rep', 'ord', 'vct', 'ms', 'vx', 'vy', 'vz', 'hSpeed', 'clientOnGround', 'clientY', 'spacing', 'repFallback',
                'srvTick', 'srvMotYBefore', 'srvOnGround', 'fbBetween', 'mvBetween', 'otherBetween', 'hpDelta', 'clientSprintHit', 'srvSprintExtra',
                'srvASprint', 'srvVBlocking', 'srvVUsing']
        with open(csv_path, 'w') as f:
            f.write(','.join(cols) + '\n')
            for h in allhits:
                f.write(','.join(str(h[c]) for c in cols) + '\n')


if __name__ == '__main__':
    main()
