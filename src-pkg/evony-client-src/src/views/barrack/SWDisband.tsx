// SWDisband.as: dismiss troops of a type; 30% of their training food, lumber, stone and iron comes back.
import { useRef, useEffect } from 'react';
import { useSelect, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { TROOP_FIELD, openPopup } from '../../shims/military';
import { useRegulate } from '../ui/inputs';
import type { TroopProduceListBean } from '../../net/protocol';
import { EVENT } from './Barrack';
import { resourceRows } from './SWEnlist';

let shownBefore = false;
export function showSWDisband(t: TroopProduceListBean){
  const again = shownBefore;
  shownBefore = true;
  openPopup('view.module.barrack.SWDisband', (api) => {
    const ns = useRegulate(api, 'ns');
    useEffect(() => { if (again) ns.refresh(); }, []);
    const rows = useRef(resourceRows(t.conditionBean)).current;
    const curAmount = useSelect(game, s => (curCastle(s)?.troop as any)?.[TROOP_FIELD[t.typeId!]] ?? 0);
    const produceNum: number = api.vars.produceNum ?? 0;
    const n = produceNum === 0 ? 1 : produceNum;   // reCalcDataArrayForDisband(0) counts one
    const dataAry = rows.map(r => ({ typeName: r.typeName, needAmount: Math.trunc(n * r.per * 0.3), currentAmount: r.currentAmount }));
    const close = () => api.close?.();
    return {
      vars: { dataAry, curAmount, onChange: (v: number) => api.setVars({ produceNum: v }) },
      on: {
        // troopDisband()
        ___SWDisband_Button1_click: () => {
          if (ns.currentValue > 0 && ns.currentValue <= curAmount){
            cmd('troop.disbandTroop', { castleId: curCastle()!.id, troopType: t.typeId, num: ns.currentValue }).then(r => {
              close();
              // (-200 asks for the Security Code, whose windows aren't in this client yet: its message is shown)
              if (r.ok === OK) bus.emit(EVENT.REFRESH); else alertWin(r.errorMsg ?? '');
            });
          } else alertWin(msg('数值不正确'));
        },
        ___SWDisband_Button2_click: close,
      },
    };
  }, { key: 'SWDisband' });
}
export function register(){}
