// Phase 4 checks for the ViaBackwards tick-end patch (ViaBackwards-Selenium repository). Run against Selenium with the loggers.
// Usage: node regress-via.js <label>
//   T7  1.8 bot teleported near, far into not yet loaded chunks and back: no kick, server player ticks vs the client's movement
//       packets (each teleport reply is one movement packet; a client in an unloaded chunk sends nothing, like vanilla 1.8)
//   T8  1.8 bot breaks dirt and oak planks by hand in survival, swinging every client tick like the vanilla client:
//       time from START_DESTROY to the block being air server-side, success
//   T9  1.8 bot rides a minecart and a boat (vanilla 1.8 riding packets: look + steer_vehicle every tick), steers forward, dismounts
//   T10 pre-1.21.2 modern bots through ViaBackwards (1.20.4, 1.12.2): player ticks per second while idle and while walking
// Every check also requires no kick. Results: out/<label>/regress-via.json
import fs from 'node:fs';
import mineflayer from 'mineflayer';
import { Harness, sleep } from './lib/harness.js';

const label = process.argv[2] ?? 'regress-via';
fs.mkdirSync(`out/${label}`, { recursive: true });
const h = new Harness('selenium', `out/${label}/bot.regress-via.jsonl`);
const TICKLOG = 'servers/selenium/ticklog.jsonl';
const results = [];
const res = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(detail)}`); };
const ticklog = (from, to, who) => fs.readFileSync(TICKLOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.ms >= from && e.ms <= to && e.p === who);
const types = (lines) => ({ movement: lines.filter((e) => e.ev === 'movement').length, tickend: lines.filter((e) => e.ev === 'tickend').length, watchdog: lines.filter((e) => e.ev === 'watchdog').length });
const MOVE = new Set(['flying', 'position', 'look', 'position_look']);

/** Counts the movement packets a bot actually puts on the wire (after the harness delay queue). */
function countMovement(b) {
  const orig = b._client.write.bind(b._client);
  b.moveSent = 0;
  b._client.write = (name, params) => { if (MOVE.has(name)) b.moveSent++; orig(name, params); };
}

async function blockIsAir(x, y, z) { return /passed/i.test(await h.raw(`execute if block ${x} ${y} ${z} minecraft:air`)); }

async function teleportTest(B) {
  await h.reset(B, 80.5, 4, 80.5, 0, 0);
  await sleep(2000);
  const t0 = Date.now(); const m0 = B.moveSent; const k0 = B.kicks.length;
  const targets = [[90.5, 4, 80.5], [80.5, 4, 95.5], [6000.5, 4, 6000.5], [-7000.5, 4, 9000.5], [80.5, 4, 80.5]];
  const tps = [];
  B._client.on('position', () => tps.push(Date.now()));
  for (const [x, y, z] of targets) { await h.raw(`tp ${B.username} ${x} ${y} ${z}`); await sleep(4000); }
  await sleep(500);
  const t1 = Date.now();
  const lines = ticklog(t0, t1, B.username);
  const ty = types(lines);
  const moveSent = B.moveSent - m0;
  const kicks = B.kicks.length - k0;
  const nonWatchdog = ty.movement + ty.tickend;
  // Each teleport reply is a movement packet that the 26.3 step turns into ACCEPT_TELEPORTATION, so it ticks the player through
  // the tick end that follows it: one player tick per movement packet sent, plus watchdog ticks while the client was silent.
  res('T7 teleports (near, into unloaded chunks, back): no kick, movement + tick-end player ticks == movement packets sent (+-1 window edge)',
    kicks === 0 && Math.abs(nonWatchdog - moveSent) <= 1,
    { teleportsReceived: tps.length, movementPacketsSent: moveSent, playerTicks: ty, excessNonWatchdog: nonWatchdog - moveSent, kicks, finalServerPos: await h.clog(`state ${B.username}`) });
}

async function digTest(B) {
  const out = [];
  for (const [block, n] of [['dirt', 5], ['oak_planks', 3]]) {
    for (let i = 0; i < n; i++) {
      await h.reset(B, 100.5, 4, 100.5, 0, 0);
      await h.raw('gamemode survival ' + B.username);
      await h.clog(`clear ${B.username}`);
      await h.raw(`setblock 100 4 102 minecraft:${block}`);
      await h.raw('setblock 100 5 102 minecraft:air');
      await sleep(1500);
      const target = B.blockAt(B.entity.position.offset(0, 0, 2));
      if (!target || target.name !== (block === 'oak_planks' ? 'planks' : block)) { out.push({ block, error: `client sees ${target?.name}` }); continue; }
      const swing = () => B.swingArm();
      B.on('physicsTick', swing);
      const t0 = Date.now();
      let clientDone = false;
      B.dig(target, true).then(() => { clientDone = true; }).catch(() => {});
      let airAt = null;
      for (let k = 0; k < 200 && airAt === null; k++) { if (await blockIsAir(100, 4, 102)) airAt = Date.now(); else await sleep(25); }
      B.removeListener('physicsTick', swing);
      try { B.stopDigging(); } catch {}
      await sleep(500);
      out.push({ block, mineflayerDigTimeMs: B.digTime(target), serverAirAfterMs: airAt === null ? null : airAt - t0, clientDone, airAtEnd: await blockIsAir(100, 4, 102) });
    }
  }
  const ok = out.every((r) => r.airAtEnd && r.serverAirAfterMs !== null) && B.kicks.length === 0;
  const by = (b) => out.filter((r) => r.block === b && r.serverAirAfterMs !== null).map((r) => r.serverAirAfterMs);
  res('T8 1.8 bot breaks blocks in survival (success, time to break server-side)', ok,
    { dirtMs: by('dirt'), planksMs: by('oak_planks'), mineflayerDigTimeMs: { dirt: out.find((r) => r.block === 'dirt')?.mineflayerDigTimeMs, oak_planks: out.find((r) => r.block === 'oak_planks')?.mineflayerDigTimeMs }, runs: out, kicks: B.kicks });
}

async function rideTest(B, entityType) {
  await h.reset(B, 120.5, 4, 120.5, 0, 0);
  await h.raw('kill @e[type=minecraft:minecart]');
  await h.raw('kill @e[type=minecraft:oak_boat]');
  await h.raw(`summon minecraft:${entityType} 120.5 4 122.5`);
  await sleep(1500);
  const veh = Object.values(B.entities).find((e) => e.name === (entityType === 'oak_boat' ? 'Boat' : 'MinecartRideable')); // 1.8 entity names
  if (!veh) { res(`T9 riding ${entityType}`, false, { error: 'vehicle not seen by the bot', seen: [...new Set(Object.values(B.entities).map((e) => e.name))] }); return; }
  const k0 = B.kicks.length;
  // Vanilla 1.8 while riding sends look + steer_vehicle every tick instead of the walking player's movement packet. Mineflayer
  // sends nothing while mounted, so from the first mount on drive those two packets every 50 ms (walking packets are dropped).
  const orig = B._client.write;
  let looks = 0;
  let steer = { sideways: 0, forward: 0.98, jump: 0 };
  let driver = null;
  const mounted = new Promise((r) => {
    B.once('mount', () => {
      B._client.write = (name, params) => { if (!MOVE.has(name)) orig(name, params); };
      driver = setInterval(() => { orig('look', { yaw: 0, pitch: 0, onGround: false }); looks++; orig('steer_vehicle', steer); }, 50);
      r(true);
    });
    setTimeout(() => r(false), 3000);
  });
  // Vanilla 1.8 right click on an entity: INTERACT_AT, then INTERACT (mineflayer's mount() sends INTERACT only, which does not mount here)
  await B.lookAt(veh.position.offset(0, 0.3, 0), true);
  B._client.write('use_entity', { target: veh.id, mouse: 2, x: 0, y: 0.3, z: 0 });
  B._client.write('use_entity', { target: veh.id, mouse: 0 });
  const firstMount = await mounted;
  await sleep(1000); // the two interact packets mount, unmount and mount again here (attach_entity x3); judge by the end state
  const didMount = firstMount && !!B.vehicle;
  const t0 = Date.now();
  const looks0 = looks;
  await sleep(3000);
  const t1 = Date.now();
  const l0 = looks - looks0;
  const dismounted = new Promise((r) => { B.once('dismount', () => r(true)); setTimeout(() => r(false), 3000); });
  steer = { sideways: 0, forward: 0, jump: 2 }; // unmount flag, sent with the next tick's look like the vanilla client
  const didDismount = (await dismounted) && !B.vehicle;
  clearInterval(driver);
  B._client.write = orig;
  await sleep(1500);
  const ty = types(ticklog(t0, t1, B.username));
  const vehState = await h.raw(`execute as @e[type=minecraft:${entityType},limit=1] run data get entity @s Pos`);
  await h.raw(`kill @e[type=minecraft:${entityType}]`);
  const kicks = B.kicks.length - k0;
  res(`T9 1.8 bot rides a ${entityType}: mount, 3 s of look + steer packets, dismount, no kick, one player tick per look packet`,
    didMount && didDismount && kicks === 0 && l0 >= 55 && Math.abs(ty.movement + ty.tickend - l0) <= 2 && ty.watchdog === 0,
    { didMount, didDismount, lookPacketsIn3s: l0, playerTicksIn3s: ty, vehiclePosAfter: vehState, kicks });
}

async function modernTest(version, name) {
  const M = mineflayer.createBot({ host: '127.0.0.1', port: 25566, username: name, version, auth: 'offline', checkTimeoutInterval: 120000 });
  M.kicks = [];
  M.on('kicked', (r) => M.kicks.push(JSON.stringify(r)));
  M.on('error', () => {});
  try {
    await new Promise((r, j) => { M.once('spawn', r); M.once('end', (x) => j(new Error('ended ' + x))); setTimeout(() => j(new Error('spawn timeout')), 20000); });
  } catch (e) { res(`T10 ${version} bot`, false, { error: String(e), kicks: M.kicks }); return; }
  await sleep(1500);
  await h.clog(`reset ${name} 140.5 4 140.5 0 0`);
  await sleep(2500);
  const t0 = Date.now(); await sleep(5000); const t1 = Date.now();
  M.setControlState('forward', true);
  await sleep(3000);
  const t2 = Date.now();
  M.setControlState('forward', false);
  await sleep(1000);
  const idle = types(ticklog(t0, t1, name));
  const walk = types(ticklog(t1, t2, name));
  const sum = (t) => t.movement + t.tickend + t.watchdog;
  res(`T10 ${version} bot through ViaBackwards: ~20 player ticks/s idle (timer tick ends) and walking, no kick`,
    M.kicks.length === 0 && sum(idle) >= 90 && sum(idle) <= 110 && sum(walk) >= 54 && sum(walk) <= 66,
    { idle5s: idle, idlePerSecond: sum(idle) / ((t1 - t0) / 1000), walk3s: walk, walkPerSecond: sum(walk) / ((t2 - t1) / 1000), kicks: M.kicks });
  M.quit();
  await sleep(500);
}

async function main() {
  await h.init();
  const B = await h.bot('X18');
  countMovement(B);
  await h.clog(`clear ${B.username}`); await h.clog(`armor ${B.username} none`);
  await teleportTest(B);
  await digTest(B);
  await rideTest(B, 'minecart');
  await rideTest(B, 'oak_boat');
  await modernTest('1.20.4', 'X1204');
  await modernTest('1.12.2', 'X1122');
  fs.writeFileSync(`out/${label}/regress-via.json`, JSON.stringify(results, null, 1));
  await h.close();
  process.exit(0);
}
main().catch(async (e) => { console.error('ERROR', e); fs.writeFileSync(`out/${label}/regress-via.json`, JSON.stringify([...results, { name: 'harness error', pass: false, detail: String(e) }], null, 1)); try { await h.close(); } catch {} process.exit(1); });
