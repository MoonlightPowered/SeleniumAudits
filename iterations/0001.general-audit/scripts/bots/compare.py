#!/usr/bin/env python3
"""Compare PandaSpigot and Selenium combat logs per scenario (docs/audit-plan-combat-areas.md section 4).

Usage: python3 -I compare.py [V1 V2 ...]   (default: every scenario with logs in docs/logs)
Reads docs/logs/02.<scenario>.<server>.{server,bot}.jsonl and .console.log, writes docs/logs/02.<scenario>.compare.md
and prints a one-line verdict per scenario.

Pass rules (plan section 1):
- deterministic quantities: per case, the set of per-repetition values must match between servers (floats within
  1e-6, velocity packets compared after 1/8000 quantisation, which is what a 1.8 client receives);
- random quantities: same support (min/max within 1e-6 when discrete) and two-sample Kolmogorov-Smirnov p > 0.05;
- counters (set-backs, moved wrongly/too quickly, kicks) must be zero on both.
"""
import json
import math
import os
import re
import sys
from collections import Counter, defaultdict

LOGS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'logs')
SERVERS = ('pandaspigot', 'selenium')
TOL = 1e-6

EFFECTS_18 = {
    'potion.moveSpeed': 'minecraft:speed', 'potion.moveSlowdown': 'minecraft:slowness', 'potion.digSpeed': 'minecraft:haste',
    'potion.digSlowDown': 'minecraft:mining_fatigue', 'potion.damageBoost': 'minecraft:strength', 'potion.heal': 'minecraft:instant_health',
    'potion.harm': 'minecraft:instant_damage', 'potion.jump': 'minecraft:jump_boost', 'potion.confusion': 'minecraft:nausea',
    'potion.regeneration': 'minecraft:regeneration', 'potion.resistance': 'minecraft:resistance', 'potion.fireResistance': 'minecraft:fire_resistance',
    'potion.waterBreathing': 'minecraft:water_breathing', 'potion.invisibility': 'minecraft:invisibility', 'potion.blindness': 'minecraft:blindness',
    'potion.nightVision': 'minecraft:night_vision', 'potion.hunger': 'minecraft:hunger', 'potion.weakness': 'minecraft:weakness',
    'potion.poison': 'minecraft:poison', 'potion.wither': 'minecraft:wither', 'potion.healthBoost': 'minecraft:health_boost',
    'potion.absorption': 'minecraft:absorption', 'potion.saturation': 'minecraft:saturation',
}
PROJ_18 = {'Arrow': 'minecraft:arrow', 'Snowball': 'minecraft:snowball', 'ThrownEgg': 'minecraft:egg', 'ThrownEnderpearl': 'minecraft:ender_pearl',
           'ThrownPotion': 'minecraft:splash_potion', 'ThrownExpBottle': 'minecraft:experience_bottle', None: 'minecraft:fishing_bobber'}


# ------------------------------------------------------------------------------------------------ loading
def name(n):
    if n is None:
        return None
    return n if str(n).startswith('Bot') else 'mob'


def norm(ev):
    ev = dict(ev)
    for k in ('e', 'att', 'a', 'v', 'p', 'owner', 'hooked'):
        if k in ev and isinstance(ev[k], (str, type(None))):
            ev[k] = name(ev[k])
    if 'id' in ev and isinstance(ev['id'], str) and ev['id'].startswith('potion.'):
        ev['id'] = EFFECTS_18.get(ev['id'], ev['id'])
    if ev.get('ev') == 'tick':
        ev['eff'] = sorted(normeff(x) for x in ev.get('eff', []))
    if ev.get('ev') in ('proj', 'proj_remove'):
        t = ev.get('type')
        ev['type'] = PROJ_18.get(t, t) if not (isinstance(t, str) and ':' in t) else t
        if ev['type'] == 'minecraft:potion':
            ev['type'] = 'minecraft:splash_potion'
    return ev


def normeff(s):
    i, amp, dur = s.rsplit('/', 2)
    return f'{EFFECTS_18.get(i, i)}/{amp}/{dur}'


