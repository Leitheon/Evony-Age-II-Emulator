// PLayerBuffBar.refreshBuff: the buffs the bar at the top shows: the lord's buffs (without the hidden ones), the
// "build two buildings at once" buff of a lord's first three days, some of the current city's own buffs, and one
// icon for each family of stacking buffs (the latest one's time and text).
import { game, curCastle } from '../../state/game';
import { BuffManager } from '../../shims/factory';
import { castleBuffs, frames } from './framesStore';
import { judgeTime } from './util';
import type { BuffBean } from '../../net/protocol';

const CASTLE_BUFFS = ['IncArmyActionTimeBuff', 'ReduceallheropropertyBuff', 'KillAllPeopleBuff', 'ForceopenclosegateBuff', 'ForceopenclosegateBuffCooldownBuff', 'HauntedCastleBuf'];
const UNION = ['ReduceArmyActionBuff', 'ArmyStaminaBuff', 'IncAllHeroPropertyBuff', 'IncArmyActionTimeBuff', 'ReduceallheropropertyBuff'];

function unionBuff(list: BuffBean[], prefix: string){
  let one: BuffBean | null = null;
  for (const b of list){
    if ((b.typeId ?? '').indexOf(prefix) !== 0) continue;
    if (!one) one = { ...b, typeId: prefix };
    else if ((b.endTime ?? 0) > (one.endTime ?? 0)){ one.endTime = b.endTime; one.descName = b.descName; }
  }
  const rest = list.filter(b => (b.typeId ?? '').indexOf(prefix) !== 0);
  if (one) rest.push(one);
  return rest;
}

let cache: { key: unknown[]; v: BuffBean[] } | null = null;
export function barBuffs(): BuffBean[] {
  const s = game.get(), c = curCastle(s), cb = c ? castleBuffs(c.id ?? 0) : [];
  const key = [s.buffs, cb, s.info?.createrTime, Math.floor(Date.now() / 60000)];
  if (cache && cache.key.every((k, i) => k === key[i])) return cache.v;
  let list: BuffBean[] = BuffManager.buffFilter(s.buffs ?? []).slice();
  if (judgeTime() < 3){
    const created = Number(s.info?.createrTime ?? 0);
    list.push({ typeId: 'doubleBuilding', descName: 'Can build two buildings at one time.', endTime: 3 * 24 * 3600 * 1000 + created - s.timeDiff });
  }
  // Context.bVictor: the top-votes privilege
  if (list.some(b => b.typeId === 'TopeVotesPrivilegeBuf') && !frames.get().bVictor) frames.set({ bVictor: true });
  for (const b of cb) if (CASTLE_BUFFS.some(t => (b.typeId ?? '').indexOf(t) !== -1)) list.push(b);
  for (const u of UNION) list = unionBuff(list, u);
  cache = { key, v: list };
  return list;
}
