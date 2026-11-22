// The game state the Flash client keeps in Context.as: the player bean from the login, its cities, and the current
// city; and Context's handlers for the server's pushes, ported one for one (the same add / delete / update rules).
import { createStore, bus } from './store';
import { net } from '../net/socket';
import type { PlayerBean, CastleBean, BuildingBean, BuildingQueueBean, HeroBean, ItemBean, BuffBean, ArmyBean, PlayerInfoBean } from '../net/protocol';

export const UPDATE = { ADD: 0, DELETE: 1, UPDATE: 2 } as const;
export const HERO_KING_QUEEN = 2;
export const QUEUE = { ADD: 1, UPDATE: 2, REMOVE: 3, REMOVED_WITHOUT_BUILD: 4 } as const;

export interface GameState {
  player: PlayerBean | null;
  info: PlayerInfoBean | null;
  castles: CastleBean[];
  curCastleId: number;
  items: ItemBean[];
  buffs: BuffBean[];
  selfArmys: ArmyBean[];
  friendArmys: ArmyBean[];
  enemyArmys: ArmyBean[];
  newMail: { count: number; inbox: number; system: number };
  newReport: { count: number; army: number; trade: number; scout: number; other: number };
  timeDiff: number;   // Date.now() minus the server's clock
}

export const game = createStore<GameState>({
  player: null, info: null, castles: [], curCastleId: 0, items: [], buffs: [], selfArmys: [], friendArmys: [], enemyArmys: [],
  newMail: { count: 0, inbox: 0, system: 0 }, newReport: { count: 0, army: 0, trade: 0, scout: 0, other: 0 }, timeDiff: 0,
});

// The server's time now (ms), as the Flash client keeps it: its clock at login plus the time since.
export const serverNow = () => Date.now() - game.get().timeDiff;
export const curCastle = (s = game.get()) => s.castles.find(c => c.id === s.curCastleId) ?? null;
export const castleById = (id: number, s = game.get()) => s.castles.find(c => c.id === id) ?? null;

// The resources in a castle bean are as of when it arrived; liveResource() counts on from there.
const stamp = (c: CastleBean): CastleBean => (c.resource ? ({ ...c, resourceAt: Date.now() } as CastleBean) : c);
export function setPlayer(p: PlayerBean){
  const castles = (p.castles ?? []).map(stamp);
  const first = castles.reduce<CastleBean | null>((m, c) => (!m || (c.id ?? 0) < (m.id ?? 0) ? c : m), null);
  game.set({
    player: p, info: p.playerInfo ?? null, castles, curCastleId: first?.id ?? 0, items: p.items ?? [], buffs: p.buffs ?? [],
    selfArmys: p.selfArmys ?? [], friendArmys: p.friendArmys ?? [], enemyArmys: p.enemyArmys ?? [],
    newMail: { count: p.newMailCount ?? 0, inbox: p.newMaileCount_inbox ?? 0, system: p.newMaileCount_system ?? 0 },
    newReport: { count: p.newReportCount ?? 0, army: p.newReportCount_army ?? 0, trade: p.newReportCount_trade ?? 0, scout: p.newReportCount_scout ?? 0, other: p.newReportCount_other ?? 0 },
    timeDiff: Date.now() - (p.currentTime ?? Date.now()),
  });
  bus.emit('login');
}
export function setCurCastle(id: number){ if (game.get().curCastleId !== id){ game.set({ curCastleId: id }); bus.emit('castleChange', id); } }

// Replace castle id with f(castle) (a new object), keeping the list's order.
function updateCastle(id: number, f: (c: CastleBean) => CastleBean | null){
  game.set(s => {
    const i = s.castles.findIndex(c => c.id === id); if (i < 0) return {};
    const next = f(s.castles[i]); if (!next) return {};
    const castles = s.castles.slice(); castles[i] = next; return { castles };
  });
}
// The add / delete / update rule Context.as applies to a city's lists (trades, fields, transing trades).
function applyList<T extends { id?: number }>(list: T[] | undefined, type: number, bean: T, key: (x: T) => unknown = x => x.id): T[] {
  const l = (list ?? []).slice();
  if (type === UPDATE.ADD){ l.push(bean); return l; }
  const i = l.findIndex(x => key(x) === key(bean));
  if (i < 0) return l;
  if (type === UPDATE.DELETE) l.splice(i, 1); else l[i] = { ...l[i], ...bean };
  return l;
}

export const isInner = (pos: number) => pos < 1000;   // UIUtil.isInnerBuilding: below OUTSIDE_BUILDING_ADDITION (Town Hall -1, Walls -2)

