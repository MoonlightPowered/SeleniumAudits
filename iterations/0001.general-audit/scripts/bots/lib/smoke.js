import mineflayer from 'mineflayer';
import { Rcon } from './rcon.js';
const [port, rport] = process.argv.slice(2).map(Number);
const r = await new Rcon('127.0.0.1', rport, 'clog').connect();
console.log('rcon', await r.cmd('clog ping'));
const bot = mineflayer.createBot({ host: '127.0.0.1', port, username: 'BotA', version: '1.8.9', auth: 'offline' });
bot.on('kicked', (x) => console.log('kicked', x));
bot.on('error', (e) => console.log('error', e.message));
bot.once('spawn', async () => {
  console.log('spawned at', bot.entity.position);
  console.log(await r.cmd('clog reset BotA 0.5 4 0.5 0 0'));
  console.log(await r.cmd('clog item BotA 0 diamond_sword sharpness:2'));
  await new Promise((s) => setTimeout(s, 1500));
  console.log('pos', bot.entity.position, 'held', bot.heldItem?.name, bot.heldItem?.enchants);
  console.log(await r.cmd('clog state BotA'));
  bot.quit(); r.close(); setTimeout(() => process.exit(0), 300);
});
setTimeout(() => { console.log('timeout'); process.exit(1); }, 20000);
