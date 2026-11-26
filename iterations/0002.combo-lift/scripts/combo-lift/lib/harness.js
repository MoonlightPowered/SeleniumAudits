// Combo-lift harness: two 1.8.9 Mineflayer bots, RCON + clog plugin for resets, an ordered outbound delay queue for the victim.
// Same code drives PandaSpigot (direct 1.8) and Selenium (through ViaVersion/ViaBackwards/ViaRewind).
import fs from 'node:fs';
import mineflayer from 'mineflayer';
import { Rcon } from './rcon.js';

export const SERVERS = {
  pandaspigot: { host: '127.0.0.1', port: 25565, rcon: 25575, legacy: true },
  selenium: { host: '127.0.0.1', port: 25566, rcon: 25576, legacy: false },
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEG = Math.PI / 180;

// Capture mineflayer's physics interval (setInterval(doPhysics, 50), started on 'login') so the client tick phase can be moved.
const realSetInterval = globalThis.setInterval;
let lastPhysicsTimer = null;
globalThis.setInterval = function (fn, ms, ...args) {
  const h = realSetInterval(fn, ms, ...args);
  if (fn && fn.name === 'doPhysics') lastPhysicsTimer = { fn, ms, h };
  return h;
};

export class Harness {
  constructor(serverName, outFile) {
    this.name = serverName;
    this.cfg = SERVERS[serverName];
    this.out = fs.createWriteStream(outFile, { flags: 'a' });
    this.bots = [];
  }

  log(o) { this.out.write(JSON.stringify(o) + '\n'); }

  async init() {
    this.rcon = await new Rcon(this.cfg.host, this.cfg.rcon, 'clog').connect();
    const rules = [['doDaylightCycle', 'advance_time', 'false'], ['doWeatherCycle', 'advance_weather', 'false'],
      ['doMobSpawning', 'spawn_mobs', 'false'], ['naturalRegeneration', 'natural_health_regeneration', 'true'],
      ['keepInventory', 'keep_inventory', 'true']];
    for (const [legacy, modern, v] of rules) await this.raw(this.cfg.legacy ? `gamerule ${legacy} ${v}` : `gamerule ${modern} ${v}`);
    await this.raw('time set 6000');
    await this.raw(this.cfg.legacy ? 'weather clear 1000000' : 'weather clear');
    await this.raw('difficulty normal');
  }

  async raw(c) {
    try { return await this.rcon.cmd(c); } catch (e) {
      this.rconErrors = (this.rconErrors ?? 0) + 1;
      this.log({ ev: 'rconError', cmd: c, msg: e.message, ms: Date.now() });
      return `ERR ${e.message}`;
    }
  }
  async clog(c) { return this.raw(`clog ${c}`); }

  async bot(name) {
    const b = mineflayer.createBot({ host: this.cfg.host, port: this.cfg.port, username: name, version: '1.8.9', auth: 'offline',
      physicsEnabled: true, respawn: true, checkTimeoutInterval: 120000 });
    b.ct = 0;
    b.kicks = [];
    b.on('kicked', (r) => { b.kicks.push(String(r)); this.log({ ev: 'kick', bot: name, reason: String(r), ms: Date.now() }); });
    b.on('end', (r) => this.log({ ev: 'end', bot: name, reason: String(r), ms: Date.now() }));
    b.on('error', (e) => this.log({ ev: 'error', bot: name, msg: e.message, ms: Date.now() }));
    await new Promise((res, rej) => { b.once('spawn', res); b.once('end', () => rej(new Error(`${name} disconnected before spawn`))); });
    b.physTimer = lastPhysicsTimer;
    b.on('physicsTick', () => { b.ct++; });
    this.installDelayQueue(b);
    this.bots.push(b);
    await this.ticks(b, 20);
    return b;
  }

  /** Ordered delay queue on every outgoing packet of b: release = max(previous release, now + b.delayMs). Never reorders. */
  installDelayQueue(b) {
    const orig = b._client.write.bind(b._client);
    const q = [];
    let lastRelease = 0;
    let timer = null;
    b.delayMs = 0;
    const flush = () => {
      timer = null;
      const now = performance.now();
      while (q.length && q[0].rel <= now + 0.25) { const x = q.shift(); orig(x.name, x.params); }
      schedule();
    };
    const schedule = () => {
      if (timer || !q.length) return;
      timer = setTimeout(flush, Math.max(0, q[0].rel - performance.now()));
    };
    b._client.write = (name, params) => {
      const now = performance.now();
      const rel = Math.max(lastRelease, now + b.delayMs);
      lastRelease = rel;
      if (q.length === 0 && rel <= now) { orig(name, params); return; }
      q.push({ rel, name, params });
      schedule();
    };
    b.queueEmpty = () => q.length === 0;
  }

  /** Move the bot's client tick phase: stop the physics interval, sleep ms, restart it. */
  async shiftPhase(b, ms) {
    const t = b.physTimer;
    if (!t) throw new Error('physics timer not captured');
    clearInterval(t.h);
    await sleep(ms);
    t.h = realSetInterval(t.fn, t.ms);
  }

  ticks(b, n) {
    if (n <= 0) return Promise.resolve();
    return new Promise((res) => {
      let left = n;
      const done = () => { clearTimeout(t); b.removeListener('physicsTick', f); res(); };
      const f = () => { if (--left <= 0) done(); };
      const t = setTimeout(() => { this.log({ ev: 'ticks_timeout', bot: b.username, left }); done(); }, n * 150 + 5000);
      b.on('physicsTick', f);
    });
  }

  async look(b, yaw, pitch) { await b.look(Math.PI - yaw * DEG, -pitch * DEG, true); }

  async reset(b, x, y, z, yaw = 0, pitch = 0) {
    for (const k of ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'sneak']) b.setControlState(k, false);
    await this.clog(`reset ${b.username} ${x} ${y} ${z} ${yaw} ${pitch}`);
    await this.look(b, yaw, pitch);
    b.entity.velocity.set(0, 0, 0);
  }

  entityOf(b, other) {
    return Object.values(b.entities).find((e) => e.username === other.username) ?? b.players[other.username]?.entity;
  }

  async close() {
    for (const b of this.bots) b.quit();
    await sleep(500);
    this.rcon?.close();
    await new Promise((r) => this.out.end(r));
  }
}