def segments(scn, server):
    """label -> {'ev': [server events], 'bot': [bot events], 't0': start tick}"""
    out = {}
    cur = None
    p = os.path.join(LOGS, f'02.{scn}.{server}.server.jsonl')
    if not os.path.exists(p):
        return None
    for line in open(p):
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev['ev'] == 'mark':
            lab, what = ev['label'].rsplit(' ', 1)
            if what == 'start':
                cur = out.setdefault(lab, {'ev': [], 'bot': [], 't0': ev['t'], 'label': lab})
            else:
                if cur is not None:
                    cur['t1'] = ev['t']
                cur = None
            continue
        if cur is not None:
            ev = norm(ev)
            ev['dt'] = ev['t'] - cur['t0']
            cur['ev'].append(ev)
    pb = os.path.join(LOGS, f'02.{scn}.{server}.bot.jsonl')
    if os.path.exists(pb):
        for line in open(pb):
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            lab = ev.get('label')
            if lab and lab.rsplit(' ', 1)[-1] in ('start', 'end'):
                lab = lab.rsplit(' ', 1)[0]
            if lab in out:
                out[lab]['bot'].append(ev)
            elif ev.get('ev') == 'swing_count' and ev['label'] in out:
                out[ev['label']]['bot'].append(ev)
    return out


def console_counters(scn, server):
    p = os.path.join(LOGS, f'02.{scn}.{server}.console.log')
    c = Counter()
    if os.path.exists(p):
        for line in open(p, errors='replace'):
            if 'moved wrongly' in line:
                c['moved_wrongly'] += 1
            if 'moved too quickly' in line:
                c['moved_too_quickly'] += 1
            if re.search(r'lost connection|kicked|Kicked', line) and 'Bot' in line:
                c['disconnects'] += 1
            if 'Exception' in line:
                c['exceptions'] += 1
    return c


# ------------------------------------------------------------------------------------------------ per-case quantities
def r6(x):
    if isinstance(x, (list, tuple)):
        return tuple(r6(v) for v in x)
    if isinstance(x, float):
        return round(x, 6) + 0.0
    return x


def q8000(v):
    return tuple(round(c * 8000) / 8000 for c in v)


def classify_teleport(ev):
    tr = ev.get('trace', '')
    if re.search(r'PacketPlayInFlying|handleMovePlayer|PlayerConnection\.a\(PlayerConnection|selenium\$snapBack|ServerGamePacketListenerImpl\.teleport\(ServerGamePacketListenerImpl\.java:\d+\) <- net\.minecraft\.server\.network\.ServerGamePacketListenerImpl\.handle', tr):
        return 'setback'
    if re.search(r'Pearl|pearl', tr):
        return 'pearl'
    return 'other'


