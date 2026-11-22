// AllianceWin.as: the Alliance window. Without an alliance it shows BeginAlliance (create, apply, invitations);
// with one, the alliance's pages (information, members, military situation, events, alliance list) under a tab bar,
// the Alliance Management popup, and the pages management opens (invite, applications, introduction, diplomacy, mail).
// The pages switch one another through AllianceWin's WindowChangeEvents (SUBWINDOW_CLOSE, CALL_OTHER_VIEW,
// SUBWIN_GET_DATA).
import { useEffect, useRef } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { removeByKey } from '../../ui/windows/popups';
import { bus } from '../../state/store';
import { msg } from '../../data/client';
import { useShown, useNet, registerCheckOutButton, funcWindowFrame, winClose } from '../../shims/allianceUtil';
import { AW, ALLIANCE_WIN_CHANGE, playerInfo } from './common';
import { showAllianceManageView, MANAGE_KEY, COVENANTER_KEY } from './AllianceManage';

const PAGES = ['allianceWarInfo', 'allianceHappening', 'allianceMemberList', 'allianceExist', 'allianceList'];

const useAllianceWin: UseHook = (api) => {
  const hasAlliance = useRef(false);
  const subBean = useRef<Record<string, any>>({});
  const seq = useRef(0);

  // onGotoView: the page, the tab that goes with it, and the page's refresh()
  const onGotoView = (name: string) => {
    let id: string, tab: number | undefined;
    switch (name){
      case 'allianceBegin': id = 'allianceBegin'; break;
      case 'allianceList': id = 'allianceList'; tab = 4; break;
      case 'allianceHappening': id = 'allianceHappening'; tab = 3; break;
      case 'allianceMemberList': id = 'allianceMemberList'; tab = 1; break;
      case 'allianceWarInfo': id = 'allianceWarInfo'; tab = 2; break;
      case 'allianceDiplomacy': case 'inviteMember': case 'checkApply': case 'allianceIntro': case 'allianceMail': id = name; break;
      default: id = 'allianceExist'; tab = 0;
    }
    api.set('viewstack1', { selectedChild: id });
    if (tab !== undefined) api.set('togButton', { selectedIndex: tab });
    // (a page is drawn afresh when it's selected, which runs its refresh(); refreshSeq asks a shown one again)
    api.set(id, { refreshSeq: ++seq.current });
  };

  const refresh = () => {
    const info = playerInfo();
    if (hasAlliance.current === true && info.alliance == null) alertWin(msg('尚未有联盟'));
    hasAlliance.current = info.alliance != null && info.alliance !== '';
    api.setVars({ officalLevel: info.levelId ?? 0 });
    onGotoView(hasAlliance.current ? ' ' : 'allianceBegin');
  };
  useShown(AW.EVENT_SHOW, refresh);

  // onWindowChange
  useEffect(() => bus.on(ALLIANCE_WIN_CHANGE, (id: string, data: any) => {
    if (id === AW.SUBWINDOW_CLOSE){
      const info = playerInfo();
      hasAlliance.current = info.alliance != null && info.alliance !== '';
      onGotoView(hasAlliance.current ? ' ' : 'allianceBegin');
    } else if (id === AW.CALL_OTHER_VIEW){
      const page = String(data?.id);
      subBean.current[page] = data;   // (kept before the page is drawn, which then reads it)
      onGotoView(page);
    } else if (id === AW.SUBWIN_GET_DATA){
      const page = String(data?.id);
      api.set(page, { beanObj: subBean.current[page]?.data });
    }
  }), []);

  // AllianceExist's listener, which in the Flash client outlives that page: losing the alliance (quitting from the
  // management popup) takes the window back to BeginAlliance whatever page is showing.
  useNet({ 'alliance.isHasAlliance': r => { if (r.ok < 0) onGotoView('allianceBegin'); } });

  // destroy(): AllianceManageView.instance.destroy() (it and the hand-over popup close with the window)
  useEffect(() => () => { removeByKey(COVENANTER_KEY); removeByKey(MANAGE_KEY); }, []);

  return {
    vars: {
      // buttonBox.visible compares viewstack1.selectedChild with these pages
      ...Object.fromEntries(PAGES.map(p => [p, p])),
      indexAllianceInfoBean: null,
    },
    on: {
      ...winClose,
      // TogBarClickHandler
      __togButton_itemClick: e => onGotoView(['', 'allianceMemberList', 'allianceWarInfo', 'allianceHappening', 'allianceList'][e.index ?? 0] ?? ''),
      ___AllianceWin_Button1_click: () => showAllianceManageView(),
      ___AllianceWin_Button2_click: () => { window.open(new URL('/', location.href).toString(), '_blank'); },   // GameConfig.allianceForum
    },
  };
};

export function register(){
  registerCheckOutButton();
  viewCode.set('view.module.alliance.AllianceWin', useAllianceWin);
  funcWindowFrame('view.module.alliance.AllianceWin');
}
