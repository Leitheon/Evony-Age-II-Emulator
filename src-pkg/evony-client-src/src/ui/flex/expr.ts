// Evaluates the Flash client's own binding expressions (kept in the layouts) the way Flex did:
//   Lang.msg("等待队列") + ": " + this.remainAmount + "/" + (this.buildingBean.level - this.produceAmount)
// A window's code supplies the variables (remainAmount, buildingBean...); beans are wrapped so the client's
// ArrayCollection accessors work on plain JSON (castle.buildingsArray, player.getCastles(0)).
import constants from '../../data/constants.json';
import { msg } from '../../data/client';
import { timeToString, formatInt, two } from '../../state/clock';
import { game, curCastle, serverNow } from '../../state/game';
import * as eum from '../../shims/eum';
import * as factory from '../../shims/factory';

const C = constants as Record<string, Record<string, unknown>>;
const cache = new Map<string, ((scope: object) => unknown) | null>();
const warned = new Set<string>();

// AS3 -> JS for an expression.
export function toJs(expr: string){
  return expr
    .replace(/\bthis\b/g, '__this')
    .replace(/\s+as\s+[A-Z][\w.]*/g, '')
    .replace(/\b(int|uint)\(/g, '__int(')
    .replace(/\bis\s+[A-Z][\w.]*/g, '!== undefined');
}

export function compile(expr: string){
  let f = cache.get(expr);
  if (f === undefined){
    try { f = new Function('scope', `with (scope) { return (${toJs(expr)}); }`) as (s: object) => unknown; }
    catch (e){ f = null; if (!warned.has(expr)){ warned.add(expr); console.warn('binding not understood:', expr); } }
    cache.set(expr, f);
  }
  return f;
}

// ---------- beans as the Flash client saw them ----------
const wraps = new WeakMap<object, any>();
export function asBean<T>(o: T): any {
  if (o == null || typeof o !== 'object') return o;
  const hit = wraps.get(o as object); if (hit) return hit;
  const p = new Proxy(o as any, {
    get(t, k){
      if (typeof k !== 'string') return t[k];
      if (k in t) return asBean(t[k]);
      // fooArray -> foo (an ArrayCollection in the Flash client)
      if (k.endsWith('Array') && k.length > 5){ const base = k.slice(0, -5); if (base in t || !Array.isArray(t)) return asBean(t[base] ?? []); }
      // getFoo(i) -> foo[i]
      const g = /^get([A-Z]\w*)$/.exec(k);
      if (g){ const n = g[1][0].toLowerCase() + g[1].slice(1); if (Array.isArray(t[n])) return (i: number) => asBean(t[n][i]); }
      if (k === 'getItemAt' && Array.isArray(t)) return (i: number) => asBean(t[i]);
      return undefined;
    },
  });
  wraps.set(o as object, p);
  return p;
}

// ---------- the client's helpers, as far as bindings use them ----------
export const UIUtil = {
  FormatInt: formatInt, timeToString, FormatTwoString: two,
  getRemainTime: (endSec: number) => timeToString(endSec - serverNow() / 1000 + 1),
  isInnerBuilding: (p: number) => p < 1000,
  getFinishDate: (sec: number) => { const d = new Date(sec * 1000); return `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`; },
  isBuildingDestroy: (b: any) => b?.status === 0 && b?.level === 0,
  myLabelFunction: (row: any, col: any) => (col?.dataField === 'prestige' ? formatInt(row?.prestige) : col?.dataField === 'honor' ? formatInt(row?.honor) : '0'),
};
export const Context = {
  getInstance: () => ({
    getCurCastle: () => asBean(curCastle()),
    get curCastle(){ return asBean(curCastle()); },
    getPlayerBean: () => { const g = game.get(); return asBean({ ...g.player, playerInfo: g.info, castles: g.castles, items: g.items, buffs: g.buffs, selfArmys: g.selfArmys, friendArmys: g.friendArmys, enemyArmys: g.enemyArmys,
      newMailCount: g.newMail.count, newReportCount: g.newReport.count, currentTime: Date.now() - g.timeDiff }); },
    getTimeDiff: () => game.get().timeDiff,
    needUserGuide: false, bVisitor: false, facebookUser: false, isBuildHelp: false, need_QuestGuid: false, need_speedSound: false,
    isItemEnough: (id: string, n = 1) => game.get().items.some(i => i.id === id && (i.count ?? 0) >= n),
    getBuildingObjByPosision: (pos: number) => asBean((curCastle()?.buildings ?? []).find(b => b.positionId === pos) ?? null),
  }),
};
const GuideStep = { getInstance: () => ({ currentStep: 999, townTask: false, cityTask: false, hideViewHere: true }) };
// GameConfig: the launch settings (config2.xml), read once at start; ButtonFlag (true by default, as in GameConfig.as)
// shows the "Buy Game Coins" buttons in My Items and the Shop
const GameConfig = { instance: { serverID: 'local', strLanguage: 'English', Facebook: 0, iFbFlag: 0, debugMode: false, enableBuildingQueue: true, ButtonFlag: true, multiLanguage: false, homePage: location.origin + '/' } as Record<string, any> };
fetch(new URL('/config2.xml', location.href)).then(r => (r.ok ? r.text() : '')).then(t => {
  if (!t) return;
  const doc = new DOMParser().parseFromString(t, 'text/xml'), v = (k: string) => doc.getElementsByTagName(k)[0]?.textContent ?? '';
  const g = GameConfig.instance;
  if (v('serverID')) g.serverID = v('serverID');
  if (v('homePage')) g.homePage = v('homePage');
  if (v('ButtonFlag')) g.ButtonFlag = v('ButtonFlag') === 'true';
  if (v('Language')) g.strLanguage = v('Language');
  if (v('MultiLanguage')) g.multiLanguage = v('MultiLanguage') === 'true';
  if (v('Facebook')) g.Facebook = g.iFbFlag = Number(v('Facebook')) || 0;
}).catch(() => {});

const BASE: Record<string, unknown> = {
  ...eum, ...factory,
  // flash.filters (bound as "[new GlowFilter(16777215,1,4,4,8,1,false,false)]"): plain objects the renderer reads
  GlowFilter: function GlowFilter(this: any, color = 0xff0000, alpha = 1, blurX = 6, blurY = 6, strength = 2, quality = 1, inner = false, knockout = false){ Object.assign(this, { $type: 'GlowFilter', color, alpha, blurX, blurY, strength, quality, inner, knockout }); },
  DropShadowFilter: function DropShadowFilter(this: any, distance = 4, angle = 45, color = 0, alpha = 1, blurX = 4, blurY = 4, strength = 1, quality = 1, inner = false, knockout = false){ Object.assign(this, { $type: 'DropShadowFilter', distance, angle, color, alpha, blurX, blurY, strength, quality, inner, knockout }); },
  Lang: { msg }, UIUtil, Context, GuideStep, GameConfig, Math, String, Number, Boolean, Array, isNaN, parseInt, parseFloat,
  __int: (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : 0; },
  undefined, null: null, NaN, Infinity,
};

// Evaluate expr with the window's variables (vars) and the component itself (self) as `this`; ids(name) gives a
// component's current properties when the expression names one (skip_btn.visible).
export function evaluate(expr: string, vars: Record<string, unknown>, self: unknown = vars, ids?: (name: string) => unknown){
  const f = compile(expr); if (!f) return undefined;
  const scope = new Proxy({} as Record<string, unknown>, {
    has: (t, k) => typeof k === 'string' && k !== 'scope',
    get(t, k){
      if (typeof k !== 'string') return undefined;
      if (k === '__this') return ids ? new Proxy(self as object, { get: (t: any, p) => (typeof p === 'string' && !(p in t) ? ids(p) ?? undefined : asBean(t[p])) }) : asBean(self);
      if (k in vars) return asBean(vars[k]);
      if (ids){ const c = ids(k); if (c !== undefined) return c; }
      if (k in BASE) return BASE[k];
      if (k in C) return C[k];
      return undefined;
    },
  });
  try { return f(scope); }
  catch (e){ return undefined; }
}
