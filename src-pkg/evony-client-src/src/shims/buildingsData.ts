// Data helpers for the building windows (task "buildings"): com.evony.factory.ItemManager's item lists,
// com.evony.util.ConditionItem (a condition's rows for the tooltips), ProduceBuildingResourceData (the cost rows of
// the build / demolish windows), and strings the client's code holds outside Lang (read from the player's own
// EvonyClient1921.swf, not copied here).
import { msg, clientSwf } from '../data/client';
import { curCastle, game } from '../state/game';
import { liveResource } from './resources';
import { BuildingEumDefine, TechEumDefine, ItemEumDefine } from './eum';
import type { ConditionBean } from '../net/protocol';

// ---------- ItemManager ----------
export const ItemManager = {
  speedItemArray: ['consume.2.a', 'consume.2.b', 'consume.2.b.1', 'consume.2.c', 'consume.2.c.1', 'consume.2.d', 'player.speedup.1'],
  speedBuildingDemotionArray: ['player.destroy.1.a'],
  speedArmyArray: ['player.troop.1.b'],
  speedDefenceArray: ['player.fort.1.c'],
  speedDealArray: ['consume.transaction.1'],
  incFoodItemArray: ['player.resinc.1', 'player.resinc.1.b'],
  incWoodItemArray: ['player.resinc.2', 'player.resinc.2.b'],
  incStoneItemArray: ['player.resinc.3', 'player.resinc.3.b'],
  incIronItemArray: ['player.resinc.4', 'player.resinc.4.b'],
  supportItemArray: ['player.heart.1.a'],
  populationItemArray: ['player.pop.1.a'],
  abondonColonyItemArray: ['instant.handover'],
  goldItemArray: ['player.gold.1.a', 'player.gold.1.b'],
  heroExpItemArray: ['player.experience.1.a', 'player.experience.1.b', 'player.experience.1.c'],
  heroStrItemArray: ['hero.item.Tea', 'hero.item.Lugui_Wine', 'hero.item.Panax_ginseng', 'hero.item.Essential_Oil'],
  jewelryItemArray: ['hero.loyalty.1', 'hero.loyalty.2', 'hero.loyalty.3', 'hero.loyalty.4', 'hero.loyalty.5', 'hero.loyalty.6', 'hero.loyalty.7', 'hero.loyalty.8', 'hero.loyalty.9'],
  // (Lang keys: Lang.msg(heroPosArray[pos - 1]) names an equipment slot)
  heroPosArray: ['头部', '胸部', '武器', '盾牌', '腿部', '饰品', '戒指', '坐骑', '颈部', '肩部', '背部', '腕部', '腰部', '饰品', '戒指', '脚部'],
  trickMineCastleArray: ['player.trick.cmjb', 'player.trick.kcj', 'player.trick.pzyy', 'player.trick.jbqy', 'player.trick.adcc'],
  trickCastleItemArray: ['player.trick.yyhz', 'player.trick.tblj', 'player.trick.smmf', 'player.trick.bxez', 'player.trick.chdj', 'player.trick.zsmj', 'player.trick.wwjz', 'player.trick.fslc', 'player.trick.mrj', 'player.trick.lywh'],
  trickItemArray: ['player.trick.jctq', 'player.trick.qlbx', 'player.trick.xzxs', 'player.trick.yqxg'],
  trickOtherItemArray: ['player.trick.bmjs', 'player.trick.gmdg', 'player.trick.ydsr'],
};

// The player's ItemBean for an item (getItemBeanFromPlayer), and how many they hold.
export const itemBean = (id: string) => game.get().items.find(i => i.id === id) ?? null;
export const itemCount = (id: string) => itemBean(id)?.count ?? 0;

