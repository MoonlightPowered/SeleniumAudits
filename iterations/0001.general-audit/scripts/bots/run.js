// Usage: node run.js <pandaspigot|selenium|both> <V1,V2,...|all> [--quick]
// Writes docs/logs/02.<scenario>.<server>.{server.jsonl,bot.jsonl,console.log}.
import fs from 'node:fs';
import path from 'node:path';
import { Harness, SERVERS } from './lib/harness.js';
import { SCENARIOS, buildArena } from './scenarios.js';

const [which = 'both', list = 'all', ...flags] = process.argv.slice(2);
globalThis.QUICK = flags.includes('--quick');
const servers = which === 'both' ? ['pandaspigot', 'selenium'] : [which];
const names = list === 'all' ? Object.keys(SCENARIOS) : list.split(',');
const LOGS = path.resolve('../../docs/logs');
const OUT = path.resolve('out');
fs.mkdirSync(LOGS, { recursive: true });

const size = (f) => (fs.existsSync(f) ? fs.statSync(f).size : 0);
function slice(f, from, to) {
  if (!fs.existsSync(f)) return '';
  const fd = fs.openSync(f, 'r'); const len = Math.max(0, size(f) - from);
  const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, from); fs.closeSync(fd);
  return buf.toString('utf8');
}

for (const s of servers) {
  const dir = SERVERS[s].dir;
  const h = new Harness(s, OUT);
  await h.init();
  await h.bot('BotA'); await h.bot('BotB');
  await buildArena(h);
  for (const n of names) {
    const files = { server: path.join(dir, 'combatlog.jsonl'), console: path.join(dir, 'logs/latest.log'), bot: path.join(OUT, `bot.${s}.jsonl`) };
    const off = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, size(f)]));
    const t0 = Date.now();
    process.stdout.write(`[${s}] ${n} ... `);
    try {
      await SCENARIOS[n](h);
      console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    } catch (e) {
      console.log(`FAILED: ${e.stack}`);
    }
    await new Promise((r) => setTimeout(r, 500));
    for (const [k, f] of Object.entries(files)) {
      const ext = k === 'console' ? 'console.log' : `${k}.jsonl`;
      fs.writeFileSync(path.join(LOGS, `02.${n}.${s}.${ext}`), slice(f, off[k]));
    }
  }
  await h.close();
}
process.exit(0);
