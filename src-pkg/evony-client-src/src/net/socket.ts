// The game connection: the Flash client's {cmd, data} messages as JSON over the server's /json WebSocket.
// call(cmd, data) resolves with the server's reply to that command (replies to one command come back in order);
// on(cmd, fn) hears pushes (server.*) and every reply.
export type Msg = { cmd: string; data: any };
type Listener = (data: any, cmd: string) => void;

export const CLIENT_VERSION = '091103_11';

class GameSocket {
  private ws: WebSocket | null = null;
  private waiting = new Map<string, Array<{ resolve: (d: any) => void; reject: (e: Error) => void }>>();
  private listeners = new Map<string, Set<Listener>>();
  private anyListeners = new Set<Listener>();
  log: Msg[] = [];
  onClose: ((why: string) => void) | null = null;

  url(){
    const u = new URL('/json', location.href);
    u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.toString();
  }
  connect(): Promise<void> {
    this.close();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url());
      this.ws = ws;
      ws.onopen = () => { this.send('gameClient.version', CLIENT_VERSION); resolve(); };
      ws.onerror = () => reject(new Error('Could not reach the game server.'));
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        for (const q of this.waiting.values()) for (const w of q) w.reject(new Error('Disconnected from the server.'));
        this.waiting.clear();
        this.onClose?.('Disconnected from the server.');
      };
      ws.onmessage = e => this.receive(JSON.parse(e.data));
    });
  }
  close(){ const ws = this.ws; this.ws = null; try { ws?.close(); } catch {} }
  get open(){ return this.ws?.readyState === WebSocket.OPEN; }

  private receive(m: Msg){
    if (import.meta.env.DEV){ this.log.push(m); if (this.log.length > 300) this.log.shift(); }
    const q = this.waiting.get(m.cmd);
    if (q && q.length){ const w = q.shift()!; w.resolve(m.data); }
    const ls = this.listeners.get(m.cmd);
    if (ls) for (const fn of [...ls]) try { fn(m.data, m.cmd); } catch (e){ console.error(`${m.cmd} handler`, e); }
    for (const fn of this.anyListeners) try { fn(m.data, m.cmd); } catch (e){ console.error(e); }
  }
  send(cmd: string, data: unknown = {}){
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ cmd, data }));
    return true;
  }
  // The reply to cmd (or to replyCmd, for the login, which answers server.LoginResponse).
  call<T = any>(cmd: string, data: unknown = {}, replyCmd = cmd): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.send(cmd, data)) return reject(new Error('Not connected to the server.'));
      let q = this.waiting.get(replyCmd); if (!q) this.waiting.set(replyCmd, q = []);
      q.push({ resolve, reject });
    });
  }
  on(cmd: string, fn: Listener){ let s = this.listeners.get(cmd); if (!s) this.listeners.set(cmd, s = new Set()); s.add(fn); return () => { s!.delete(fn); }; }
  onAny(fn: Listener){ this.anyListeners.add(fn); return () => { this.anyListeners.delete(fn); }; }
}

export const net = new GameSocket();

// SHA-1 (the Flash client sends SHA1(password)); crypto.subtle isn't available on plain http from another machine.
export function sha1(text: string): string {
  const b = new TextEncoder().encode(text), n = ((b.length + 8 >> 6) + 1) * 16, w = new Uint32Array(n);
  for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << (24 - (i & 3) * 8);
  w[b.length >> 2] |= 0x80 << (24 - (b.length & 3) * 8);
  w[n - 1] = b.length * 8;
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const x = new Uint32Array(80);
  for (let i = 0; i < n; i += 16){
    for (let t = 0; t < 80; t++) x[t] = t < 16 ? w[i + t] : rotl(x[t - 3] ^ x[t - 8] ^ x[t - 14] ^ x[t - 16], 1);
    let a = h0, bb = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++){
      const f = t < 20 ? (bb & c) | (~bb & d) : t < 40 ? bb ^ c ^ d : t < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const tmp = (rotl(a, 5) + f + e + k + x[t]) >>> 0;
      e = d; d = c; c = rotl(bb, 30); bb = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(v => v.toString(16).padStart(8, '0')).join('');
}
const rotl = (v: number, s: number) => ((v << s) | (v >>> (32 - s))) >>> 0;
