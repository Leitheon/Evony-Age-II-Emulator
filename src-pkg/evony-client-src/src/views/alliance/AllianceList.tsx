// allianceList: AllianceList.as (every alliance by rank, ten a page, with searches by rank and by name) and
// AllianceInfo.as (one alliance: apply to join it, or, for a Host or Vice Host, set it friendly, neutral or hostile).
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { send, useNet, useOuter, minePopup, removeMinePopup, int, OK } from '../../shims/allianceUtil';
import { AC, usePageRefresh, playerInfo } from './common';

const PAGE_SIZE = 10, RANK_TYPE = 2;
const rank = (key: string | null, pageNo: number, pageSize = PAGE_SIZE) => send('rank.getAllianceRank', { key, pageNo, pageSize, sortType: RANK_TYPE });

const useAllianceList: UseHook = (api, params) => {
  const [allianceArray, setArray] = useState<any[]>([]);
  const [totalPage, setTotal] = useState(0);
  const [curPageNum, setCur] = useState(1);
  const [officalLevel, setLevel] = useState(0);

  usePageRefresh(params, () => { rank(null, curPageNum); setLevel(playerInfo().levelId ?? 0); });
  useNet({ 'rank.getAllianceRank': r => { if (r.ok === OK){ setArray(r.beans ?? []); setTotal(r.totalPage ?? 0); setCur(int(r.pageNo)); } } });

  const text = (id: string) => String(api.get(id).text ?? '');
  // searchOrderByNumber
  const byNumber = () => {
    const t = text('orderNumber'); if (t === '') return;
    let page = t.length > 7 ? totalPage : Math.ceil(int(t) / PAGE_SIZE);
    if (page >= totalPage) page = totalPage;
    rank(null, page);
  };
  const turnPage = (d: number) => {
    if (d < 0 && curPageNum > 1){ setCur(curPageNum - 1); rank(null, curPageNum - 1); }
    else if (d > 0 && curPageNum < totalPage){ setCur(curPageNum + 1); rank(null, curPageNum + 1); }
  };
  return {
    vars: { allianceArray, totalPage, curPageNum, officalLevel, lookUpStr: msg('查看'), showMembersMsg: (bean: any) => showAllianceInfo(bean) },
    on: {
      ___AllianceList_Button1_click: () => turnPage(-1),
      ___AllianceList_Button2_click: () => turnPage(1),
      // onRankBtnClick
      __orderSearch_click: () => { const t = text('orderNumber'); if (t === '' || int(t) === 0) alertWin(msg('查询名次至少从1开始！')); else byNumber(); },
      __nameSearch_click: () => { const t = text('orderName'); if (t === '') alertWin(msg('查询名称不能为空！')); else rank(t, 1, 10); },
      // searchMineOrder
      ___AllianceList_Button5_click: () => rank(playerInfo().alliance ?? null, 1, 10),
    },
  };
};

const useAllianceListRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: { ___AllianceList_inlineComponent1_CheckOutButton1_click: () => outer.showMembersMsg?.(params?.data) } };
};

// AllianceInfo.show(bean): a MinePopupManager popup, modal
export function showAllianceInfo(bean: any){ minePopup('view.module.alliance.oldAlliance.allianceList.AllianceInfo', useAllianceInfo, { params: { bean } }); }
const useAllianceInfo: UseHook = (api, params) => {
  const bean = params?.bean ?? {};
  const allianceName: string = bean.name;
  const [init] = useState(() => {
    const info = playerInfo(), officalLevel = info.levelId ?? 0;
    const isShow = info.alliance !== allianceName && (officalLevel === AC.TOP_POWER_FOR_ALLIANCE || officalLevel === AC.TOP2_POWER_FOR_ALLIANCE || officalLevel === AC.MIDDLE_ALLIANCE);
    return { officalLevel, isShow };
  });
  const [allianceBean, setBean] = useState<Record<string, any>>({ honor: bean.honor });
  useEffect(() => {
    send('alliance.getAllianceInfo', { allianceName }).then(r => {   // onGetAllianceInfo
      if (r.ok === OK) setBean(b => ({ ...b, leader: r.leader, creator: r.creator, memberCount: r.memberCount, prestigeCount: r.prestigeCount, allinaceInfo: r.allinaceInfo }));
    });
  }, []);
  useNet({
    'alliance.userWantInAlliance': r => alertWin(r.ok === OK ? msg('申请成功{0}', allianceName) : r.errorMsg ?? ''),
    'alliance.setAllianceFriendship': r => alertWin(r.ok === OK ? msg('联盟设置成功') : r.errorMsg ?? ''),
  });
  const relation = (type: number) => send('alliance.setAllianceFriendship', { targetAllianceName: allianceName, type });
  return {
    vars: { allianceName, curRank: bean.rank, allianceBean, officalLevel: init.officalLevel, isShow: init.isShow },
    on: {
      ___AllianceInfo_Button1_click: () => send('alliance.userWantInAlliance', { allianceName }),   // joinUnion
      ___AllianceInfo_Button5_click: () => removeMinePopup(),
      // submitRelation
      __makeFriends_click: () => relation(AC.FRIEND_ALLIANCE),
      __makeArmy_click: () => relation(AC.ENEMY_ALLIANCE),
      __makeMid_click: () => relation(AC.MIDDLE_ALLIANCE),
    },
  };
};

export function register(){
  viewCode.set('view.module.alliance.oldAlliance.allianceList.AllianceList', useAllianceList);
  viewCode.set('view.module.alliance.oldAlliance.allianceList.AllianceList_inlineComponent1', useAllianceListRow);
}
