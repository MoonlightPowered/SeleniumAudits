// Kick raised inside tickPlayer (floating too long), on each kind of player tick. Run against Selenium with the loggers.
// Usage: node regress-kick.js <label> [timer|movement]   (see regress.js; with "movement" T5b expects the kick on a watchdog tick,
//        since ViaBackwards no longer ends ticks of a silent 1.8 client)
//   T5  1.8 bot hovers with a position packet every client tick until kicked          -> kick on a movement tick
//   T5b 1.8 bot hovers 2 s, then sends nothing (Via keeps emulating tick ends)         -> kick on a client-tick-end tick
//   T6  modern bot (sends tick_end) hovers 2 s, then sends nothing at all              -> kick on a watchdog tick
// Each check: exactly one kick on the bot, one 'floatkick' and one 'disconnect0' in the ticklog, one "was kicked for floating
// too long!" line and no exception / "Failed to" line in the console during the test.
import fs from 'node:fs';
import mineflayer from 'mineflayer';
import { Rcon } from './lib/rcon.js';

const label = process.argv[2] ?? 'regress-kick';
const expect = process.argv[3] ?? 'timer';
fs.mkdirSync(`out/${label}`, { recursive: true });
const TICKLOG = 'servers/selenium/ticklog.jsonl';
const CONSOLE = 'servers/selenium/console.log';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const res = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(detail)}`); };
const tick = (since, who) => fs.readFileSync(TICKLOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.ms >= since && e.p === who);
const consoleLines = () => fs.readFileSync(CONSOLE, 'utf8').split('\n');

// Capture the physics interval of each bot so it can be stopped completely.
const realSetInterval = globalThis.setInterval;
let lastPhys = null;
globalThis.setInterval = function (fn, ms, ...a) { const h = realSetInterval(fn, ms, ...a); if (fn && fn.name === 'doPhysics') lastPhys = h; return h; };

async function join(name, version) {
  const b = mineflayer.createBot({ host: '127.0.0.1', port: 25566, username: name, version, auth: 'offline', checkTimeoutInterval: 120000 });
  b.kicks = []; b.ends = 0;
  b.on('kicked', (r) => b.kicks.push(typeof r === 'string' ? r : JSON.stringify(r)));
  b.on('end', () => { b.ends++; });
  b.on('error', () => {});
  if (version !== '1.8.9') {
    let started = false;
    b.on('physicsTick', () => { if (b.sendTickEnd !== false && started) { try { b._client.write('tick_end', {}); } catch {} } started = true; });
  }
  await new Promise((r, j) => { b.once('spawn', r); setTimeout(() => j(new Error(name + ' spawn timeout')), 20000); });
  b.phys = lastPhys;
  await sleep(1500);
  return b;
}

function positionPacket(b, x, y, z) {
  if (b.version === '1.8.9' || b.majorVersion === '1.8') b._client.write('position', { x, y, z, onGround: false });
  else b._client.write('position', { x, y, z, flags: { onGround: false, hasHorizontalCollision: false } });
}

async function hoverUntilKick(rcon, name, version, mode) {
  const b = await join(name, version);
  await rcon.cmd(`clog reset ${name} 60.5 4 60.5 0 0`);
  await sleep(1000);
  await rcon.cmd(`clog tp ${name} 60.5 12 60.5 0 0`);
  await sleep(300);
  clearInterval(b.phys); // no more mineflayer physics: we drive the packets ourselves
  b.sendTickEnd = false;
  const t0 = Date.now();
  const nConsole0 = consoleLines().length - 1; // last element is the empty string after the final newline
  let n = 0;
  const hover = realSetInterval(() => {
    if (b.kicks.length || b.ends) return;
    const silent = mode !== 'movement' && n >= 40; // 2 s of hovering first, then silence
    if (!silent) {
      // modern: close the previous client tick first, so there is exactly one tick_end between position packets
      if (version !== '1.8.9') b._client.write('tick_end', {});
      positionPacket(b, 60.5, 12, 60.5);
    }
    n++;
  }, 50);
  for (let i = 0; i < 200 && !b.kicks.length && !b.ends; i++) await sleep(50);
  clearInterval(hover);
  await sleep(1500);
  const lines = tick(t0, name);
  const fk = lines.filter((e) => e.ev === 'floatkick');
  const d0 = lines.filter((e) => e.ev === 'disconnect0');
  const after = lines.filter((e) => fk[0] && e.ms > fk[0].ms && ['movement', 'tickend', 'watchdog'].includes(e.ev));
  const counts = { movement: lines.filter((e) => e.ev === 'movement').length, tickend: lines.filter((e) => e.ev === 'tickend').length, watchdog: lines.filter((e) => e.ev === 'watchdog').length };
  try { b.quit(); } catch {}
  return { kicks: b.kicks, ends: b.ends, floatkick: fk.map((e) => e.tickType), disconnect0: d0.map((e) => ({ connected: e.connected, alreadyFlagged: e.alreadyFlagged })),
    consoleFrom: nConsole0, playerTicksAfterKick: after.length, ticks: counts, ms: Date.now() - t0 };
}

async function main() {
  const rcon = await new Rcon('127.0.0.1', 25576, 'clog').connect();
  const runs = [['T5 floating kick raised on a movement tick (1.8 bot)', 'K18e', '1.8.9', 'movement', 'movement'],
    expect === 'movement'
      ? ['T5b floating kick on a silent 1.8 bot, raised on a watchdog tick (Via sends no tick ends while the client is silent)', 'K18f', '1.8.9', 'silent', 'watchdog']
      : ['T5b floating kick raised on a client-tick-end tick (1.8 bot silent, Via emulates tick ends)', 'K18f', '1.8.9', 'silent', 'tickend'],
    ['T6 floating kick raised on a watchdog tick (modern bot silent)', 'KMod3', '1.21.11', 'silent', 'watchdog']];
  const out = [];
  for (const [n, name, v, mode, type] of runs) out.push([n, name, type, await hoverUntilKick(rcon, name, v, mode)]);
  await sleep(5000); // console output reaches the file late
  const con = consoleLines();
  for (const [n, name, type, r] of out) {
    const mine = con.slice(r.consoleFrom).filter((l) => l.includes(name));
    r.consoleKickLines = mine.filter((l) => l.includes(`${name} was kicked for floating too long`)).length;
    r.consoleLostConnection = mine.filter((l) => l.includes(`${name} lost connection`)).map((l) => l.replace(/^.*lost connection: /, ''));
    r.consoleErrors = con.slice(r.consoleFrom).filter((l) => /Exception|Failed to|ERROR/.test(l));
    const ok = r.kicks.length === 1 && r.ends === 1 && r.floatkick.length === 1 && r.floatkick[0] === type && r.disconnect0.length === 1
      && r.consoleKickLines === 1 && r.consoleLostConnection.length === 1 && r.consoleErrors.length === 0 && r.playerTicksAfterKick === 0;
    res(n, ok, r);
  }
  fs.writeFileSync(`out/${label}/regress-kick.json`, JSON.stringify(results, null, 1));
  rcon.close();
  process.exit(0);
}
main().catch((e) => { console.error('ERROR', e); fs.writeFileSync(`out/${label}/regress-kick.json`, JSON.stringify([...results, { name: 'harness error', pass: false, detail: String(e) }], null, 1)); process.exit(1); });
