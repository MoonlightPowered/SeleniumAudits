// Minimal Source RCON client (Minecraft 1.8 and modern).
// Commands are serialised (one in flight at a time): the 1.8 RCON server drops the connection when two requests
// arrive back to back. Every command has a timeout, and a closed socket rejects everything pending.
import net from 'node:net';

const TIMEOUT_MS = 5000;

export class Rcon {
  constructor(host, port, password) {
    Object.assign(this, { host, port, password });
    this.id = 1; this.pending = new Map(); this.buf = Buffer.alloc(0); this.chain = Promise.resolve(); this.closed = true;
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.buf = Buffer.alloc(0);
      this.sock = net.connect(this.port, this.host, async () => {
        this.closed = false;
        try { await this._send(3, this.password); resolve(this); } catch (e) { reject(e); }
      });
      this.sock.on('error', (e) => { this._fail(e); reject(e); });
      this.sock.on('close', () => this._fail(new Error('rcon socket closed')));
      this.sock.on('data', (d) => this._data(d));
    });
  }
  _fail(e) {
    this.closed = true;
    for (const [, q] of this.pending) q.reject(e);
    this.pending.clear();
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
      if (id === -1) { this._fail(new Error('rcon auth failed')); continue; }
      if (p) { this.pending.delete(id); p.resolve(body); }
    }
  }
  _send(type, body) {
    const id = this.id++;
    const b = Buffer.from(body, 'utf8');
    const pkt = Buffer.alloc(14 + b.length);
    pkt.writeInt32LE(10 + b.length, 0); pkt.writeInt32LE(id, 4); pkt.writeInt32LE(type, 8); b.copy(pkt, 12);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`rcon timeout: ${body}`)); }, TIMEOUT_MS);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.sock.write(pkt);
    });
  }
  /** Serialised command; reconnects once if the socket was closed. */
  cmd(c) {
    const run = async () => {
      if (this.closed) await this.connect();
      const r = await this._send(2, c);
      const clean = r.replace(/§./g, '');
      if (clean.startsWith('ERR')) throw new Error(`rcon "${c}": ${clean}`);
      return clean;
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }
  close() { this.closed = true; this.sock?.end(); }
}