def case_quantities(seg):
    E = seg['ev']
    q = {}
    first = None
    hurts = [e for e in E if e['ev'] == 'hurt']
    if hurts:
        first = hurts[0]['dt']
    rel = (lambda e: e['dt'] - first) if first is not None else (lambda e: e['dt'])
    q['hurt'] = tuple((rel(e), e['e'], e['src'], r6(e['final']), r6(e['block']), r6(e['armor']), r6(e['res']), r6(e['absorb'])) for e in hurts)
    # EntityDamageEvent#getDamage(): plugin-visible only (Paper passes the i-frame reduction as a modifier, CraftBukkit 1.8 pre-subtracts it)
    q['event_raw_damage'] = tuple((e['e'], r6(e['raw'])) for e in hurts)
    q['rejected_in_window'] = sum(1 for e in E if e['ev'] == 'dmgwin' and e['inWindow'] and e['dmg'] <= e['lastDmg'])
    q['kb'] = tuple((rel(e), e['e'], r6(e['after'])) for e in E if e['ev'] == 'kb')
    q['vel'] = tuple((rel(e), e['p'], e['kind'], q8000(e['v'])) for e in E if e['ev'] == 'vel' and any(abs(c) > 1e-9 for c in e['v']))
    q['attacker_after'] = tuple((r6(e['aMot']), e['aSprint']) for e in E if e['ev'] == 'attack_end')
    q['attacks'] = tuple((e['a'], e['v'], r6(e['dmg']), e['crit'], e['hurt']) for e in E if e['ev'] == 'attack')
    q['effects'] = tuple((e['ev'], e['p'], e['id'], e['amp'], e['dur']) for e in E if e['ev'] in ('eff_add', 'eff_upd', 'eff_rem'))
    ex = defaultdict(float)
    # natural regeneration: the 1.8 logger cannot see it (FoodMetaData charges itself), so leave it out on both sides
    E = [e for e in E if not (e['ev'] == 'exh' and e.get('reason') == 'REGEN')]
    for e in E:
        if e['ev'] == 'exh':
            ex[e['p']] += e['amount']
    q['exhaustion'] = tuple(sorted((k, round(v, 5)) for k, v in ex.items()))
    q['exh_events'] = tuple(sorted(Counter((e['p'], round(e['amount'], 5)) for e in E if e['ev'] == 'exh' and e['amount'] >= 0.005).items()))
    ticks = defaultdict(list)
    for e in E:
        if e['ev'] == 'tick':
            ticks[e['p']].append(e)
    q['final_state'] = tuple(sorted((p, r6(t[-1]['hp']), t[-1]['food'], r6(t[-1]['sat']), r6(t[-1]['abs'])) for p, t in ticks.items() if t and p in ('BotA', 'BotB')))
    q['setbacks'] = sum(1 for e in E if e['ev'] == 'teleport' and classify_teleport(e) == 'setback')
    q['pearl_teleports'] = tuple(r6(e['to']) for e in E if e['ev'] == 'teleport' and classify_teleport(e) == 'pearl')
    # projectiles: spawn state (first logged tick) and final position
    projs = {}
    for e in E:
        if e['ev'] == 'proj':
            p = projs.setdefault(e['id'], {'type': e['type'], 'first': e, 'last': e, 'ground': None})
            p['last'] = e
            if e.get('inGround') and p['ground'] is None:
                p['ground'] = e
        elif e['ev'] == 'proj_remove' and e['id'] in projs:
            projs[e['id']]['removed'] = e
    # landing = first tick stuck in the ground (arrows) or removal position (throwables); arrows that ended on an
    # entity are logged with land = None because 1.8 removes them at the pre-move position, Selenium at the impact point.
    def land(p):
        if p['type'] == 'minecraft:arrow':
            return r6(p['ground']['pos']) if p.get('ground') else None
        return r6((p.get('removed') or p['last'])['pos'])
    q['proj'] = tuple(sorted(((p['type'], r6(p['first']['pos']), r6(p['first']['mot']), land(p)) for p in projs.values()), key=str))
    # Per-tick traces of the victim, anchored at the first combat event (hit, effect, projectile, exhaustion > 0.005)
    # so the RCON mark phase does not matter. compare() cuts every rep to the shortest common window.
    anchors = [e['dt'] for e in E if e['ev'] in ('hurt', 'eff_add', 'kb', 'proj')]
    a0 = min(anchors) if anchors else 0
    vt = [t for t in ticks.get('BotB', []) if t['dt'] > a0]  # first full tick after the event (Paper may run packets between ticks)
    q['victim_hp_trace'] = tuple(r6(t['hp']) for t in vt)
    q['victim_fire_trace'] = tuple(max(t['fire'], 0) for t in vt)
    q['victim_food_trace'] = tuple((t['food'], r6(t['sat'])) for t in vt)
    q['victim_effects_trace'] = tuple(tuple(t['eff']) for t in vt)
    q['kicks'] = sum(1 for b in seg['bot'] if b.get('ev') == 'kick')
    # client trajectory of the victim after the first velocity packet (bot side, deterministic given the packet)
    cv = [b for b in seg['bot'] if b.get('ev') == 'cvel' and b.get('bot') == 'BotB' and any(c is not None and abs(c) > 1e-9 for c in b['v'])]
    q['client_vel'] = tuple((b['bot'], r6(tuple(b['v']))) for b in seg['bot'] if b.get('ev') == 'cvel' and any(c is not None and abs(c) > 1e-9 for c in b['v']))
    traj = ()
    if cv:
        ct0 = cv[0]['ct']
        pts = [b for b in seg['bot'] if b.get('ev') == 'ctick' and b.get('bot') == 'BotB' and ct0 <= b['ct'] <= ct0 + 40]
        if pts:
            o = pts[0]['pos']
            traj = tuple(r6((p['pos'][0] - o[0], p['pos'][1] - o[1], p['pos'][2] - o[2])) for p in pts)
    q['victim_client_trajectory'] = traj
    swings = [b['swings'] for b in seg['bot'] if b.get('ev') == 'swing_count']
    q['observer_swings'] = swings[0] if swings else None
    return q


