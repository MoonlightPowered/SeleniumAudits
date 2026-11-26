// Usage:
//   node run.js <pandaspigot|selenium> <label> sanity
//   node run.js <pandaspigot|selenium> <label> combo <reps> <behaviours> <timings> <aMode>
//     behaviours: idle | forward | idlesword | block | blockhit   (comma separated)
//     timings:    regular | alt | gauss | gauss3                   (comma separated, victim outbound delay)
//                 stall<N> = every 12 client ticks the victim goes silent for N client ticks: the packets of those N ticks
//                            are held and released together N*50 ms after the first of them (one burst), e.g. stall3, stall6
//     aMode:      still  = attacker never moves, START_SPRINTING + swing + attack every tick (as briefed)
//                 chase  = same, but the attacker holds forward + sprint towards the victim during the attack window
//                 wtap   = attacker holds forward + sprint, attacks every tick (swing + use_entity first), and after each
//                          accepted hit sends STOP_SPRINTING, then START_SPRINTING 2 client ticks later (no artificial sprint packet)
// Output: out/<label>/bot.<mode>.jsonl (bot-side records). On Selenium copy servers/selenium/ticklog.jsonl next to it.
import fs from 'node:fs';
import { Harness, sleep } from './lib/harness.js';

const [server, label, mode = 'combo', repsArg = '30', behArg = 'idle,forward', timArg = 'regular,alt,gauss,gauss3', aMode = 'still'] = process.argv.slice(2);
const outDir = `out/${label}`;
fs.mkdirSync(outDir, { recursive: true });
const h = new Harness(server, `${outDir}/bot.${mode}.jsonl`);

const A_POS = [0.5, 4, 0.5, 0, 0]; // facing +Z
const V_POS = [0.5, 4, 3.0, 180, 0]; // facing -Z (towards A), 2.5 blocks away
const SWORD_BEHAVIOURS = new Set(['idlesword', 'block', 'blockhit']);