// ---------- pushes (Context.as) ----------
export function listen(){
  net.on('server.ResourceUpdate', d => updateCastle(d.castleId, c => ({ ...c, resource: d.resource, resourceAt: Date.now() } as CastleBean)));
  net.on('server.TroopUpdate', d => updateCastle(d.caslteId ?? d.castleId, c => ({ ...c, troop: { ...c.troop, ...d.troop } })));
  net.on('server.FortificationsUpdate', d => updateCastle(d.castleId, c => ({ ...c, fortification: { ...c.fortification, ...d.fortification } })));
  net.on('server.BuildComplate', d => {
    const b: BuildingBean = d.buildingBean;
    let what = '';
    updateCastle(d.castleId, c => {
      const list = (c.buildings ?? []).slice();
      const i = list.findIndex(x => x.positionId === b.positionId);
      const destroyed = b.status === 0 && (b.level ?? 0) === 0;
      if (i < 0){ if (!destroyed) list.push(b); }
      else if (destroyed) list.splice(i, 1);
      else {
        const old = list[i];
        if (old.status !== b.status && b.status === 0) what = (b.level ?? 0) !== 1 ? 'upgrade' : 'build';
        list[i] = { ...old, ...b };
      }
      return { ...c, buildings: list };
    });
    const c = castleById(d.castleId);
    if (what && c){
      const html = what === 'build'
        ? `<FONT COLOR='#FF0000'>${c.name}</FONT>'s <FONT COLOR='#0066FF'>${b.name}</FONT> build successfully！`
        : `<FONT COLOR='#FF0000'>${c.name}</FONT>'s <FONT COLOR='#0066FF'>${b.name}</FONT> upgrade to <FONT COLOR='#FF0000'>LV ${b.level}</FONT> successfully！`;
      bus.emit('finishInfo', html);
    }
    bus.emit('building', d.castleId, b, isInner(b.positionId ?? 0));
  });
  net.on('server.BuildingQueueUpdate', d => {
    const q: BuildingQueueBean = d.buildingQueueBean;
    updateCastle(d.castleId, c => {
      const l = (c.buildingQueues ?? []).slice();
      if (q.status === QUEUE.ADD) l.push(q);
      else { const i = l.findIndex(x => x.id === q.id); if (i >= 0){ if (q.status === QUEUE.UPDATE) l[i] = q; else l.splice(i, 1); } }
      return { ...c, buildingQueues: l };
    });
    if (q.status === QUEUE.REMOVED_WITHOUT_BUILD){
      const c = castleById(d.castleId);
      bus.emit('finishInfo', `<FONT COLOR='#FF0000'>${c?.name}</FONT>'s <FONT COLOR='#0066FF'>${q.name}</FONT><FONT COLOR='#FF0000'> LV.${q.level} building queue canceled for requirement not met！</FONT>`);
    }
    bus.emit('buildingQueue', d.castleId, q);
  });
  net.on('server.HeroUpdate', d => updateCastle(d.castleId, c => {
    const h: HeroBean = d.hero, l = (c.heros ?? []).slice();
    if (d.updateType === UPDATE.ADD){ if (h.isHero === HERO_KING_QUEEN) l.unshift(h); else l.push(h); }
    else { const i = l.findIndex(x => x.id === h.id); if (i >= 0){ if (d.updateType === UPDATE.UPDATE) l[i] = { ...l[i], ...h }; else l.splice(i, 1); } }
    return { ...c, heros: l };
  }));
  net.on('server.CastleUpdate', d => {
    const cb: CastleBean = d.castleBean;
    if (d.updateType === UPDATE.ADD){ game.set(s => ({ castles: [...s.castles, stamp(cb)] })); bus.emit('castleAdded', cb); return; }
    if (d.updateType === UPDATE.DELETE){
      game.set(s => ({ castles: s.castles.filter(c => c.id !== cb.id) }));
      const s = game.get();
      if (s.curCastleId === cb.id && s.castles.length) setCurCastle(s.castles.reduce((m, c) => ((c.id ?? 0) < (m.id ?? 0) ? c : m)).id!);
      bus.emit('castleRemoved', cb);
      return;
    }
    // (an update: the Flash client takes only these from it, but the server sends the whole bean)
    updateCastle(cb.id!, c => (cb.resource ? stamp({ ...c, ...cb }) : { ...c, ...cb }));
  });
  net.on('server.CastleFieldUpdate', d => updateCastle(d.castleId, c => ({ ...c, fields: applyList(c.fields, d.updateType, d.bean) })));
  net.on('server.TradesUpdate', d => updateCastle(d.castleId, c => ({ ...c, trades: applyList(c.trades, d.updateType, d.tradeBean) })));
  net.on('server.TransingTradeUpdate', d => updateCastle(d.castleId, c => ({ ...c, transingTrades: applyList(c.transingTrades, d.updateType, d.bean) })));
  net.on('server.ColonyUpdate', d => updateCastle(d.castleId, c => ({ ...c, colonyBeans: d.colonyBeans ?? [] })));
  net.on('server.MercenaryUpdate', d => updateCastle(d.castleId, c => {
    const l = (c.mercenaryBeans ?? []).slice(), m = d.mercenaryBean;
    if (m.status === 1) l.push(m); else { const i = l.findIndex(x => x.castleId === m.castleId); if (i >= 0) l.splice(i, 1); }
    return { ...c, mercenaryBeans: l };
  }));
  net.on('server.PlayerInfoUpdate', d => game.set(s => ({ info: { ...s.info, ...d.playerInfo } })));
  net.on('server.ItemUpdate', d => game.set(s => {
    const items = s.items.slice();
    for (const it of d.items ?? []){ const i = items.findIndex(x => x.id === it.id); if (i >= 0) items[i] = { ...items[i], count: it.count }; else items.push(it); }
    return { items };
  }));
  net.on('server.PlayerBuffUpdate', d => game.set(s => ({ buffs: applyList(s.buffs as any[], d.updateType, d.buffBean, (x: any) => x.typeId) as BuffBean[] })));
  net.on('server.SelfArmysUpdate', d => game.set({ selfArmys: d.armys ?? [] }));
  net.on('server.FriendArmysUpdate', d => game.set({ friendArmys: d.armys ?? [] }));
  net.on('server.EnemyArmysUpdate', d => game.set({ enemyArmys: d.armys ?? [] }));
  net.on('server.NewMail', d => game.set({ newMail: { count: d.count ?? 0, inbox: d.count_inbox ?? 0, system: d.count_system ?? 0 } }));
  net.on('server.NewReport', d => game.set({ newReport: { count: d.count ?? 0, army: d.army_count ?? 0, trade: d.trade_count ?? 0, scout: d.scout_cout ?? 0, other: d.other_count ?? 0 } }));
}
