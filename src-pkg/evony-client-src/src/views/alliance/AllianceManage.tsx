// allianceManage: AllianceManageView.as (the Alliance Management popup: each button enabled by the lord's rank in
// the alliance) and ChangeCovenanter.as (hand the Host on to another member).
import { type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { send, keepListening, minePopup, removeMinePopup, popup, OK } from '../../shims/allianceUtil';
import { AC, callOtherView } from './common';

export const MANAGE_KEY = 'view.module.alliance.oldAlliance.allianceManage.AllianceManageView';
export const COVENANTER_KEY = 'MinePopupManager';   // ChangeCovenanter is a MinePopupManager popup
const W = 400, H = 280;

// AllianceManageView.show(): modal, 150 left and 30 up of the centre when the screen is wide enough
export function showAllianceManageView(){
  // init()'s listeners: the popup closes as soon as a button is clicked, and the instance kept listening
  keepListening(MANAGE_KEY, {
    'alliance.sayByetoAlliance': r => { if (r.ok === OK) send('alliance.isHasAlliance'); else alertWin(r.errorMsg ?? ''); },
    'alliance.resignForAlliance': r => { if (r.ok === OK){ alertWin(msg('官员辞职成功')); send('alliance.getPowerFromAlliance'); } else alertWin(r.errorMsg ?? ''); },
  });
  const wide = window.innerWidth - W > 0;
  popup(MANAGE_KEY, useAllianceManageView, { modal: true, key: MANAGE_KEY, ...(wide ? { x: (window.innerWidth - W) / 2 - 150, y: (window.innerHeight - H) / 2 - 30 } : {}) });
}

const useAllianceManageView: UseHook = (api) => {
  const officalLevel = useSelect(game, s => s.info?.levelId ?? 0);
  const close = () => api.close?.();
  // manageBtnClick: every button closes the popup
  const click = (f: () => void) => () => { f(); close(); };
  return {
    vars: { officalLevel },
    on: {
      __inviteBtn_click: click(() => callOtherView('inviteMember')),
      __checkApplyBtn_click: click(() => callOtherView('checkApply')),
      __memberLimitBtn_click: click(() => callOtherView('allianceMemberList')),
      __introduceBtn_click: click(() => callOtherView('allianceIntro')),
      __diplomacyBtn_click: click(() => callOtherView('allianceDiplomacy')),
      __sendMailBtn_click: click(() => callOtherView('allianceMail')),
      __changeLeaderBtn_click: click(() => showChangeCovenanter()),
      __officalResignBtn_click: click(() => send('alliance.resignForAlliance')),
      __exitAllianceBtn_click: click(() => {
        if (officalLevel !== AC.TOP_POWER_FOR_ALLIANCE) alertWin(msg('退出联盟的提示'), yes => { if (yes) send('alliance.sayByetoAlliance'); }, msg('确定'), msg('取消'));
        else send('alliance.sayByetoAlliance');
      }),
      __exitBackBtn_click: close,
    },
  };
};

// ChangeCovenanter.show(): a MinePopupManager popup, modal
export function showChangeCovenanter(){
  keepListening('ChangeCovenanter', {
    'alliance.resetTopPowerForAlliance': r => { if (r.ok === OK){ alertWin(msg('转让盟主成功')); send('alliance.getPowerFromAlliance'); } else alertWin(r.errorMsg ?? ''); },
  });
  minePopup('view.module.alliance.oldAlliance.allianceManage.allianceExchange.ChangeCovenanter', useChangeCovenanter);
}
const useChangeCovenanter: UseHook = (api) => ({
  on: {
    ___ChangeCovenanter_Button1_click: () => send('alliance.resetTopPowerForAlliance', { userName: String(api.get('newNames').text ?? '') }),   // onChangeSubmit
    __exitBtn_click: () => removeMinePopup(),
  },
});

export function register(){}
