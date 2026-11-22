// allianceExchange: the pages Alliance Management opens inside AllianceWin: AllianceSendMail.as (mail one lord or
// the whole alliance), CheckApply.as (applications to join), Diplomatic.as (friendly, neutral and hostile alliances),
// Introduct.as (the alliance's introduction and notice) and InviteMember.as (invitations).
import { useEffect, useMemo, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { send, useNet, useOuter, useLayoutColumns, GridClicks, specialCharFilter, keepListening, OK } from '../../shims/allianceUtil';
import { AC, AW, allianceWinEvent, subWindowClose, usePageRefresh } from './common';

const EX = 'view.module.alliance.oldAlliance.allianceManage.allianceExchange.';

// ---------- AllianceSendMail ----------
const useAllianceSendMail: UseHook = (api, params) => {
  // refresh(): ask AllianceWin for the addressee (set beanObj)
  usePageRefresh(params, () => allianceWinEvent(AW.SUBWIN_GET_DATA, { id: 'allianceMail' }));
  // set beanObj -> receiveName -> receiver.text (the binding)
  const receiveName = params?.beanObj;
  useEffect(() => { api.set('receiver', { text: receiveName == null ? '' : String(receiveName) }); }, [receiveName]);
  // onSendMailAllMember (the page closes as it sends; the Flash client's page, created once, kept listening)
  keepListening('AllianceSendMail', { 'alliance.messagesForAllianceMember': r => alertWin(r.ok === OK ? msg('发送成功') : r.errorMsg ?? '') });
  // onSend
  const onSend = () => {
    const title = String(api.get('title').text ?? ''), content = String(api.get('content').text ?? '');
    if (api.get('isSendAll').selected === true) send('alliance.messagesForAllianceMember', { title, message: content, type: AC.ALLIANCE_GROUP_MAIL });
    else send('mail.sendMail', { username: String(api.get('receiver').text ?? ''), title, content }).then(r => alertWin(r.ok === OK ? msg('个人发送信件成功') : r.errorMsg ?? ''));   // onSendMailPersional
    subWindowClose();
  };
  return {
    vars: { receiveName: receiveName ?? '' },
    on: { ___AllianceSendMail_Button1_click: onSend, ___AllianceSendMail_Button2_click: () => subWindowClose() },
  };
};

// ---------- CheckApply ----------
const useCheckApply: UseHook = (api, params) => {
  const [unionArray, setUnion] = useState<any[]>([]);
  const refresh = () => send('alliance.agreeComeinAllianceList');
  usePageRefresh(params, refresh);
  useNet({
    'alliance.agreeComeinAllianceList': r => { if (r.ok === OK) setUnion(r.allianceAddPlayerByUserInfoBeanList ?? []); else alertWin(r.errorMsg ?? ''); },
    'alliance.agreeComeinAllianceByLeader': r => { if (r.ok === OK) refresh(); else alertWin(r.errorMsg ?? ''); },
    'alliance.cancelagreeComeinAlliance': r => { if (r.ok === OK) refresh(); else alertWin(r.errorMsg ?? ''); },
  });
  // showMembersMsg (a row's Agree / Disagree)
  const showMembersMsg = (row: any, yes: boolean) => {
    if (yes) send('alliance.agreeComeinAllianceByLeader', { userName: row?.userName });
    else send('alliance.cancelagreeComeinAlliance', { userName: row?.userName });
  };
  return { vars: { unionArray, showMembersMsg }, on: { ___CheckApply_Button1_click: () => subWindowClose() } };
};
const useCheckApplyRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: {
    ___CheckApply_inlineComponent2_CheckOutButton1_click: () => outer.showMembersMsg?.(params?.data, true),
    ___CheckApply_inlineComponent2_CheckOutButton2_click: () => outer.showMembersMsg?.(params?.data, false),
  } };
};

