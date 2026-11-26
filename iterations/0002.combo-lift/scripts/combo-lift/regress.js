// Functional regression checks for the player tick change (run against Selenium; reads servers/selenium/ticklog.jsonl).
// Usage: node regress.js <label> [timer|movement]
//   timer    (default) ViaBackwards emulates a 1.8 client's tick ends on a timer (stock): a silent 1.8 bot keeps being ticked
//   movement ViaBackwards ends a 1.8 client's ticks with its movement packets (ViaBackwards-Selenium repository): a silent 1.8 bot gets
//            no player ticks until the server's 20 server tick watchdog, then one per server tick
//   T1 1.8 bot drops all its movement packets for 1.5 s on the ground: still takes damage + knockback, i-frames expire.
//   T2 1.8 bot holds ALL outgoing packets for 3 s while in the air: what ticks it, does it fall server-side.
//   T3 modern-protocol bot (Mineflayer 1.21.11, never sends CLIENT_TICK_END): ticks while idle; physics paused 3 s in the air.
//   T4 death and respawn for the 1.8 bot and the modern bot.
import fs from 'node:fs';
import mineflayer from 'mineflayer';
import { Harness, sleep } from './lib/harness.js';

const label = process.argv[2] ?? 'regress';
const expect = process.argv[3] ?? 'timer';
fs.mkdirSync(`out/${label}`, { recursive: true });
const h = new Harness('selenium', `out/${label}/bot.regress.jsonl`);
const TICKLOG = 'servers/selenium/ticklog.jsonl';
const results = [];
const res = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(detail)}`); };

function ticklogSince(ms, who) {
  return fs.readFileSync(TICKLOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.ms >= ms && (!who || e.p === who));
}
const count = (lines, ev) => lines.filter((e) => e.ev === ev).length;
async function serverVelY(name) {
  const r = await h.clog(`near ${name} 0.1`); // "... | vel=x,y,z"
  const m = r.match(/vel=([-\d.E]+),([-\d.E]+),([-\d.E]+)/);
  return m ? Number(m[2]) : NaN;
}
async function serverY(name) {
  const r = await h.clog(`state ${name}`); // "OK x y z hp=.. food=.."
  const parts = r.replace(/^OK /, '').split(' ');
  return { y: Number(parts[1]), hp: parts[3] };
}

async function main() {
  await h.init();
  const A = await h.bot('RAtt');
  const V = await h.bot('RVic');
  for (const b of [A, V]) { await h.clog(`clear ${b.username}`); await h.clog(`armor ${b.username} none`); }
  const vel = [];
  V._client.on('entity_velocity', (p) => { if (p.entityId === V.entity?.id) vel.push({ ms: Date.now(), raw: [p.velocity.x, p.velocity.y, p.velocity.z] }); });

  // ---- T1: no movement packets for 1.5 s, two hits 0.75 s apart.
  await h.reset(A, 40.5, 4, 40.5, 0, 0); await h.reset(V, 40.5, 4, 43.0, 180, 0);
  await h.ticks(V, 30);
  const orig = V._client.write;
  const dropMove = (name, params) => { if (['flying', 'position', 'look', 'position_look'].includes(name)) return; orig(name, params); };
  const t1 = Date.now();
  V._client.write = dropMove;
  await sleep(300);
  const hp0 = V.health;
  const e = h.entityOf(A, V);
  A.attack(e, true);
  await sleep(750);
  A.attack(e, true);
  await sleep(450);
  V._client.write = orig;
  await sleep(300);
  const lines1 = ticklogSince(t1, 'RVic');
  const v1 = vel.filter((x) => x.ms >= t1 && Math.hypot(x.raw[0], x.raw[2]) > 1000);
  const kb1 = count(lines1, 'kb');
  res('T1 1.8 bot without movement packets for 1.5 s takes both hits (damage + knockback), i-frames expire', kb1 === 2 && v1.length === 2 && V.health <= hp0 - 2,
    { kbLines: kb1, velocityPackets: v1.length, hpBefore: hp0, hpAfter: V.health, playerTicks: { movement: count(lines1, 'movement'), tickend: count(lines1, 'tickend'), watchdog: count(lines1, 'watchdog') } });

  // ---- T2: hold every outgoing packet for 3 s while in the air (client physics keeps running locally).
  await h.reset(V, 40.5, 4, 43.0, 180, 0); await h.ticks(V, 20);
  await h.clog('tp RVic 40.5 14 43.0 180 0');
  await h.ticks(V, 2);
  const t2 = Date.now();
  V.delayMs = 3000;
  const ys = [];
  const vys = [];
  for (let i = 0; i < 6; i++) { await sleep(500); ys.push((await serverY('RVic')).y); vys.push(await serverVelY('RVic')); }
  V.delayMs = 0;
  await sleep(1500);
  const lines2 = ticklogSince(t2, 'RVic').filter((x) => x.ms <= t2 + 3000);
  const detail2 = { serverYEvery500ms: ys, serverMotYEvery500ms: vys, playerTicksDuringSilence: { movement: count(lines2, 'movement'), tickend: count(lines2, 'tickend'), watchdog: count(lines2, 'watchdog') },
    firstWatchdogAfterMs: (lines2.find((x) => x.ev === 'watchdog')?.ms ?? NaN) - t2, kicks: V.kicks };
  if (expect === 'movement') {
    res('T2 1.8 bot sending nothing for 3 s in the air: no tick-end ticks, watchdog ticks start after ~20 server ticks (30-45 in 3 s), server-side motY integrates gravity',
      count(lines2, 'tickend') <= 1 && count(lines2, 'watchdog') >= 30 && count(lines2, 'watchdog') <= 45 && detail2.firstWatchdogAfterMs >= 900 && vys[vys.length - 1] < -1, detail2);
  } else {
    res('T2 1.8 bot sending nothing for 3 s in the air: server keeps ticking it (player ticks >= 50 in 3 s, server-side motY integrates gravity). Position is client-authoritative in 26.x, the server never moves it',
      count(lines2, 'tickend') + count(lines2, 'watchdog') + count(lines2, 'movement') >= 50 && vys[vys.length - 1] < -1, detail2);
  }

  // ---- T4a: death and respawn (1.8 bot).
  let died = false; let respawned = false;
  V.once('death', () => { died = true; });
  V.once('spawn', () => { respawned = true; });
  await h.raw('kill RVic');
  for (let i = 0; i < 60 && !(died && respawned); i++) await sleep(100);
  await sleep(1500);
  const st = await h.clog('state RVic');
  res('T4a 1.8 bot death + respawn', died && respawned && V.health === 20, { died, respawned, healthAfter: V.health, state: st, kicks: V.kicks });

  // ---- T3: modern-protocol bot (no CLIENT_TICK_END).
  const M = mineflayer.createBot({ host: '127.0.0.1', port: 25566, username: 'RMod', version: '1.21.11', auth: 'offline', checkTimeoutInterval: 120000 });
  M.kicks = [];
  M.on('kicked', (r) => M.kicks.push(JSON.stringify(r)));
  // Mineflayer does not send CLIENT_TICK_END; a 26.x server kicks a client whose position packets are never followed by one
  // (receivedPositionThisTick is only reset by the tick end), so emulate the vanilla client: one tick_end after every physics tick.
  M.sendTickEnd = true;
  // Written synchronously at the start of each physics tick, i.e. between the previous tick's movement packet and this one's,
  // so mineflayer's catch-up ticks still get exactly one tick_end between movement packets.
  let mTicked = false;
  M.on('physicsTick', () => { if (M.sendTickEnd && mTicked) { try { M._client.write('tick_end', {}); } catch {} } mTicked = true; });
  await new Promise((r, j) => { M.once('spawn', r); M.once('end', (x) => j(new Error('modern bot ended ' + x))); setTimeout(() => j(new Error('modern bot spawn timeout')), 20000); });
  await sleep(1500);
  await h.clog('reset RMod 44.5 4 40.5 0 0');
  await sleep(2000);
  const t3 = Date.now();
  await sleep(5000);
  const l3 = ticklogSince(t3, 'RMod').filter((x) => x.ms <= t3 + 5000);
  const ticksIdle = count(l3, 'movement') + count(l3, 'tickend') + count(l3, 'watchdog');
  res('T3a modern bot (sends tick_end, movement only when moving), idle on the ground 5 s: ~1 player tick per client tick', ticksIdle >= 90 && ticksIdle <= 110,
    { playerTicks5s: ticksIdle, movement: count(l3, 'movement'), tickend: count(l3, 'tickend'), watchdog: count(l3, 'watchdog') });
  // physics paused 3 s in the air
  await h.clog('tp RMod 44.5 14 40.5 0 0');
  await sleep(300);
  // silence: drop every movement packet (Mineflayer still sends one per second with physics disabled) and stop its physics
  const mOrig = M._client.write.bind(M._client);
  M._client.write = (name, params) => { if (['flying', 'position', 'look', 'position_look', 'tick_end'].includes(name)) return; mOrig(name, params); };
  M.physicsEnabled = false;
  const t3b = Date.now();
  const ys3 = [];
  const vys3 = [];
  for (let i = 0; i < 6; i++) { await sleep(500); ys3.push((await serverY('RMod')).y); vys3.push(await serverVelY('RMod')); }
  const l3b = ticklogSince(t3b, 'RMod').filter((x) => x.ms <= t3b + 3000);
  M.physicsEnabled = true;
  M._client.write = mOrig;
  res('T3b modern bot silent 3 s in the air (no movement, no tick_end): watchdog ticks start after ~20 server ticks, then every tick; server motY integrates gravity',
    count(l3b, 'watchdog') >= 30 && count(l3b, 'watchdog') <= 45 && vys3[vys3.length - 1] < -1,
    { serverYEvery500ms: ys3, serverMotYEvery500ms: vys3, movement: count(l3b, 'movement'), tickend: count(l3b, 'tickend'), watchdog: count(l3b, 'watchdog'),
      firstWatchdogAfterMs: (l3b.find((x) => x.ev === 'watchdog')?.ms ?? NaN) - t3b });
  await sleep(2000);
  // T4b death + respawn modern
  let mDied = false; let mResp = false;
  M.once('death', () => { mDied = true; });
  M.once('spawn', () => { mResp = true; });
  await h.raw('kill RMod');
  for (let i = 0; i < 60 && !(mDied && mResp); i++) await sleep(100);
  await sleep(1500);
  res('T4b modern bot death + respawn', mDied && mResp && M.health === 20, { died: mDied, respawned: mResp, health: M.health, kicks: M.kicks });
  M.quit();
  fs.writeFileSync(`out/${label}/regress.json`, JSON.stringify(results, null, 1));
  await h.close();
  process.exit(0);
}
main().catch(async (e) => { console.error('ERROR', e); fs.writeFileSync(`out/${label}/regress.json`, JSON.stringify([...results, { name: 'harness error', pass: false, detail: String(e) }], null, 1)); try { await h.close(); } catch {} process.exit(1); });
