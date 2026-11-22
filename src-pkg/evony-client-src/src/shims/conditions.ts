// UIUtil's condition checks: are a ConditionBean's buildings/items/research met, and does the city have the
// resources it asks for (the Flash client's own rules for enabling Upgrade, Build, Train, Research).
import type { ConditionBean } from '../net/protocol';
import { curCastle, game } from '../state/game';
import { liveResource } from './resources';
import { ItemEumDefine } from './eum';

export function isConditionMatch(c: ConditionBean | null | undefined){
  if (!c) return false;
  for (const l of [c.buildings, c.items, c.techs] as any[]) for (const x of l ?? []) if (!x.successFlag) return false;
  return true;
}
export function isResourceConditionMatch(c: ConditionBean | null | undefined){
  if (!c) return false;
  const r = liveResource(curCastle());
  if (!r) return false;
  if ((c.gold ?? 0) > r.gold && (c.gold ?? 0) > 0) return false;
  for (const k of ['food', 'wood', 'iron', 'stone'] as const) if ((c[k] ?? 0) > r[k] && (c[k] ?? 0) > 0) return false;
  return true;
}
// UIUtil.checkItemEx: holds at least n of an item. checkItem: or can buy them with coins.
export function checkItemEx(id: string, n = 1){ return game.get().items.some(i => i.id === id && (i.count ?? 0) >= n); }
export function checkItem(id: string, n = 1){ return checkItemEx(id, n) || (game.get().info?.medal ?? 0) >= (ItemEumDefine.getItemEum(id)?.price ?? Infinity) * n; }
export const isItemEnough = checkItemEx;
