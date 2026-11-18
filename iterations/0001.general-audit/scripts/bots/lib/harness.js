// Bot harness shared by every scenario (docs/audit-plan-combat-areas.md section 4.1).
// One script drives the same 1.8.9 bots against PandaSpigot (direct) and Selenium (through ViaVersion/ViaBackwards/ViaRewind).
import fs from 'node:fs';
import path from 'node:path';
import mineflayer from 'mineflayer';
import { Rcon } from './rcon.js';

export const SERVERS = {
  pandaspigot: { host: '127.0.0.1', port: 25565, rcon: 25575, dir: 'servers/pandaspigot', legacy: true },
  selenium: { host: '127.0.0.1', port: 25566, rcon: 25576, dir: 'servers/selenium', legacy: false },
};

const DEG = Math.PI / 180;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Harness {
  constructor(serverName, outDir) {
    this.name = serverName;
    this.cfg = SERVERS[serverName];
    this.bots = new Map();
    this.outDir = outDir;
    fs.mkdirSync(outDir, { recursive: true });
    this.botLog = fs.createWriteStream(path.join(outDir, `bot.${serverName}.jsonl`), { flags: 'a' });
    this.label = null;
  }

  async init() {
    this.rcon = await new Rcon(this.cfg.host, this.cfg.rcon, 'clog').connect();
    // Gamerules: try the legacy camelCase names and the 26.x snake_case ids, ignore the ones a version rejects.
    const rules = [
      ['doDaylightCycle', 'advance_time', 'false'],
      ['doWeatherCycle', 'advance_weather', 'false'],
      ['doMobSpawning', 'spawn_mobs', 'false'],
      ['naturalRegeneration', 'natural_health_regeneration', 'true'],
      ['doFireTick', 'fire_spread_radius_around_player', 'false'],
      ['keepInventory', 'keep_inventory', 'true'],
    ];
    for (const [legacy, modern, v] of rules) {
      await this.raw(`gamerule ${legacy} ${v}`);
      if (!this.cfg.legacy) await this.raw(`gamerule ${modern} ${v === 'false' && modern === 'fire_spread_radius_around_player' ? '0' : v}`);
    }
    await this.raw('time set 6000');
    await this.raw(this.cfg.legacy ? 'weather clear 1000000' : 'weather clear');
    await this.raw('difficulty normal');
    await this.raw(this.cfg.legacy ? 'difficulty 2' : 'difficulty normal');
  }

  async raw(c) {
    try { return await this.rcon.cmd(c); } catch (e) { return `ERR ${e.message}`; }
  }

  async cmd(c) { return this.rcon.cmd(`clog ${c}`); }

  async naturalRegen(on) {
    await this.raw(`gamerule naturalRegeneration ${on}`);
    if (!this.cfg.legacy) await this.raw(`gamerule natural_health_regeneration ${on}`);
  }

  async mark(label) {
    this.label = label;
    await this.cmd(`mark ${label}`);
    this.botLog.write(JSON.stringify({ ev: 'mark', label, ms: performance.now() }) + '\n');
  }

  async bot(name) {
    if (this.bots.has(name)) return this.bots.get(name);
    const b = mineflayer.createBot({
      host: this.cfg.host, port: this.cfg.port, username: name, version: '1.8.9', auth: 'offline',
      physicsEnabled: true, respawn: true, checkTimeoutInterval: 120000,
    });
    b.ct = 0; // client tick counter
    b.kicks = [];
    b.on('kicked', (r) => { b.kicks.push(String(r)); this.botLog.write(JSON.stringify({ ev: 'kick', bot: name, reason: String(r) }) + '\n'); });
    b.on('error', (e) => this.botLog.write(JSON.stringify({ ev: 'error', bot: name, msg: e.message }) + '\n'));
    await new Promise((res, rej) => { b.once('spawn', res); b.once('end', () => rej(new Error(`${name} disconnected before spawn`))); });
    await b.waitForChunksToLoad?.().catch(() => {});
    b.on('physicsTick', () => {
      b.ct++;
      if (b.trace) {
        const e = b.entity;
        this.botLog.write(JSON.stringify({ ev: 'ctick', bot: name, label: this.label, ct: b.ct, pos: [e.position.x, e.position.y, e.position.z], vel: [e.velocity.x, e.velocity.y, e.velocity.z], og: e.onGround, hp: b.health, food: b.food }) + '\n');
      }
    });
    b._client.on('entity_velocity', (p) => {
      if (p.entityId === b.entity?.id) this.botLog.write(JSON.stringify({ ev: 'cvel', bot: name, label: this.label, ct: b.ct, v: p.velocity ? [p.velocity.x / 8000, p.velocity.y / 8000, p.velocity.z / 8000] : [p.velocityX / 8000, p.velocityY / 8000, p.velocityZ / 8000] }) + '\n');
    });
    b._client.on('position', (p) => this.botLog.write(JSON.stringify({ ev: 'cpos', bot: name, label: this.label, ct: b.ct, p: [p.x, p.y, p.z], flags: p.flags }) + '\n'));
    b._client.on('entity_metadata', () => {});
    b.on('death', () => this.botLog.write(JSON.stringify({ ev: 'death', bot: name, label: this.label, ct: b.ct }) + '\n'));
    this.bots.set(name, b);
    await this.ticks(b, 20);
    return b;
  }

  /** Wait n client physics ticks of bot b (50 ms each). */
  ticks(b, n) {
    if (n <= 0) return Promise.resolve();
    return new Promise((res) => {
      let left = n;
      const done = () => { clearTimeout(t); b.removeListener('physicsTick', f); res(); };
      const f = () => { if (--left <= 0) done(); };
      // Safety net: a dead or disconnected client stops emitting physicsTick.
      const t = setTimeout(() => { this.botLog.write(JSON.stringify({ ev: 'ticks_timeout', bot: b.username, label: this.label, left }) + '\n'); done(); }, n * 150 + 5000);
      b.on('physicsTick', f);
    });
  }

  /** Look with Notchian yaw/pitch in degrees (yaw 0 = +Z, 90 = -X; pitch -90 = up). */
  async look(b, yaw, pitch) {
    await b.look(Math.PI - yaw * DEG, -pitch * DEG, true);
  }

  async reset(b, x, y, z, yaw = 0, pitch = 0) {
    for (const k of ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'sneak']) b.setControlState(k, false);
    if (b.usingHeldItem) b.deactivateItem();
    await this.cmd(`reset ${b.username} ${x} ${y} ${z} ${yaw} ${pitch}`);
    await this.look(b, yaw, pitch);
    b.entity.velocity.set(0, 0, 0);
    await this.ticks(b, 3);
  }

  entityOf(b, other) {
    return Object.values(b.entities).find((e) => e.username === other.username || e.displayName === other.username)
      ?? b.players[other.username]?.entity;
  }

  /** Swing + attack (1.8 order) without the mineflayer reach checks. */
  attack(attacker, victim) {
    const e = this.entityOf(attacker, victim);
    if (!e) throw new Error(`${attacker.username} cannot see ${victim.username}`);
    attacker.attack(e, true);
  }

  /** Attack if the victim entity is known to the attacker's client; returns whether a packet was sent. */
  tryAttack(attacker, victim) {
    const e = this.entityOf(attacker, victim);
    if (!e) return false;
    attacker.attack(e, true);
    return true;
  }

  /** Right click on an entity (1.8 INTERACT), used by V17. */
  interact(attacker, victim) {
    const e = this.entityOf(attacker, victim);
    attacker._client.write('use_entity', { target: e.id, mouse: 0 });
  }

  /** Right click in the air with the held item (1.8 block_place face 255). */
  use(b) { b.activateItem(); }

  /** Release the used item (1.8 PLAYER_DIGGING status 5). */
  release(b) { b.deactivateItem(); }

  slot(b, s) { b.setQuickBarSlot(s); }

  async close() {
    for (const b of this.bots.values()) b.quit();
    this.bots.clear();
    await sleep(500);
    this.rcon?.close();
    await new Promise((r) => this.botLog.end(r));
  }
}
