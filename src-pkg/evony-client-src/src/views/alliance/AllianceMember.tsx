// allianceMember: AllianceMemberMc.as (the members, sortable), AllianceMemberInfoShow.as (one member: change his
// rank, expel him, write to him) and AllianceRetire.as (expel a member by name).
import { useEffect, useMemo, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { send, useNet, useOuter, minePopup, removeMinePopup, sortOn, OK } from '../../shims/allianceUtil';
import { AC, callOtherView, usePageRefresh, playerInfo } from './common';

const M = 'view.module.alliance.oldAlliance.allianceMember.';

// ---------- AllianceMemberMc ----------
const SORTS = () => [
  { label: msg('联盟职位'), data: 'levelId' }, { label: msg('排名'), data: 'ranking' }, { label: msg('人口'), data: 'population' },
  { label: msg('声望'), data: 'prestige' }, { label: msg('城池数'), data: 'castleCount' }, { label: msg('最后上线'), data: 'lastLoginTime' },
];
// mineSortArray: rank and ranking go up, everything else down
const sorted = (list: any[], by: string | null) => (by === 'levelId' || by === 'ranking' ? sortOn(list, by, false) : by ? sortOn(list, by, true) : sortOn(list, 'levelId', true));

const useAllianceMemberMc: UseHook = (api, params) => {
  const dataPCB = useMemo(SORTS, []);
  const [members, setMembers] = useState<any[]>([]);
  const [memberLevel, setLevel] = useState(0);
  const sortType = useRef<string | null>('levelId');

  usePageRefresh(params, () => { send('alliance.getAllianceMembers'); setLevel(playerInfo().levelId ?? 0); });
  useNet({ 'alliance.getAllianceMembers': r => {   // onGetMembersList
    if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
    setMembers(sorted(r.members ?? [], sortType.current));
    const i = dataPCB.findIndex(x => x.data === sortType.current);
    if (i >= 0) api.set('sortCB', { selectedIndex: i });
  } });
  return {
    vars: { membersArray: members, dataPCB, memberLevel, lookUpStr: msg('查看'), showMembersMsg: (bean: any) => showAllianceMemberInfo(bean) },
    on: {
      // onSortByType (the ComboBox's close; this client's ComboBox reports a change)
      'sortCB.change': e => { sortType.current = e.item?.data ?? null; setMembers(m => sorted(m, sortType.current)); },
      ___AllianceMemberMc_Button1_click: () => showAllianceRetire(members),   // retireMember
    },
  };
};
const useAllianceMemberRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: { ___AllianceMemberMc_inlineComponent2_CheckOutButton1_click: () => outer.showMembersMsg?.(params?.data) } };
};

