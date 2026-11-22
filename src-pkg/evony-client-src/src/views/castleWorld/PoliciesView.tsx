// PoliciesView.as: a Historic City's policies on a city: tax, draft population, levy food (and on a lord's city,
// conscript and disarm), with how many policies are left today.
import { useEffect } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { openPopup, closePopup } from '../../shims/military';

const KEY = 'PoliciesView';
const LABELS: Record<number, [string, string]> = {
  1: ['收税', '可对目标城池收取一定比例的黄金税收。这是您今天第{0}次下达政令'], 2: ['抽丁', '可向目标城池抽取一定比例的人口数。这是您今天第{0}次下达政令'],
  3: ['征粮', '可向目标城池征收一定比例的粮食。这是您今天第{0}次下达政令'], 4: ['征兵', '可对目标城池某一类兵种抽取一定比例的数量。这是您今天第{0}次下达政令'],
  5: ['裁军', '可将目标城池某一类兵种裁减一定比例的数量。这是您今天第{0}次下达政令'],
};
const COMMANDS = ['capital.levyTaxes', 'capital.levyPopulation', 'capital.levyFood', 'capital.levyArmy', 'capital.reduceArmaments'] as const;
const DONE = ['使用政令成功。得到{0}黄金', '使用政令成功。得到{0}人口', '使用政令成功。得到{0}粮食', '使用政令成功。得到{0}数量的{1}兵种', '使用政令成功。裁去了该城池{0}数量的{1}兵种'];

// PoliciesView.show(dstCastleId, userName, powerLevel): an unowned Historic City gets the first three
export function showPoliciesView(dstCastleId: number, userName: string | null, powerLevel: number){
  const comData = [1, 2, 3, ...(!userName && powerLevel < 4 ? [] : [4, 5])].map(d => ({ label: msg(LABELS[d][0]), data: d }));
  closePopup(KEY);
  openPopup('view.castle.world.PoliciesView', (api) => {
    const v = api.vars;
    const comChange = (id: number, times = v.policiesTimes ?? 0) => {
      api.setVars({ preId: id });
      api.set('submitBtn', { label: msg(LABELS[id][0]) });
      api.set('introduction', { text: msg(LABELS[id][1], times) });
    };
    // init: today's policies so far
    const init = () => cmd('capital.getLeftPoliciesTimes', { castleId: curCastle()!.id }).then(r => {
      if (r.ok === OK){ api.setVars({ policiesTimes: r.amount ?? 0 }); comChange(api.vars.preId ?? 1, r.amount ?? 0); }
      else alertWin(r.errorMsg ?? '');
    });
    useEffect(() => { comChange(1); init(); }, []);
    const close = () => api.close?.();
    return {
      vars: { comData },
      on: {
        __actionCom_change: e => comChange(e.item?.data ?? 1),
        // submitHandle: by the list's position
        __submitBtn_click: () => {
          const i = Number(api.get('actionCom').selectedIndex ?? 0);
          cmd(COMMANDS[i], { castleId: curCastle()!.id, targetFieldId: dstCastleId }).then((r: any) => {
            // policiesResponse
            init();
            alertWin(r.ok === OK ? msg(DONE[i], r.amount, r.armyType) : r.errorMsg ?? '');
          });
          close();
        },
        __closeBtn_click: close, ___PoliciesView_Button3_click: close,
      },
    };
  }, { key: KEY });
}
export function register(){}