// ---------- Diplomatic ----------
const useDiplomatic: UseHook = (api, params) => {
  const [friendsDP, setFriends] = useState<any[]>([]), [middleDP, setMiddle] = useState<any[]>([]), [oppositeDP, setOpposite] = useState<any[]>([]);
  const list = () => send('alliance.getAllianceFriendshipList');
  usePageRefresh(params, list);
  useNet({
    'alliance.getAllianceFriendshipList': r => { if (r.ok === OK){ setFriends(r.friendlyList ?? []); setMiddle(r.middleList ?? []); setOpposite(r.enemyList ?? []); } else alertWin(r.errorMsg ?? ''); },
    'alliance.setAllianceFriendship': r => { if (r.ok === OK){ alertWin(msg('联盟设置成功')); list(); } else alertWin(r.errorMsg ?? ''); },
    'alliance.dropAllianceFriendshipRelation': r => { if (r.ok === OK){ alertWin(msg('联盟关系取消成功')); list(); } else alertWin(r.errorMsg ?? ''); },
  });
  const cancelRelation = (row: any) => send('alliance.dropAllianceFriendshipRelation', { targetAllianceName: row?.allianceName });
  // the "Cancel" column (its renderers are Buttons themselves: see GridClicks)
  const cancelCell = (rows: any[]) => (r: number, c: number) => { if (c === 6 && rows[r]) cancelRelation(rows[r]); };
  // submitRelation: the relation of the page that's showing
  const submitRelation = () => {
    const sel = api.get('viewstack1').selectedChild ?? 'friendAlliance_view';
    const type = sel === 'middleAlliance_view' ? AC.MIDDLE_ALLIANCE : sel === 'oppositeAlliance_view' ? AC.ENEMY_ALLIANCE : AC.FRIEND_ALLIANCE;
    send('alliance.setAllianceFriendship', { targetAllianceName: String(api.get('setRelationNames').text ?? ''), type });
  };
  return {
    vars: { friendsDP, middleDP, oppositeDP, cancelStr: msg('取消'), cancelRelation },
    slots: {
      friendAllianceDG: <GridClicks id="friendAllianceDG" onCell={cancelCell(friendsDP)} />,
      middleAllianceDG: <GridClicks id="middleAllianceDG" onCell={cancelCell(middleDP)} />,
      oppositeAllianceDG: <GridClicks id="oppositeAllianceDG" onCell={cancelCell(oppositeDP)} />,
    },
    on: {
      // itemClickHandle
      ___Diplomatic_ToggleButtonBar1_itemClick: e => { api.set('viewstack1', { selectedChild: ['friendAlliance_view', 'middleAlliance_view', 'oppositeAlliance_view'][e.index ?? 0] }); list(); },
      ___Diplomatic_Button1_click: submitRelation,
      ___Diplomatic_Button2_click: () => subWindowClose(),
    },
  };
};
// (what the renderers' own click handler does, kept for when the framework passes a view's root its events)
const useDiplomaticRow: UseHook = (api, params) => {
  const outer = useOuter();
  const f = () => outer.cancelRelation?.(params?.data);
  return { on: { ___Diplomatic_inlineComponent1_CheckOutButton1_click: f, ___Diplomatic_inlineComponent2_CheckOutButton1_click: f, ___Diplomatic_inlineComponent3_CheckOutButton1_click: f } };
};