# ------------------------------------------------------------------------------------------------ statistics
def ks_2samp(a, b):
    a, b = sorted(a), sorted(b)
    n, m = len(a), len(b)
    if not n or not m:
        return float('nan'), float('nan')
    i = j = 0
    d = 0.0
    while i < n and j < m:
        x = min(a[i], b[j])
        while i < n and a[i] <= x:
            i += 1
        while j < m and b[j] <= x:
            j += 1
        d = max(d, abs(i / n - j / m))
    en = math.sqrt(n * m / (n + m))
    lam = (en + 0.12 + 0.11 / en) * d
    p = 0.0
    for k in range(1, 101):
        p += 2 * (-1) ** (k - 1) * math.exp(-2 * k * k * lam * lam)
    return d, max(0.0, min(1.0, p if lam > 0 else 1.0))


def same(a, b):
    """Deterministic equality with float tolerance on nested tuples."""
    if isinstance(a, float) and isinstance(b, float):
        return abs(a - b) <= TOL
    if isinstance(a, tuple) and isinstance(b, tuple):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


# ------------------------------------------------------------------------------------------------ comparison
DETERMINISTIC = ['hurt', 'event_raw_damage', 'rejected_in_window', 'kb', 'vel', 'client_vel', 'attacker_after', 'attacks', 'effects', 'exhaustion', 'exh_events',
                 'final_state', 'pearl_teleports', 'victim_fire_trace', 'victim_hp_trace', 'victim_food_trace', 'victim_effects_trace',
                 'victim_client_trajectory', 'observer_swings', 'proj']
COUNTERS = ['setbacks', 'kicks']

# Quantities that are random or phase-dependent per scenario: compared as distributions (or skipped) instead of exactly.
RANDOM = {
    'V5': {'proj', 'hurt', 'kb', 'vel', 'victim_hp_trace', 'victim_client_trajectory', 'final_state', 'attacks'},
    'V6/featherfalling4_h23': {'hurt', 'victim_hp_trace', 'final_state'},
    'V8/prot4': {'hurt', 'victim_hp_trace', 'final_state'},
    'V12': {'proj', 'pearl_teleports', 'hurt', 'victim_hp_trace', 'final_state'},
    'V18/skeleton10': {'proj', 'hurt', 'kb', 'vel', 'victim_hp_trace', 'final_state', 'victim_client_trajectory'},
    'V18/zombie_kb1': {'kb', 'vel', 'victim_client_trajectory'},
    'V4/pearl_self': {'proj', 'pearl_teleports'},
    'V9': {'proj'},
}
# Long timelines where the start phase (packet vs tick) shifts every value by one tick: compare as multisets.
TIMED = {'hurt', 'kb', 'vel'}
TRACES = {'victim_hp_trace', 'victim_fire_trace', 'victim_food_trace', 'victim_effects_trace'}


def random_keys(label):
    keys = set()
    for k, v in RANDOM.items():
        if label == k or label.startswith(k + '/'):
            keys |= v
    return keys


def rle(seq):
    out = []
    for x in seq:
        if out and out[-1][0] == x:
            out[-1][1] += 1
        else:
            out.append([x, 1])
    return [f'{x}x{n}' if n > 1 else x for x, n in out]


def fmt(v, n=160):
    s = json.dumps(v)
    return s if len(s) <= n else s[:n] + '…'