// ---------- AllianceMemberInfoShow (MinePopupManager, modal) ----------
export function showAllianceMemberInfo(bean: any){ minePopup(M + 'AllianceMemberInfoShow', useAllianceMemberInfoShow, { params: { bean } }); }
const POSTS = () => [
  { label: msg('联盟成员'), data: AC.LAST_POWER_FOR_ALLIANCE }, { label: msg('联盟官员'), data: AC.MIDDLE2_POWER_FOR_ALLIANCE },
  { label: msg('联盟长老'), data: AC.MIDDLE_POWER_FOR_ALLIANCE }, { label: msg('联盟副盟主'), data: AC.TOP2_POWER_FOR_ALLIANCE },
];
const useAllianceMemberInfoShow: UseHook = (api, params) => {
  const memberInfoBean = params?.bean ?? {};
  const dataPCB = useMemo(POSTS, []);
  useSelect(game, s => s.info);   // (the bindings read the lord's own rank)
  // show(): who may change ranks, Write for anyone but yourself, the member's rank in the combo box
  const [st] = useState(() => {
    const info = playerInfo(), memberLevel = info.levelId ?? 0;
    const canChangePower = memberInfoBean.userName !== info.userName ? memberLevel === AC.TOP_POWER_FOR_ALLIANCE || memberLevel === AC.TOP2_POWER_FOR_ALLIANCE || memberLevel === AC.MIDDLE_POWER_FOR_ALLIANCE : false;
    const idx: Record<number, number> = { [AC.LAST_POWER_FOR_ALLIANCE]: 0, [AC.MIDDLE2_POWER_FOR_ALLIANCE]: 1, [AC.MIDDLE_POWER_FOR_ALLIANCE]: 2, [AC.TOP2_POWER_FOR_ALLIANCE]: 3 };
    return { memberLevel, canChangePower, isOwner: info.userName !== memberInfoBean.userName, sel: idx[memberInfoBean.levelId] ?? 0, resetEnabled: memberLevel < (memberInfoBean.levelId ?? 0) };
  });
  useEffect(() => { api.set('officePostCB', { selectedIndex: st.sel, selectedItem: dataPCB[st.sel] }); api.set('resetLevel', { enabled: st.resetEnabled }); }, []);
  useNet({ 'alliance.setPowerForUserByAlliance': r => {   // onSetPowerForUser
    if (r.ok === OK){ alertWin(msg('设置权限成功')); removeMinePopup(); send('alliance.getAllianceMembers'); } else alertWin(r.errorMsg ?? '');
  } });
  // changePower
  const changePower = () => {
    const i = api.get('officePostCB').selectedIndex ?? st.sel, item = dataPCB[i];
    if (item.data === memberInfoBean.levelId) alertWin(msg('该成员已经是{0}', item.label));
    else send('alliance.setPowerForUserByAlliance', { userName: memberInfoBean.userName, typeId: item.data });
  };
  // fireMember
  const fireMember = () => send('alliance.kickOutMemberfromAlliance', { userName: memberInfoBean.userName }).then(r => {   // onKickOutMemberFromAlliance
    if (r.ok === OK){ alertWin(msg('开除成员成功')); removeMinePopup(); send('alliance.getAllianceMembers'); } else alertWin(r.errorMsg ?? '');
  });
  return {
    vars: { memberInfoBean, dataPCB, memberLevel: st.memberLevel, canChangePower: st.canChangePower, isOwner: st.isOwner },
    on: {
      __resetLevel_click: changePower,
      ___AllianceMemberInfoShow_Button2_click: fireMember,
      // writeMail
      ___AllianceMemberInfoShow_Button3_click: () => { callOtherView('allianceMail', memberInfoBean.userName); api.close?.(); },
      __exitBtn_click: () => api.close?.(),
    },
  };
};

// ---------- AllianceRetire (MinePopupManager, modal) ----------
export function showAllianceRetire(members: any[]){ minePopup(M + 'AllianceRetire', useAllianceRetire, { params: { members } }); }
const useAllianceRetire: UseHook = (api, params) => {
  const membersArray: any[] = params?.members ?? [];
  const name = () => String(api.get('retireMemberName').text ?? '');
  const kick = () => send('alliance.kickOutMemberfromAlliance', { userName: name() });
  useNet({ 'alliance.kickOutMemberfromAlliance': r => {   // onKickOutMemberFromAlliance
    if (r.ok === OK){ alertWin(msg('开除成员成功')); removeMinePopup(); send('alliance.getAllianceMembers'); } else alertWin(r.errorMsg ?? '');
  } });
  // submitRetire
  const submitRetire = () => {
    for (let i = 0; i < membersArray.length; i++){
      const b = membersArray[i];
      if (b.userName === name()){
        if (b.levelId !== AC.LAST_POWER_FOR_ALLIANCE) alertWin(msg('玩家是有职位的确定删除'), yes => { if (yes) kick(); });
        else kick();
        break;
      }
      if (i >= membersArray.length - 1) alertWin(msg('联盟中没有该成员'));
    }
  };
  return { on: { ___AllianceRetire_Button1_click: submitRetire, ___AllianceRetire_Button2_click: () => removeMinePopup() } };
};

export function register(){
  viewCode.set(M + 'AllianceMemberMc', useAllianceMemberMc);
  viewCode.set(M + 'AllianceMemberMc_inlineComponent2', useAllianceMemberRow);
}
