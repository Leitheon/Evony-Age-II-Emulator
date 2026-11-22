// newAlliance: BeginAlliance.as (no alliance yet: create one, the alliance list, the application you sent and the
// invitations you have) and CreateWin.as (the name of the new alliance).
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { curCastle } from '../../state/game';
import { msg } from '../../data/client';
import { send, useNet, useOuter, minePopup, removeMinePopup, specialCharFilter, K, OK } from '../../shims/allianceUtil';
import { callOtherView, usePageRefresh } from './common';

const BC = K.BuildingConstants;

const useBeginAlliance: UseHook = (api, params) => {
  const [applyStr, setApplyStr] = useState<string | null>(null);
  const [allianceInviteArr, setInvites] = useState<any[]>([]);

  const refresh = () => { send('alliance.getAllianceWanted'); send('alliance.leaderWantUserInAllianceList'); };
  usePageRefresh(params, refresh);

  useNet({
    'alliance.getAllianceWanted': r => { if (r.ok === OK) setApplyStr(r.allianceName == null || r.allianceName === '' ? null : r.allianceName); },
    'alliance.leaderWantUserInAllianceList': r => { if (r.ok === OK) setInvites(r.allianceAddPlayerByLeaderInfoBeanList ?? []); },
    'alliance.cancelUserWantInAlliance': r => { if (r.ok === OK) refresh(); else alertWin(r.errorMsg ?? ''); },
    'alliance.agreeComeinAllianceByUser': r => { if (r.ok === OK) callOtherView(' '); else alertWin(r.errorMsg ?? ''); },
    'alliance.rejectComeinAlliance': r => { if (r.ok === OK) send('alliance.leaderWantUserInAllianceList'); },
  });

  // isAgreeClick (from a row's Accept / Refuse)
  const isAgreeClick = (row: any, yes: boolean) => {
    if (yes) send('alliance.agreeComeinAllianceByUser', { castleId: curCastle()?.id, allianceName: row?.allianceName });
    else send('alliance.rejectComeinAlliance', { allianceName: row?.allianceName });
  };

  return {
    vars: { applyStr, allianceInviteArr, acceptStr: msg('接受'), rejectStr: msg('拒绝'), isAgreeClick },
    on: {
      ___BeginAlliance_Button1_click: () => showCreateWin(),     // createNewAlliance
      ___BeginAlliance_Button2_click: () => callOtherView('allianceList'),
      ___BeginAlliance_Button3_click: () => send('alliance.cancelUserWantInAlliance', { allianceName: applyStr }),
    },
  };
};

// the invitation row's Accept / Refuse
const useBeginAllianceRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: {
    __agreeBtn_click: () => outer.isAgreeClick?.(params?.data, true),
    __disageeBtn_click: () => outer.isAgreeClick?.(params?.data, false),
  } };
};

// CreateWin (a MinePopupManager popup, not modal)
export function showCreateWin(){ minePopup('view.module.alliance.newAlliance.CreateWin', useCreateWin, { modal: false }); }
const useCreateWin: UseHook = (api) => {
  // init(): enter.setFocus()
  useEffect(() => { (document.querySelector('input[data-v="enter"]') as HTMLInputElement | null)?.focus(); }, []);
  const onCreateUnion = () => {
    const castle = curCastle();
    const embassy = (castle?.buildings ?? []).some(b => b.typeId === BC.TYPE_EMBASSY && (b.level ?? 0) >= 2);
    if (!embassy) return alertWin(msg('创建联盟,需要2级鸿胪寺'));
    const name = String(api.get('enter').text ?? '');
    if (specialCharFilter(name)) return alertWin(msg('输入名字不合法'));
    send('alliance.createAlliance', { castleId: castle?.id, allianceName: name }).then(r => {
      if (r.ok === OK){ callOtherView(' '); removeMinePopup(); }
      else alertWin(r.errorMsg ?? '');
    });
  };
  return {
    on: {
      ___CreateWin_Button1_click: onCreateUnion,
      __enter_enter: onCreateUnion,
      ___CreateWin_Button2_click: () => removeMinePopup(),
    },
  };
};

export function register(){
  viewCode.set('view.module.alliance.newAlliance.BeginAlliance', useBeginAlliance);
  viewCode.set('view.module.alliance.newAlliance.BeginAlliance_inlineComponent1', useBeginAllianceRow);
}