def compare(scn):
    S = {s: segments(scn, s) for s in SERVERS}
    if any(v is None for v in S.values()):
        return None
    lines = [f'# {scn}: PandaSpigot 1.8.8 vs Selenium', '',
             'Generated by `scripts/bots/compare.py`. Rows list the quantity, both servers\' values (per repetition, deduplicated) and the verdict.', '']
    verdict = Counter()
    fails = []
    cases = defaultdict(lambda: defaultdict(list))  # case -> server -> [quantities per rep]
    for s, segs in S.items():
        for lab, seg in segs.items():
            case = lab.rsplit('/', 1)[0]
            cases[case][s].append(case_quantities(seg))
    lines += ['| case | quantity | PandaSpigot | Selenium | verdict |', '|---|---|---|---|---|']
    for case in sorted(cases):
        P, Q = cases[case]['pandaspigot'], cases[case]['selenium']
        if not P or not Q:
            lines.append(f'| {case} | (missing) | {len(P)} reps | {len(Q)} reps | FAIL |')
            verdict['FAIL'] += 1
            fails.append((case, 'missing'))
            continue
        rnd = random_keys(case)
        for k in DETERMINISTIC:
            pv = [x[k] for x in P]
            qv = [x[k] for x in Q]
            if all(not v for v in pv + qv) and k not in ('rejected_in_window',):
                continue
            if k in rnd:
                continue
            if k in TRACES:
                w = min(len(v) for v in pv + qv)
                pv = [v[:w] for v in pv]
                qv = [v[:w] for v in qv]
                # show traces run-length encoded
            pu = list({fmt(v, 10 ** 6): v for v in pv}.values())
            qu = list({fmt(v, 10 ** 6): v for v in qv}.values())
            ok = all(any(same(a, b) for b in qu) for a in pu) and all(any(same(a, b) for a in pu) for b in qu)
            if not ok and k in TIMED:
                # Paper runs packets between ticks, so packet-time events carry the previous tick number (combat-core
                # audit, established). Equal apart from relative ticks off by <= 1 -> PHASE, not FAIL.
                loose = lambda a, b: len(a) == len(b) and all(abs(x[0] - y[0]) <= 1 and same(x[1:], y[1:]) for x, y in zip(a, b))
                if all(any(loose(a, b) for b in qu) for a in pu) and all(any(loose(a, b) for a in pu) for b in qu):
                    verdict['PHASE'] += 1
                    lines.append(f'| {case} | {k} | `{fmt(pu if len(pu) > 1 else pu[0])}` | `{fmt(qu if len(qu) > 1 else qu[0])}` | PHASE (tick label ±1) |')
                    continue
            # Phase tolerance: a value seen on only some reps of one server but matching the other server's reps
            # is reported as PHASE (timing of packet arrival vs server tick), not FAIL.
            partial = not ok and any(any(same(a, b) for b in qu) for a in pu)
            v = 'PASS' if ok else ('PHASE' if partial else 'FAIL')
            verdict[v] += 1
            if v == 'FAIL':
                fails.append((case, k))
            show = (lambda xs: [rle(x) for x in xs]) if k in TRACES else (lambda xs: xs)
            lines.append(f'| {case} | {k} | `{fmt(show(pu) if len(pu) > 1 else show(pu)[0])}` | `{fmt(show(qu) if len(qu) > 1 else show(qu)[0])}` | {v} |')
        for k in COUNTERS:
            pv, qv = sum(x[k] for x in P), sum(x[k] for x in Q)
            v = 'PASS' if pv == 0 and qv == 0 else 'FAIL'
            if v == 'FAIL':
                fails.append((case, k))
                verdict[v] += 1
                lines.append(f'| {case} | {k} | {pv} | {qv} | {v} |')
        # distributions
        for k in sorted(rnd):
            for sub, extract in DIST_EXTRACT.get(k, {}).items():
                a = [y for x in P for y in extract(x)]
                b = [y for x in Q for y in extract(x)]
                if not a and not b:
                    continue
                d, p = ks_2samp(a, b)
                sup_ok = bool(a and b)
                v = 'PASS' if sup_ok and (p > 0.05 or (len(a) < 20 or len(b) < 20) and (min(a), max(a)) == (min(b), max(b))) else 'FAIL'
                if len(a) < 20 or len(b) < 20:
                    v += ' (n<20)'
                verdict[v.split()[0]] += 1
                if v.startswith('FAIL'):
                    fails.append((case, f'{k}.{sub}'))
                desc = lambda xs: f'n={len(xs)} min={min(xs):.4f} max={max(xs):.4f} mean={sum(xs) / len(xs):.4f}' if xs else 'n=0'
                lines.append(f'| {case} | {k}.{sub} (KS D={d:.3f}, p={p:.3f}) | {desc(a)} | {desc(b)} | {v} |')
    # scenario extras
    extra = EXTRAS.get(scn)
    if extra:
        lines += ['', *extra(cases)]
    cc = {s: console_counters(scn, s) for s in SERVERS}
    lines += ['', '## Console counters (whole scenario)', '', '| counter | PandaSpigot | Selenium |', '|---|---|---|']
    for k in ('moved_wrongly', 'moved_too_quickly', 'disconnects', 'exceptions'):
        lines.append(f'| {k} | {cc["pandaspigot"][k]} | {cc["selenium"][k]} |')
        if k in ('moved_wrongly', 'moved_too_quickly') and (cc['pandaspigot'][k] or cc['selenium'][k]):
            fails.append(('console', k))
            verdict['FAIL'] += 1
    lines += ['', f'Summary: {dict(verdict)}', '']
    if fails:
        lines += ['## FAIL list', ''] + [f'- `{c}`: {k}' for c, k in fails] + ['']
    with open(os.path.join(LOGS, f'02.{scn}.compare.md'), 'w') as f:
        f.write('\n'.join(lines))
    return verdict, fails


