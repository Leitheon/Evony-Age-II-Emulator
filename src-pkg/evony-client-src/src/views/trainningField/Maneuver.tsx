// Maneuver.as: a practice battle: troops on each side (typed into the two grids), the losses and who won.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { curCastle } from '../../state/game';
import { windows } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { TF, TROOP_FIELD, functionWindow } from '../../shims/military';
import { backToTrainningField } from './TrainningField';
import C from '../../data/constants.json';

const ORDER = [TF.T_PEASANTS, TF.T_MILITIA, TF.T_SCOUTER, TF.T_PIKEMAN, TF.T_SWORDSMEN, TF.T_ARCHER, TF.T_LIGHTCAVALRY, TF.T_HEAVYCAVALRY, TF.T_CARRIAGE, TF.T_BALLISTA, TF.T_BATTERINGRAM, TF.T_CATAPULT];
// TroopTypeObj's names
const NAMES: Record<number, string> = { [TF.T_ARCHER]: '弓箭手', [TF.T_BALLISTA]: '车弩', [TF.T_BATTERINGRAM]: '冲车', [TF.T_CARRIAGE]: '辎重车', [TF.T_CATAPULT]: '投石车', [TF.T_HEAVYCAVALRY]: '铁骑兵',
  [TF.T_LIGHTCAVALRY]: '轻骑兵', [TF.T_MILITIA]: '义兵', [TF.T_PEASANTS]: '民夫', [TF.T_PIKEMAN]: '枪兵', [TF.T_SCOUTER]: '斥候', [TF.T_SWORDSMEN]: '刀盾兵' };
interface TroopTypeObj { id: number; name: string; fightAmount: any; loseAmount: number }
const rows = (): TroopTypeObj[] => ORDER.map(t => ({ id: t, name: msg(NAMES[t]), fightAmount: 0, loseAmount: 0 }));
// getTroopBeanValue's order: peasants, militia, scouter, pikemen, swordsmen, archer, lightCavalry, heavyCavalry, carriage, ballista, batteringRam, catapult
const LOSS_ORDER = ['peasants', 'militia', 'scouter', 'pikemen', 'swordsmen', 'archer', 'lightCavalry', 'heavyCavalry', 'carriage', 'ballista', 'batteringRam', 'catapult'];

const useManeuver: UseHook = (api) => {
  const { event, seq } = useSelect(windows, s => s);
  // refresh() when shown: twelve rows a side, all 0
  useEffect(() => { if (event === 'Maneuver.open') api.setVars({ attackDataAry: rows(), defendDataAry: rows(), exerciseResult: '' }); }, [seq]);
  const v = api.vars;
  return {
    vars: { attackDataAry: v.attackDataAry ?? [], defendDataAry: v.defendDataAry ?? [], exerciseResult: v.exerciseResult ?? '' },
    on: {
      // definiteBtn: each side's TroopBean from the grids, then exerciseArmy
      __definiteBtn_click: () => {
        const bean = (list: TroopTypeObj[]) => { const t: Record<string, number> = {}; for (const r of list) t[TROOP_FIELD[r.id]] = Math.trunc(Number(r.fightAmount) || 0); return t; };
        const att: TroopTypeObj[] = v.attackDataAry ?? [], def: TroopTypeObj[] = v.defendDataAry ?? [];
        cmd('army.exerciseArmy', { castleId: curCastle()!.id, troopParamAttack: bean(att), troopParamDefend: bean(def) }).then((r: any) => {
          // exercisResult
          if (!r.ok || r.ok !== OK) return;
          const a = att.map((x, i) => ({ ...x, loseAmount: r.attackLostTroop?.[LOSS_ORDER[i]] ?? 0 })), d = def.map((x, i) => ({ ...x, loseAmount: r.defendLostTroop?.[LOSS_ORDER[i]] ?? 0 }));
          const won = r.result === (C as any).ArmyPracticeResponse.ARMY_PRACTICE_RESULT_ATTACK_WIN;
          api.setVars({ attackDataAry: a, defendDataAry: d, exerciseResult: msg(won ? '进攻方赢' : '防守方赢') + ', ' + msg('演习持续{0}回合', r.round) });
        });
      },
      __returnBtn_click: () => backToTrainningField(),
    },
  };
};

// The "troops in battle" cells: what's typed goes into the row (data.fightAmount = text)
const amountCell = (id: string): UseHook => (_api, p) => ({ on: { [`__${id}_change`]: e => { if (p?.data) p.data.fightAmount = e.value; } } });

export function register(){
  viewCode.set('view.module.trainningField.Maneuver', useManeuver);
  functionWindow('view.module.trainningField.Maneuver', () => '');
  viewCode.set('view.module.trainningField.Maneuver_inlineComponent2', amountCell('attachAmountText'));
  viewCode.set('view.module.trainningField.Maneuver_inlineComponent4', amountCell('defendAmountText'));
}