function gauss() { // Box-Muller
  let u = 0; while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

function dist(a, b) { return a.entity.position.distanceTo(b.entity.position); }

function sprintPacket(a) { a._client.write('entity_action', { entityId: a.entity.id, actionId: 3, jumpBoost: 0 }); }

let rep = null; // current rep context

async function main() {
  await h.init();
  const A = await h.bot('Att');
  const V = await h.bot('Vic');
  for (const b of [A, V]) { await h.clog(`clear ${b.username}`); await h.clog(`armor ${b.username} none`); }
  if (server === 'selenium') h.log({ ev: 'profiles', A: await h.raw('selenium profile get Att'), V: await h.raw('selenium profile get Vic') });
  console.log('profiles', server === 'selenium' ? [await h.raw('selenium profile get Att'), await h.raw('selenium profile get Vic')] : 'n/a');

  V._client.on('entity_velocity', (p) => {
    if (p.entityId !== V.entity?.id) return;
    h.log({ ev: 'vel', rep: rep?.id ?? null, vct: V.ct, ms: Date.now(), pms: performance.now(), raw: [p.velocity.x, p.velocity.y, p.velocity.z] });
  });
  V._client.on('position', (p) => h.log({ ev: 'tp', rep: rep?.id ?? null, vct: V.ct, ms: Date.now(), p: [p.x, p.y, p.z] }));
  A._client.on('position', (p) => h.log({ ev: 'atp', rep: rep?.id ?? null, act: A.ct, ms: Date.now(), p: [p.x, p.y, p.z] }));
  V.on('physicsTick', () => {
    if (rep) {
      const e = V.entity;
      h.log({ ev: 'pos', rep: rep.id, vct: V.ct, ms: Date.now(), p: [e.position.x, e.position.y, e.position.z], v: [e.velocity.x, e.velocity.y, e.velocity.z], og: e.onGround, d: V.delayMs });
    }
  });
  A.on('physicsTick', () => {
    if (rep) {
      const e = A.entity;
      h.log({ ev: 'apos', rep: rep.id, act: A.ct, ms: Date.now(), p: [e.position.x, e.position.y, e.position.z], og: e.onGround });
    }
  });
  // Health tracking (sword cells heal after every damage so nobody dies; the delta is logged first).
  let vLastHp = 20;
  V.on('health', () => {
    if (rep) h.log({ ev: 'hp', rep: rep.id, vct: V.ct, ms: Date.now(), hp: V.health, prev: vLastHp });
    vLastHp = V.health;
    if (rep?.heal && V.health < 20) h.clog('set Vic health 20');
  });
  A.on('health', () => {
    if (rep) h.log({ ev: 'ahp', rep: rep.id, act: A.ct, ms: Date.now(), hp: A.health });
    if (rep?.heal && A.health < 20) h.clog('set Att health 20');
  });

  if (mode === 'sanity') {
    for (const sprint of [false, true, false, true, false, true]) {
      await h.reset(A, ...A_POS); await h.reset(V, ...V_POS);
      await h.ticks(V, 40);
      rep = { id: `sanity-${sprint ? 'sprint' : 'plain'}` };
      h.log({ ev: 'rep', id: rep.id, ms: Date.now(), vOg: V.entity.onGround, vY: V.entity.position.y });
      await new Promise((res) => A.once('physicsTick', res));
      if (sprint) sprintPacket(A);
      A.attack(h.entityOf(A, V), true);
      h.log({ ev: 'atk', rep: rep.id, act: A.ct, vct: V.ct, ms: Date.now(), dist: dist(A, V), sprint });
      await h.ticks(V, 30);
      rep = null;
    }
  } else {
    const reps = Number(repsArg);
    for (const beh of behArg.split(',')) {
      const sword = SWORD_BEHAVIOURS.has(beh);
      for (const b of [A, V]) {
        await h.clog(`clear ${b.username}`);
        if (sword) await h.clog(`item ${b.username} 0 wooden_sword`);
      }
      await h.ticks(V, 10);
      for (const tim of timArg.split(',')) {
        for (let r = 0; r < reps; r++) {
          await runRep(A, V, beh, tim, r, sword);
        }
        console.log(new Date().toISOString(), 'done', aMode, beh, tim, 'kicks', A.kicks.length + V.kicks.length);
      }
    }
  }
  await h.ticks(V, 10);
  await h.close();
  if (A.kicks.length || V.kicks.length) console.log('KICKS', A.kicks, V.kicks);
  process.exit(0); // the re-created physics intervals (shiftPhase) are not cleared by mineflayer on quit
}

async function runRep(A, V, beh, tim, r, sword) {
  // Fresh swords every rep: a wooden sword has 59 uses and a cell lands ~90 hits.
  if (sword) { await h.clog('item Att 0 wooden_sword'); await h.clog('item Vic 0 wooden_sword'); }
  await h.reset(A, ...A_POS);
  await h.reset(V, ...V_POS);
  await h.ticks(V, 5);
  // Random start phase: move each bot's client tick by a random 0-50 ms.
  const phaseA = Math.random() * 50;
  const phaseV = Math.random() * 50;
  await Promise.all([h.shiftPhase(A, phaseA), h.shiftPhase(V, phaseV)]);
  await h.ticks(V, 15);
  // Re-snap positions after the phase shift (catch-up ticks are harmless on the ground, but keep the start identical).
  await h.reset(A, ...A_POS);
  await h.reset(V, ...V_POS);
  await h.ticks(V, 20);

  const id = `${aMode}/${beh}/${tim}/${r}`;
  // Victim delay policy, chosen at the start of every client tick (physicsTick fires before the movement packet is written).
  let parity = 0;
  let holdUntil = 0;
  const delayFn = () => {
    if (tim === 'regular') V.delayMs = 0;
    else if (tim === 'alt') V.delayMs = (parity++ % 2) ? 40 : 0;
    else if (tim === 'gauss') V.delayMs = Math.abs(gauss() * 8);
    else if (tim === 'gauss3') V.delayMs = Math.abs(gauss() * 3);
    else if (tim.startsWith('stall')) {
      const n = Number(tim.slice(5));
      const k = parity++ % 12;
      if (k === 0) holdUntil = performance.now() + n * 50;
      V.delayMs = k < n ? Math.max(0, holdUntil - performance.now()) : 0;
    }
  };
  V.on('physicsTick', delayFn);
  await h.ticks(V, 10); // let the delay pattern (and ViaBackwards' tick-end mode) reach steady state
  rep = { id, heal: sword };
  const rconErrors0 = h.rconErrors ?? 0;
  h.log({ ev: 'rep', id, beh, tim, r, aMode, phaseA, phaseV, ms: Date.now(), vOg: V.entity.onGround, vY: V.entity.position.y, vHp: V.health });

  if (beh === 'forward') { V.setControlState('forward', true); V.setControlState('sprint', true); }
  if (aMode === 'chase' || aMode === 'wtap') { A.setControlState('forward', true); A.setControlState('sprint', true); }

  // Victim blocking / blockhitting (registered after delayFn so this tick's delay already applies).
  let vTick = 0;
  let vHits = 0;
  const blockFn = () => {
    if (beh === 'blockhit' && vTick % 4 === 0) {
      const e = h.entityOf(V, A);
      const d = dist(A, V);
      if (e && d < 5.0) {
        V.deactivateItem(); // player digging status 5
        V.attack(e, true); // swing + use_entity attack
        V.activateItem(); // block_place face 255 with the sword
        vHits++;
        h.log({ ev: 'vatk', rep: id, vct: V.ct, ms: Date.now(), dist: d });
      }
    }
    vTick++;
  };
  if (beh === 'block' || beh === 'blockhit') {
    V.activateItem();
    V.on('physicsTick', blockFn);
  }

  // W-tap state: after an accepted hit (A sees V's hurt status), STOP_SPRINTING next tick, START_SPRINTING 2 ticks later.
  let wtapStopAt = -1;
  let wtapStartAt = -1;
  const onStatus = (p) => {
    const ve = h.entityOf(A, V);
    if (ve && p.entityId === ve.id && p.entityStatus === 2 && rep?.id === id) {
      h.log({ ev: 'ahurt', rep: id, act: A.ct, ms: Date.now() });
      if (aMode === 'wtap' && wtapStopAt < 0 && wtapStartAt < 0) wtapStopAt = A.ct + 1;
    }
  };
  A._client.on('entity_status', onStatus);

  let sent = 0;
  let skipped = 0;
  await new Promise((res) => {
    let n = 0;
    // Hard deadline: if A stops ticking (disconnect), give up on the window after 3x its nominal length.
    const deadline = setTimeout(() => { A.removeListener('physicsTick', onTick); h.log({ ev: 'attackWindowTimeout', rep: id, n, ms: Date.now() }); res(); }, 45 * 50 * 3);
    const onTick = () => {
      if (n++ >= 45) { clearTimeout(deadline); A.removeListener('physicsTick', onTick); res(); return; }
      const e = h.entityOf(A, V);
      const d = dist(A, V);
      if (e && d < 5.0) {
        if (aMode !== 'wtap') sprintPacket(A);
        A.attack(e, true); // swing + use_entity (before this tick's entity_action / movement packets)
        sent++;
        h.log({ ev: 'atk', rep: id, act: A.ct, vct: V.ct, ms: Date.now(), dist: d });
      } else {
        skipped++;
      }
      if (aMode === 'wtap') {
        if (wtapStopAt >= 0 && A.ct >= wtapStopAt) {
          A.setControlState('sprint', false); // entity_action 4
          h.log({ ev: 'wtap', rep: id, act: A.ct, ms: Date.now(), action: 'stop' });
          wtapStopAt = -1;
          wtapStartAt = A.ct + 2;
        } else if (wtapStartAt >= 0 && A.ct >= wtapStartAt) {
          A.setControlState('sprint', true); // entity_action 3
          h.log({ ev: 'wtap', rep: id, act: A.ct, ms: Date.now(), action: 'start' });
          wtapStartAt = -1;
        }
      }
    };
    A.on('physicsTick', onTick);
  });
  A._client.removeListener('entity_status', onStatus);
  V.setControlState('forward', false);
  V.setControlState('sprint', false);
  A.setControlState('forward', false);
  A.setControlState('sprint', false);
  if (beh === 'block' || beh === 'blockhit') {
    V.removeListener('physicsTick', blockFn);
    V.deactivateItem();
  }
  // Wait until V has landed and stayed on the ground for 10 ticks (max 120 ticks).
  let og = 0;
  for (let i = 0; i < 120 && og < 10; i++) { await h.ticks(V, 1); og = V.entity.onGround ? og + 1 : 0; }
  rep = null;
  V.removeListener('physicsTick', delayFn);
  V.delayMs = 0;
  for (let i = 0; i < 200 && !V.queueEmpty(); i++) await sleep(10); // <= 2 s
  const rconErrors = (h.rconErrors ?? 0) - rconErrors0;
  h.log({ ev: 'repEnd', id, ms: Date.now(), sent, skipped, vHits, vHp: V.health, aHp: A.health, kicks: A.kicks.length + V.kicks.length, rconErrors, queueEmpty: V.queueEmpty() });
  if (sword) { await h.clog('set Vic health 20'); await h.clog('set Att health 20'); }
  if (V.health <= 0 || A.health <= 0 || V.kicks.length || A.kicks.length) throw new Error(`rep ${id}: a bot died or was kicked`);
}

main().catch(async (e) => { console.error(e); try { await h.close(); } catch {} process.exit(1); });
