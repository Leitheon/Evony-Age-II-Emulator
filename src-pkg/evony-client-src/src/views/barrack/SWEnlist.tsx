// SWEnlist.as: train a troop type: its figures, what one costs against what the city has, how many to train (at
// most what the resources (keeping a twentieth, up to 10,000 of each) and the idle population allow), the time it
// takes, and whether to share it over every barracks or only idle ones.
import { useEffect, useRef } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { timeToString } from '../../state/clock';
import { TroopEumDefine } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';
import { liveResource } from '../../shims/resources';
import { TF, TROOP_FIELD, openPopup } from '../../shims/military';
import { useRegulate } from '../ui/inputs';
import type { TroopProduceListBean, ConditionBean } from '../../net/protocol';
import { EVENT } from './Barrack';

// SWEnlist.troopProduce / needPopulation: the population one of each type takes
export const POPULATION: Record<number, number> = { [TF.T_ARCHER]: 2, [TF.T_BALLISTA]: 5, [TF.T_BATTERINGRAM]: 10, [TF.T_CARRIAGE]: 4, [TF.T_CATAPULT]: 8, [TF.T_HEAVYCAVALRY]: 6, [TF.T_LIGHTCAVALRY]: 3,
  [TF.T_MILITIA]: 1, [TF.T_PEASANTS]: 1, [TF.T_PIKEMAN]: 1, [TF.T_SCOUTER]: 1, [TF.T_SWORDSMEN]: 1 };

// ProduceBuildingResourceData: the food / lumber / stone / iron a condition asks for, with the city's amounts
export interface ResRow { key: 'food' | 'wood' | 'stone' | 'iron'; typeName: string; per: number; currentAmount: number }
export function resourceRows(c: ConditionBean | undefined): ResRow[] {
  const r = liveResource(curCastle()), rows: ResRow[] = [];
  if (!c) return rows;
  const add = (key: ResRow['key'], name: string) => { if ((c[key] ?? 0) > 0) rows.push({ key, typeName: msg(name), per: c[key]!, currentAmount: Math.floor(r?.[key] ?? 0) }); };
  add('food', '消耗粮食'); add('wood', '消耗木材'); add('stone', '消耗石料'); add('iron', '消耗铁锭');
  return rows;
}
// calcMaxProduce: what the resources allow, keeping min(amount / 20, 10000) of each
export function calcMaxProduce(c: ConditionBean | undefined){
  const r = liveResource(curCastle()); let m = Number.MAX_VALUE;
  if (!c || !r) return 0;
  for (const k of ['food', 'wood', 'stone', 'iron'] as const) if ((c[k] ?? 0) > 0) m = Math.min(m, (r[k] - (r[k] / 20 < 10000 ? r[k] / 20 : 10000)) / c[k]!);
  return m;
}
const idlePeople = () => { const r = curCastle()?.resource; return (r?.curPopulation ?? 0) - (r?.buildPeople ?? 0) - (r?.workPeople ?? 0); };

let shownBefore = false;
export function showSWEnlist(t: TroopProduceListBean){
  const again = shownBefore;
  shownBefore = true;
  openPopup('view.module.barrack.SWEnlist', (api) => {
    const ns = useRegulate(api, 'ns');
    useEffect(() => { if (again) ns.refresh(); }, []);   // (the window was made once: shown again, ns.refresh())
    const troopEum = TroopEumDefine.getTroopEumByType(t.typeId!);
    const rows = useRef(resourceRows(t.conditionBean)).current;
    const curAmount = useSelect(game, s => (curCastle(s)?.troop as any)?.[TROOP_FIELD[t.typeId!]] ?? 0);
    const produceNum: number = api.vars.produceNum ?? 0;
    // setBean(): the most that can be trained now
    const maxRef = useRef<number | null>(null);
    if (maxRef.current === null){
      const byPeople = Math.floor(idlePeople() / (POPULATION[t.typeId!] ?? 1)), byRes = calcMaxProduce(t.conditionBean);
      maxRef.current = byPeople <= 0 || byRes <= 0 ? 0 : byPeople > byRes ? Math.trunc(byRes) : byPeople;
    }
    useEffect(() => { api.set('isShareBtn', { selected: false }); api.set('toIdleBtn', { selected: false }); }, []);
    const n = produceNum === 0 ? 1 : produceNum;   // reCalcDataArray(0) counts one
    const dataAry = rows.map(r => ({ typeName: r.typeName, needAmount: n * r.per, currentAmount: r.currentAmount }));
    const close = () => api.close?.();
    return {
      vars: {
        troopEum: troopEum ?? {}, imgSrc: ImageManager.getTroopLargeLogo(t.typeId!), dataAry, curAmount, produceMaxNum: maxRef.current,
        produceAllTime: timeToString((t.conditionBean?.time ?? 0) * produceNum),
        onChange: (v: number) => api.setVars({ produceNum: v }),
      },
      on: {
        // troopEnlist()
        ___SWEnlist_Button1_click: () => {
          const toIdle = !!api.get('toIdleBtn').selected, isShare = toIdle || !!api.get('isShareBtn').selected;
          if (dataAry.some(r => r.currentAmount < r.needAmount)) alertWin(msg('资源不够'));
          else if (ns.currentValue * (POPULATION[t.typeId!] ?? 1) > idlePeople()) alertWin(msg('人口不够'));
          else bus.emit(EVENT.PRODUCE, { typeId: t.typeId, produceNum: ns.currentValue, isShareTroop: isShare, toIdle });
          close();
        },
        ___SWEnlist_Button2_click: close,
        __isShareBtn_change: () => { if (!api.get('isShareBtn').selected) api.set('toIdleBtn', { selected: false }); },
        // change_toIdle(): is there an idle barracks?
        __toIdleBtn_change: () => {
          cmd('troop.checkIdleBarrack', { castleId: curCastle()!.id, troopType: t.typeId }).then(r => {
            if (r.ok !== OK){ alertWin(msg('没有空闲兵营')); api.set('toIdleBtn', { selected: false }); }
          });
        },
      },
    };
  }, { offset: true, key: 'SWEnlist' });
}
export function register(){}
