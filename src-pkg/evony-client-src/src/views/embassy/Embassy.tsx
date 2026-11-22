// The Embassy's page (view.module.embassy.Embassy): the lord's alliance (Enter Alliance), allied troops stationed
// here or on their way (Send Back), how many may stay (the Embassy's level) and whether allies may station troops.
import { useEffect, useState } from 'react';
import { viewCode, useFlexCtx, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { useBuildingPage } from '../../shims/buildingsUi';
import type { ArmyBean } from '../../net/protocol';

const useEmbassy: UseHook = (api) => {
  const { bean, shown } = useBuildingPage();
  const alliance = useSelect(game, s => s.info?.alliance);
  const allow = useSelect(game, s => !!curCastle(s)?.allowAlliance);
  const [stayArmysDP, setArmys] = useState<ArmyBean[]>([]);
  const load = () => cmd('army.getStayAllianceArmys', { castleId: curCastle()!.id }).then(r => { if (r.ok === OK) setArmys(r.allianceArmys ?? []); else alertWin(r.errorMsg ?? ''); });
  // refresh()
  useEffect(() => { api.set('canGarrisonCB', { selected: allow }); load(); }, [shown]);
  return {
    vars: {
      allianceStr: alliance ?? '', isAllowStay: allow, buildingLevel: bean?.level ?? 0, stayArmysDP, goBackStr: msg('遣返'),
      // onCallBack: send an army home
      onCallBack: (a: ArmyBean) => cmd('army.callBackArmy', { castleId: curCastle()!.id, armyId: a.armyId }).then(r => { if (r.ok === OK) load(); else alertWin(r.errorMsg ?? ''); }),
    },
    on: {
      ___Embassy_Button1_click: () => switchToFuncWindow('AllianceWin.open'),
      // onIsAllowStay
      __canGarrisonCB_click: e => {
        const v = !!e.value, c = curCastle()!;
        game.set(s => ({ castles: s.castles.map(x => (x.id === c.id ? { ...x, allowAlliance: v } : x)) }));
        cmd('army.setAllowAllianceArmy', { castleId: c.id, isAllow: v });
      },
    },
  };
};
// a row's Send Back
const useEmbassyAction: UseHook = (_api, params) => {
  const parent = useFlexCtx() as any;
  return { on: { ___Embassy_inlineComponent3_Button1_click: () => parent?.vars?.onCallBack?.(params?.data) } };
};

export function register(){
  viewCode.set('view.module.embassy.Embassy', useEmbassy);
  viewCode.set('view.module.embassy.Embassy_inlineComponent3', useEmbassyAction);
}
