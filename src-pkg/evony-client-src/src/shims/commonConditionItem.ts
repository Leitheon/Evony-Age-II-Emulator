// com.evony.util.ConditionItem: one row of a condition list (ConditionTooltip, EquipConditionTooltip): what's
// needed (request), what the city has (current) and the colour style (tabContent2 met / tabContent3 not met).
// The resource rows read the city's resources now (the Flash client bound them to the live amounts).
import { ItemEumDefine, TechEumDefine, BuildingEumDefine } from './eum';
import { msg } from '../data/client';
import { game, curCastle } from '../state/game';
import { liveResource } from './resources';

export interface ConditionItem { name: string; request: string; current: unknown; styleName?: string }
export const MATCH_FONT_COLOR = 'tabContent3', NO_MATCH_FONT_COLOR = 'tabContent2';
const flag = (ok: boolean | undefined) => (!ok ? MATCH_FONT_COLOR : NO_MATCH_FONT_COLOR);
const res = (name: string, key: 'food' | 'wood' | 'stone' | 'iron' | 'gold') => (req: number): ConditionItem => {
  const have = Math.floor((liveResource(curCastle()) as any)?.[key] ?? 0);
  return { name: msg(name), request: String(Math.trunc(req)), current: have, styleName: req > have ? MATCH_FONT_COLOR : NO_MATCH_FONT_COLOR };
};
export const ConditionItem = {
  building: (b: any): ConditionItem => ({ name: msg('建筑'), request: BuildingEumDefine.getName(b.typeId) + '(' + msg('等级（简）') + b.level + ')', current: msg('等级（简）') + b.curLevel, styleName: flag(b.successFlag) }),
  item: (b: any): ConditionItem => ({ name: msg('宝物'), request: (ItemEumDefine.getItemEum(b.id)?.name ?? 'Unknow') + '(' + b.num + ')', current: b.curNum, styleName: flag(b.successFlag) }),
  tech: (b: any): ConditionItem => ({ name: msg('科技'), request: (TechEumDefine.getTechEumByType(b.id)?.name ?? '') + '(' + msg('等级（简）') + b.level + ')', current: msg('等级（简）') + b.curLevel, styleName: flag(b.successFlag) }),
  food: res('粮食', 'food'), wood: res('木材', 'wood'), stone: res('石料', 'stone'), iron: res('铁矿', 'iron'), gold: res('黄金', 'gold'),
  population: (n: number): ConditionItem => ({ name: msg('人口'), request: String(n), current: (curCastle()?.resource as any)?.curPopulation }),
  equipTechBuild(o: { name: string; typeId: string | number; lev: string | number }): ConditionItem {
    let lv = 0; for (const b of curCastle()?.buildings ?? []) if (b.typeId === Number(o.typeId) && (b.level ?? 0) > lv) lv = b.level ?? 0;
    return { name: msg('建筑'), request: o.name + '(' + msg('等级（简）') + o.lev + ')', current: msg('等级（简）') + lv, styleName: lv >= Number(o.lev) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
  },
  equipTechItem(o: { name: string; id: string; num: string | number }): ConditionItem {
    const have = game.get().items.find(i => i.id === o.id)?.count ?? 0;
    return { name: o.name, request: String(o.num), current: have, styleName: have >= Number(o.num) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
  },
  equipTechTreasure(o: { name: string; id: string; num: string | number }): ConditionItem {
    const have = game.get().items.find(i => i.id === o.id)?.count ?? 0;
    return { name: msg('宝物'), request: o.name + '(' + o.num + ')', current: have, styleName: have >= Number(o.num) ? NO_MATCH_FONT_COLOR : MATCH_FONT_COLOR };
  },
};
// ConditionTooltip.setBean: a ConditionBean's rows
export function conditionRows(c: any): ConditionItem[] {
  const out: ConditionItem[] = [];
  if (!c) return out;
  for (const b of c.buildings ?? []) out.push(ConditionItem.building(b));
  for (const b of c.items ?? []) out.push(ConditionItem.item(b));
  for (const b of c.techs ?? []) out.push(ConditionItem.tech(b));
  if (c.food > 0) out.push(ConditionItem.food(c.food));
  if (c.wood > 0) out.push(ConditionItem.wood(c.wood));
  if (c.stone > 0) out.push(ConditionItem.stone(c.stone));
  if (c.iron > 0) out.push(ConditionItem.iron(c.iron));
  if (c.gold > 0) out.push(ConditionItem.gold(c.gold));
  return out;
}
