// Minimal Source RCON client (Minecraft 1.8 and modern).
import net from 'node:net';

export class Rcon {
  constructor(host, port, password) { Object.assign(this, { host, port, password }); this.id = 1; this.pending = new Map(); this.buf = Buffer.alloc(0); }
  connect() {
    return new Promise((resolve, reject) => {
      this.sock = net.connect(this.port, this.host, async () => {
        try { await this._send(3, this.password); resolve(this); } catch (e) { reject(e); }
      });
      this.sock.on('error', reject);
      this.sock.on('data', (d) => this._data(d));
    });
  }
  _data(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 4) {
      const len = this.buf.readInt32LE(0);
      if (this.buf.length < len + 4) return;
      const id = this.buf.readInt32LE(4);
      const body = this.buf.toString('utf8', 12, 4 + len - 2);
      this.buf = this.buf.subarray(len + 4);
      const p = this.pending.get(id);
      if (id === -1) { for (const [, q] of this.pending) q.reject(new Error('rcon auth failed')); this.pending.clear(); continue; }
      if (p) { this.pending.delete(id); p.resolve(body); }
    }
  }
  _send(type, body) {
    const id = this.id++;
    const b = Buffer.from(body, 'utf8');
    const pkt = Buffer.alloc(14 + b.length);
    pkt.writeInt32LE(10 + b.length, 0); pkt.writeInt32LE(id, 4); pkt.writeInt32LE(type, 8); b.copy(pkt, 12);
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.sock.write(pkt); });
  }
  async cmd(c) {
    const r = await this._send(2, c);
    const clean = r.replace(/§./g, '');
    if (clean.startsWith('ERR')) throw new Error(`rcon "${c}": ${clean}`);
    return clean;
  }
  close() { this.sock?.end(); }
}
