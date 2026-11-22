// A city's resources right now. The server sends the stock and the hourly rates (ResourceUpdate); the Flash client
// added rate/3600 every second (Context.timerHandler); here the amount is worked out when it's read.
import type { CastleBean } from '../net/protocol';

export interface Live { food: number; wood: number; stone: number; iron: number; gold: number }
export function liveResource(c: CastleBean | null | undefined, now = Date.now()): Live | null {
  const r: any = c?.resource; if (!r) return null;
  const at = (c as any).resourceAt ?? (c as any).loadedAt ?? now, h = Math.max(0, (now - at) / 3600000);
  const grow = (x: any, rate: number) => {
    const a = Number(x?.amount ?? 0), max = Number(x?.max ?? Infinity);
    if (a < max || rate < 0) return Math.max(0, Math.min(a < max ? max : a, a + rate * h));
    return a;
  };
  const foodRate = Number(r.food?.increaseRate ?? 0) - Number(r.troopCostFood ?? 0) + Number(r.colonyFood ?? 0) + Number(r.supplyFood ?? 0);
  return { food: grow(r.food, foodRate), wood: grow(r.wood, Number(r.wood?.increaseRate ?? 0)), stone: grow(r.stone, Number(r.stone?.increaseRate ?? 0)), iron: grow(r.iron, Number(r.iron?.increaseRate ?? 0)), gold: Number(r.gold ?? 0) };
}
