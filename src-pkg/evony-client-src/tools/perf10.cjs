// Dev tool: a busy lord for the performance check. Starts a server on the given data folder and ports, makes the
// lord "Busy" with 10 cities, each with buildings going up, more in the queue, troops training and armies marching
// to the barbarian cities around it, then keeps the server running.
//   node tools/perf10.cjs <data dir> <http port>
const path = require('path'), net = require('net'), zlib = require('zlib'), crypto = require('crypto');
const SERVER = process.env.EVONY_SERVER_DIR || path.resolve(__dirname, '../../server');   // the server folder (next to this one)
const amf3 = require(SERVER + '/src/amf3');
const { main } = require(SERVER + '/src/server');
const [dir = '/tmp/perf/data', port = '8290'] = process.argv.slice(2);
process.chdir(SERVER);
const http = Number(port);

class Client {
  constructor(p){ this.sock = net.connect(p, '127.0.0.1'); this.buf = Buffer.alloc(0); this.inbox = []; this.waiters = []; this.sock.on('data', d => { this.buf = Buffer.concat([this.buf, d]); this.drain(); }); }
  ready(){ return new Promise(r => this.sock.once('connect', r)); }
  drain(){
    while (this.buf.length >= 4){
      const head = this.buf.readUInt32BE(0), len = head & 0x7fffffff; if (this.buf.length < 4 + len) return;
      let b = this.buf.subarray(4, 4 + len); this.buf = this.buf.subarray(4 + len); if (head & 0x80000000) b = zlib.inflateSync(b);
      const m = amf3.decode(b); this.inbox.push(m);
      this.waiters = this.waiters.filter(w => { const i = this.inbox.findIndex(w.match); if (i < 0) return true; w.resolve(this.inbox.splice(i, 1)[0]); return false; });
    }
  }
  send(cmd, data){ const b = amf3.encode({ cmd, data }); const h = Buffer.alloc(4); h.writeUInt32BE(b.length); this.sock.write(Buffer.concat([h, b])); }
  wait(cmd, ms = 5000){ const match = m => m.cmd === cmd; const i = this.inbox.findIndex(match); if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0]); return new Promise((res, rej) => { this.waiters.push({ match, resolve: res }); setTimeout(() => rej(new Error('timed out: ' + cmd)), ms); }); }
  async call(cmd, data){ this.send(cmd, data); return (await this.wait(cmd)).data; }
}
const sha1 = s => crypto.createHash('sha1').update(s).digest('hex');

(async () => {
  const srv = await main({ dataDir: dir, cacheDir: path.join(dir, 'cache'), httpPort: http, gamePort: http + 1000, policyPort: http + 2000, logLevel: 'warn', assetCdn: '', speed: 1 });
  const G = srv.game;
  const c = new Client(http + 1000); await c.ready();
  c.send('gameClient.version', '091103_11'); c.send('login', { user: 'Busy', pwd: sha1('pw') });
  const login = (await c.wait('server.LoginResponse')).data;
  const me = G.db.players[login.player.playerInfo.id];
  me.coins = 1e6;
  // ten cities, Town Hall 10 and a full set of buildings at level 5
  const inner = { '-1': [31, 10], '-2': [32, 5], 0: [1, 5], 1: [2, 5], 2: [2, 5], 3: [29, 5], 4: [27, 5], 5: [25, 5], 6: [21, 5], 7: [3, 5], 8: [23, 5], 9: [20, 5], 10: [22, 5], 11: [26, 5], 12: [28, 5], 13: [30, 5] };
  for (let i = 1; i <= 15; i++) inner[13 + i] = [1, 3];
  const outer = {}; for (let i = 0; i < 40; i++) outer[1001 + i] = [[4, 5, 6, 7][i % 4], 5];
  const fill = c0 => { for (const [pos, [t, l]] of Object.entries({ ...inner, ...outer })) c0.buildings[pos] = { typeId: t, level: l, status: 0, startTime: 0, endTime: 0 }; Object.assign(c0.res, { food: 5e7, wood: 5e7, stone: 5e7, iron: 5e7, gold: 5e7 }); c0.pop = 5000; c0.troops = { ...c0.troops, scouter: 50000, archer: 50000, carriage: 2000 }; };
  const cities = G.castlesOf(me);
  fill(cities[0]); cities[0].name = 'Busy 1';
  while (G.castlesOf(me).length < 10){ const n = G.castlesOf(me).length + 1; const x = G.createCastle(me, { name: 'Busy ' + n }); if (!me.castles.includes(x.id)) me.castles.push(x.id); fill(x); }
  G.store.touch();
  // reconnect so the client's view of the lord has all ten
  c.sock.destroy();
  const d = new Client(http + 1000); await d.ready();
  d.send('gameClient.version', '091103_11'); d.send('login', { user: 'Busy', pwd: sha1('pw') }); await d.wait('server.LoginResponse');
  let ok = 0, fail = {};
  const note = (r, what) => { if (r.ok === 1) ok++; else fail[what + ': ' + r.errorMsg] = (fail[what + ': ' + r.errorMsg] || 0) + 1; };
  for (const city of G.castlesOf(me)){
    // two upgrades going (new lords build two at once), three more queued
    note(await d.call('castle.upgradeBuilding', { castleId: city.id, positionId: 14 }), 'upgrade');
    note(await d.call('castle.upgradeBuilding', { castleId: city.id, positionId: 1001 }), 'upgrade');
    for (const pos of [15, 16, 1002]) note(await d.call('castle.newBuildingQueue', { castleId: city.id, type: city.buildings[pos].typeId, level: city.buildings[pos].level + 1, positionId: pos }), 'queue');
    // troops in both barracks
    for (const pos of [1, 2]) for (let k = 0; k < 3; k++) note(await d.call('troop.produceTroop', { castleId: city.id, positionId: pos, troopType: pos === 1 ? 2 : 3, num: 500, isShare: false }), 'troops');
    // research (one lab per lord, so only the first city gets it)
    if (city === G.castlesOf(me)[0]) note(await d.call('tech.research', { castleId: city.id, techId: 1 }), 'research');
    // scouts out to five barbarian cities nearby
    const { x, y } = { x: city.fieldId % 800, y: Math.floor(city.fieldId / 800) };
    let sent = 0;
    for (let dx = -12; dx <= 12 && sent < 5; dx++) for (let dy = -12; dy <= 12 && sent < 5; dy++){
      const fid = ((y + dy + 800) % 800) * 800 + ((x + dx + 800) % 800);
      const t = require(SERVER + '/src/game/world').tileAt(G.store, fid);
      if (t.type !== 12) continue;
      const r = await d.call('army.newArmy', { castleId: city.id, newArmyBean: { targetPoint: fid, missionType: 3, troops: { scouter: 10 }, resource: {}, heroId: 0, restTime: 0 } });
      note(r, 'scout'); if (r.ok === 1) sent++;
    }
  }
  console.log(`busy lord ready: ${ok} commands ok`, JSON.stringify(fail));
  d.sock.destroy();
  console.log(`server on http://127.0.0.1:${http}/play/ (lord Busy, password pw)`);
})().catch(e => { console.error(e); process.exit(1); });