// ---------- Introduct ----------
const useIntroduct: UseHook = (api, params) => {
  const [unionArray, setUnion] = useState<any>(null);
  usePageRefresh(params, () => {
    send('alliance.isHasAlliance').then(r => { if (r.ok === OK) setUnion(r.indexAllianceInfoBean ?? null); });   // onIsHasAlliance
    (document.querySelector('input[data-v="textInputName"]') as HTMLInputElement | null)?.focus();
  });
  // the bindings into the text fields, re-applied when the bean changes (the player edits them after)
  useEffect(() => {
    if (!unionArray) return;
    api.set('allianceIntro', { text: unionArray.allianceInfo ?? '' });
    api.set('allianceNote', { text: unionArray.allianceNote ?? '' });
    api.set('textInputName', { text: unionArray.allianceName ?? '' });
  }, [unionArray]);
  useNet({ 'alliance.setAllInfoForAlliance': r => { if (r.ok === OK){ send('alliance.isHasAlliance'); subWindowClose(); } else alertWin(r.errorMsg ?? ''); } });
  // onSubmit
  const onSubmit = () => {
    const name = String(api.get('textInputName').text ?? '');
    if (specialCharFilter(name)) return alertWin(msg('输入名字不合法'));
    send('alliance.setAllInfoForAlliance', { allianceName: name, infoText: String(api.get('allianceIntro').text ?? ''), noteText: String(api.get('allianceNote').text ?? '') });
  };
  return { vars: { unionArray }, on: { ___Introduct_Button1_click: onSubmit, ___Introduct_Button2_click: () => subWindowClose() } };
};

// ---------- InviteMember ----------
const useInviteMember: UseHook = (api, params) => {
  const [unionArray, setUnion] = useState<any[]>([]);
  const list = () => send('alliance.addUsertoAllianceList').then(r => {   // onAddUserToAllianceList
    if (r.ok === OK) setUnion(r.allianceAddPlayerInfoBeanList ?? []);
    else alertWin((r.errorMsg ?? '') + '\n' + msg('玩家列表没有再更新'));
  });
  usePageRefresh(params, list);
  useNet({
    'alliance.addUsertoAlliance': r => { if (r.ok === OK) list(); else alertWin(r.errorMsg ?? ''); },
    'alliance.canceladdUsertoAlliance': r => { if (r.ok === OK) list(); else alertWin(r.errorMsg ?? ''); },
  });
  const showMembersMsg = (row: any) => send('alliance.canceladdUsertoAlliance', { userName: row?.userName });
  // The "Status" column's renderer (InviteMember_inlineComponent1) is a Label class with no layout that always says
  // "Unavailable": drawn here as a plain column.
  const cols = useLayoutColumns(EX + 'InviteMember', '_InviteMember_DataGrid1');
  const columns = useMemo(() => cols.map(c => (c.itemRenderer?.$renderer === EX + 'InviteMember_inlineComponent1' ? { ...c, itemRenderer: undefined, dataField: '$unavailable' } : c)), [cols]);
  useEffect(() => { if (columns.length) api.set('_InviteMember_DataGrid1', { columns }); }, [columns]);
  const rows = useMemo(() => unionArray.map(r => ({ ...r, $unavailable: msg('Unavailable') })), [unionArray]);
  return {
    vars: { unionArray: rows, cancelStr: msg('取消'), showMembersMsg },
    slots: { _InviteMember_DataGrid1: <GridClicks id="_InviteMember_DataGrid1" onCell={(r, c) => { if (c === 6 && unionArray[r]) showMembersMsg(unionArray[r]); }} /> },
    on: {
      ___InviteMember_Button1_click: () => subWindowClose(),
      ___InviteMember_Button2_click: () => send('alliance.addUsertoAlliance', { userName: String(api.get('inviteNames').text ?? '') }),   // inviteIn
    },
  };
};
const useInviteMemberRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: { ___InviteMember_inlineComponent3_CheckOutButton1_click: () => outer.showMembersMsg?.(params?.data) } };
};

export function register(){
  viewCode.set(EX + 'AllianceSendMail', useAllianceSendMail);
  viewCode.set(EX + 'CheckApply', useCheckApply);
  viewCode.set(EX + 'CheckApply_inlineComponent2', useCheckApplyRow);
  viewCode.set(EX + 'Diplomatic', useDiplomatic);
  for (const i of [1, 2, 3]) viewCode.set(EX + 'Diplomatic_inlineComponent' + i, useDiplomaticRow);
  viewCode.set(EX + 'Introduct', useIntroduct);
  viewCode.set(EX + 'InviteMember', useInviteMember);
  viewCode.set(EX + 'InviteMember_inlineComponent3', useInviteMemberRow);
}