// ---------- ConditionItem ----------
export const MATCH_FONT_COLOR = 'tabContent3', NO_MATCH_FONT_COLOR = 'tabContent2';
export interface CondRow { name: string; request: string; current: any; styleName: string }
const lv = () => msg('等级（简）');
const resRow = (key: string, need: number, have: number): CondRow => ({ name: msg(key), request: String(need), current: Math.floor(have), styleName: need > Math.floor(have) ? MATCH_FONT_COLOR : NO_MATCH_FONT_COLOR });
// ConditionTooltip.setBean: buildings, items, research, then food, lumber, stone, iron, gold.
export function conditionRows(c: ConditionBean | null | undefined): CondRow[] {
  const rows: CondRow[] = [];
  if (!c) return rows;
  for (const b of c.buildings ?? []) rows.push({ name: msg('建筑'), request: `${BuildingEumDefine.getName(b.typeId ?? 0)}(${lv()}${b.level})`, current: lv() + b.curLevel, styleName: b.successFlag ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR });
  for (const i of c.items ?? []) rows.push({ name: msg('宝物'), request: `${ItemEumDefine.getItemEum(i.id ?? '')?.name ?? 'Unknow'}(${i.num})`, current: i.curNum, styleName: i.successFlag ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR });
  for (const t of c.techs ?? []) rows.push({ name: msg('科技'), request: `${TechEumDefine.getTechEumByType(t.id ?? 0)?.name ?? ''}(${lv()}${t.level})`, current: lv() + t.curLevel, styleName: t.successFlag ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR });
  const r = liveResource(curCastle());
  if ((c.food ?? 0) > 0) rows.push(resRow('粮食', c.food!, r?.food ?? 0));
  if ((c.wood ?? 0) > 0) rows.push(resRow('木材', c.wood!, r?.wood ?? 0));
  if ((c.stone ?? 0) > 0) rows.push(resRow('石料', c.stone!, r?.stone ?? 0));
  if ((c.iron ?? 0) > 0) rows.push(resRow('铁矿', c.iron!, r?.iron ?? 0));
  if ((c.gold ?? 0) > 0) rows.push(resRow('黄金', c.gold!, r?.gold ?? 0));
  return rows;
}
// ConditionItem.equipTechBuild / equipTechTreasure / equipTechItem (the Workshop's conditions)
export function equipTechBuildRow(x: { name: string; typeId: string; lev: string }): CondRow {
  let have = 0;
  for (const b of curCastle()?.buildings ?? []) if (String(b.typeId) === String(x.typeId) && (b.level ?? 0) > have) have = b.level ?? 0;
  return { name: msg('建筑'), request: `${x.name}(${lv()}${x.lev})`, current: lv() + have, styleName: have >= Number(x.lev) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
}
export function equipTechTreasureRow(x: { name: string; id: string; num: string }): CondRow {
  const have = itemCount(x.id);
  return { name: msg('宝物'), request: `${x.name}(${x.num})`, current: have, styleName: have >= Number(x.num) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
}
export function equipTechItemRow(x: { name: string; id: string; num: string }): CondRow {
  const have = itemCount(x.id);
  return { name: x.name, request: x.num, current: have, styleName: have >= Number(x.num) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
}

// ---------- ProduceBuildingResourceData ----------
export interface CostRow { typeName: string; needAmount: number; currentAmount: number }
type Res = 'food' | 'wood' | 'stone' | 'iron';
const COST_NAMES: Record<Res, string> = { food: '消耗粮食', wood: '消耗木材', stone: '消耗石料', iron: '消耗铁锭' };
export class ProduceBuildingResourceData {
  private keys: Res[] = [];
  private need: Record<Res, number> = { food: 0, wood: 0, stone: 0, iron: 0 };
  private cur: Record<Res, number> = { food: 0, wood: 0, stone: 0, iron: 0 };
  constructor(private c: ConditionBean | null | undefined){
    if (!c) return;
    const r = liveResource(curCastle());
    for (const k of ['food', 'wood', 'stone', 'iron'] as const) if ((c[k] ?? 0) > 0){ this.keys.push(k); this.cur[k] = Math.floor(r?.[k] ?? 0); }
  }
  // (a new list each time it changes, so the grid redraws)
  dataArray: CostRow[] = [];
  private rebuild(){ this.dataArray = this.keys.map(k => ({ typeName: msg(COST_NAMES[k]), needAmount: this.need[k], currentAmount: this.cur[k] })); }
  reCalcDataArray(n: number){ if (n === 0) n = 1; for (const k of this.keys) this.need[k] = n * (this.c?.[k] ?? 0); this.rebuild(); }
  reCalcDataArrayForDisband(n: number){ if (n === 0) n = 1; for (const k of this.keys) this.need[k] = Math.trunc(n * (this.c?.[k] ?? 0) * 0.3); this.rebuild(); }
  // the most the city's resources allow, keeping a twentieth (at most 10,000) of each
  calcMaxProduce(){
    const r = liveResource(curCastle()); let m = Number.MAX_VALUE;
    for (const k of ['food', 'wood', 'stone', 'iron'] as const){
      const need = this.c?.[k] ?? 0; if (need > 0){ const a = r?.[k] ?? 0; m = Math.min(m, (a - (a / 20 < 10000 ? a / 20 : 10000)) / need); }
    }
    return m | 0;   // (int(): Number.MAX_VALUE, no costs at all, is 0)
  }
}

// ---------- strings in the client's code ----------
// A string constant of EvonyClient1921.swf's ActionScript that starts with `prefix` (its ABC constant pool), for the
// few texts the client's code holds outside Lang. '' when the client has none.
const abcCache = new Map<string, string>();
export function abcString(prefix: string): string {
  const hit = abcCache.get(prefix); if (hit !== undefined) return hit;
  let found = '';
  try {
    const want = new TextEncoder().encode(prefix);
    for (const t of clientSwf().tags){
      if (t.code !== 82 && t.code !== 72) continue;
      const d = t.data;
      for (let i = d.indexOf(want[0]); i >= 0 && i < d.length; i = d.indexOf(want[0], i + 1)){
        let ok = true; for (let j = 1; j < want.length; j++) if (d[i + j] !== want[j]){ ok = false; break; }
        if (!ok) continue;
        // the u30 length just before the string
        for (let k = 1; k <= 5 && !found; k++){
          let v = 0, shift = 0, p = i - k, end = -1;
          for (let q = 0; q < 5 && p + q < i; q++){ const b = d[p + q]; v |= (b & 0x7f) << shift; shift += 7; if (!(b & 0x80)){ end = p + q + 1; break; } }
          if (end === i && v >= want.length && i + v <= d.length) found = new TextDecoder().decode(d.subarray(i, i + v));
        }
        if (found) break;
      }
      if (found) break;
    }
  } catch { found = ''; }
  abcCache.set(prefix, found);
  return found;
}