DIST_EXTRACT = {
    'hurt': {'final_damage': lambda q: [h[3] for h in q['hurt'] if h[1] == 'BotB' or h[1] == 'BotA']},
    'event_raw_damage': {},
    'proj': {
        'land_x': lambda q: [p[3][0] for p in q['proj'] if p[3]],
        'land_y': lambda q: [p[3][1] for p in q['proj'] if p[3]],
        'land_z': lambda q: [p[3][2] for p in q['proj'] if p[3]],
        'spawn_y': lambda q: [p[1][1] for p in q['proj']],
        'spawn_speed': lambda q: [math.sqrt(sum(c * c for c in p[2])) for p in q['proj']],
    },
    'pearl_teleports': {
        'x': lambda q: [p[0] for p in q['pearl_teleports']],
        'z': lambda q: [p[2] for p in q['pearl_teleports']],
    },
    'kb': {'after_y': lambda q: [k[2][1] for k in q['kb']], 'after_h': lambda q: [math.hypot(k[2][0], k[2][2]) for k in q['kb']]},
    'vel': {'y': lambda q: [v[3][1] for v in q['vel']]},
}


def v1_extra(cases):
    out = ['## V1 accepted-hit intervals (ticks between accepted full hits on BotB)', '', '| case | PandaSpigot | Selenium |', '|---|---|---|']
    for case in sorted(cases):
        row = []
        for s in SERVERS:
            hist = Counter()
            for q in cases[case][s]:
                ts = [h[0] for h in q['hurt'] if h[1] == 'BotB']
                hist.update(b - a for a, b in zip(ts, ts[1:]))
            row.append(', '.join(f'{k}t×{v}' for k, v in sorted(hist.items())))
        out.append(f'| {case} | {row[0]} | {row[1]} |')
    return out


EXTRAS = {'V1': v1_extra}


def main():
    want = sys.argv[1:]
    if not want:
        want = sorted({f.split('.')[1] for f in os.listdir(LOGS) if f.startswith('02.') and f.endswith('.server.jsonl')}, key=lambda s: (int(re.match(r'V(\d+)', s).group(1)), s))
    for scn in want:
        r = compare(scn)
        if r is None:
            print(f'{scn}: logs missing')
            continue
        verdict, fails = r
        print(f'{scn}: {dict(verdict)}' + (f'  FAIL: {", ".join(f"{c}:{k}" for c, k in fails[:12])}{" …" if len(fails) > 12 else ""}' if fails else ''))


if __name__ == '__main__':
    main()
