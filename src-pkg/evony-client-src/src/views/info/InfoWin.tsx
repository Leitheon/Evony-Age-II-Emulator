// InfoWin.as: the Reports window. Tabs: enemy alarms (EnemyInfoDataGrid), my armies (ArmyInfoDataGrid), allied
// armies (FriendArmyInfoDataGrid), and the report lists (PublicReportCanvas) for battle, scout, trade and other
// reports, with the unread count over each report tab. Opening it (refresh) goes to the tab with the most unread
// reports, or the enemy alarms when there are none.
import { useEffect, useMemo, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, createStore, bus } from '../../state/store';
import { game } from '../../state/game';
import { windows } from '../../ui/windows/allWindows';
import { removeByKey } from '../../ui/windows/popups';
import { msg } from '../../data/client';
import { Coordinate } from '../../shims/factory';
import { curCastle } from '../../state/game';
import C from '../../data/constants.json';
import type { ArmyBean } from '../../net/protocol';
import { clickSlot, labelType } from './flexKit';

const OC = (C as any).ObjConstants, AC = (C as any).ArmyConstants ?? {};

// PublicReportCanvas.refresh(type), as InfoWin calls it on the canvas it holds.
export const reportList = createStore<{ type: number; seq: number }>({ type: OC.REPORT_TYPE_ARMY, seq: 0 });
export const refreshReports = (type: number) => reportList.set(s => ({ type, seq: s.seq + 1 }));

// Context.getPlayerBean() as InfoWin's bindings read it (the army lists).
const playerBean = () => {
  const s = game.get();
  return { enemyArmysArray: s.enemyArmys, selfArmysArray: s.selfArmys, friendArmysArray: s.friendArmys, returnReport: !!(s.player as any)?.returnReport, playerInfo: s.info,
    newReportCount_army: s.newReport.army, newReportCount_scout: s.newReport.scout, newReportCount_trade: s.newReport.trade, newReportCount_other: s.newReport.other };
};
export const ContextVar = { getInstance: () => ({ getPlayerBean: playerBean, facebookUser: false, bVisitor: false, getCurCastle: () => curCastle() }) };

const useInfoWin: UseHook = (api) => {
  const counts = useSelect(game, s => s.newReport);
  useSelect(game, s => s.enemyArmys); useSelect(game, s => s.selfArmys); useSelect(game, s => s.friendArmys);
  const { event, seq } = useSelect(windows, s => s);
  const armyCount = counts.army, scoutCount = counts.scout, tradeCount = counts.trade, otherCount = counts.other;
  const go = (vs: number, bar?: number) => { api.set('viewstack1', { selectedIndex: vs, selectedChild: undefined }); if (bar !== undefined) api.set('buttonBar', { selectedIndex: bar }); };
  // refresh() -> setSelectedIndex(): the tab with the most unread reports
  useEffect(() => {
    if (event !== 'InfoWin.open') return;
    const max = Math.max(0, armyCount, scoutCount, tradeCount, otherCount);
    if (max === 0) go(0, 0);
    else if (max === armyCount){ refreshReports(OC.REPORT_TYPE_ARMY); go(3, 3); }
    else if (max === scoutCount){ refreshReports(OC.REPORT_TYPE_SCOUT); go(3, 4); }
    else if (max === tradeCount){ refreshReports(OC.REPORT_TYPE_TRADE); go(3, 5); }
    else if (max === otherCount){ refreshReports(OC.REPORT_TYPE_OTHER); go(3, 6); }
  }, [event, seq]);
  // Live (Fox's Basilisk screenshots, Oct 29 2026): the tabs are as wide as their labels need, ARMY MOVEMENT 140 and
  // ALLIES INFO 110, the others sharing the rest (86 each), and the report counts' fixed places (x 409, 495, 581,
  // 667) sit on the Army, Scout, Trade and Others tabs drawn so.
  useEffect(() => { api.set('buttonBar', { $labelRoom: 30 }); }, []);
  // destroy(): the army lists' popups close with the window
  useEffect(() => () => { removeByKey('view.module.info.infoWin.ArmyInfoWin'); }, []);
  return {
    vars: { armyCount, scoutCount, tradeCount, otherCount, Context: ContextVar },
    on: {
      // clickHandler
      __buttonBar_itemClick: (e) => {
        const i = e.index ?? 0;
        if (i === 3){ refreshReports(OC.REPORT_TYPE_ARMY); go(3); }
        else if (i === 4){ refreshReports(OC.REPORT_TYPE_SCOUT); go(3); }
        else if (i === 5){ refreshReports(OC.REPORT_TYPE_TRADE); go(3); }
        else if (i === 6){ refreshReports(OC.REPORT_TYPE_OTHER); go(3); }
        else go(i);
      },
    },
  };
};

// ---------- the army lists ----------
// ArmyInfoWin.show(armyBean)
export function showArmyInfo(bean: ArmyBean){
  import('./ArmyWins').then(m => m.showArmyInfoWin(bean));
}

// EnemyInfoDataGrid: incoming enemy armies, ten to a page, with an "ignore" check box per army (the alarm skips
// ignored ones).
export const ignoreList: number[] = [];
// changeIgnoreList: the bean's "selected" flips (in place, as the AS did; the alarm reads it) and CheckEnemy tells
// the toolbar to look again.
export function changeIgnoreList(b: any){ if (!b) return; b.selected = !b.selected; bus.emit('CheckEnemy'); }
const useEnemyInfoDataGrid: UseHook = (api, params) => {
  const dp = params?.dataProvider;
  const all: any[] = dp ? Array.from(dp) : [];
  const [curPage, setPage] = useState(1);
  const pageSize = 10;
  const totalPage = Math.ceil(all.length / pageSize);
  // set dataProvider: a new list starts at its first page
  useEffect(() => { setPage(1); }, [dp]);
  const page = useMemo(() => {
    const rows = all.length <= pageSize ? all : all.slice((curPage - 1) * pageSize, curPage * pageSize);
    for (const r of rows) if (ignoreList.includes(r.armyId)) r.selected = true;
    return rows;
  }, [dp, curPage]);
  useEffect(() => { api.set('selectpage', { visible: totalPage !== 0 }); }, [totalPage]);
  const showPage = (d: number) => { const p = curPage + d; if (p >= 1 && p <= totalPage) setPage(p); };
  return {
    vars: { armyInfoData: page, curPage, totalPage, lookUpStr: msg('查看'), armyView: showArmyInfo, changeIgnoreList },
    on: { ___EnemyInfoDataGrid_Button1_click: () => showPage(-1), ___EnemyInfoDataGrid_Button2_click: () => showPage(1) },
  };
};
const useArmyInfoDataGrid: UseHook = (_api, params) => ({ vars: { armyInfoData: params?.dataProvider ?? [], lookUpStr: msg('查看'), armyView: showArmyInfo } });

// TargetPositionLabel (the From / To columns): "name(x,y)", "--" for no name, "(- -)" off the map.
export function targetPositionText(a: any, type: string){
  if (!a) return '';
  const start = type === 'start';
  const c = new Coordinate(Number(start ? a.startFieldId : a.targetFieldId) || 0);
  const name = (start ? a.startPosName : a.targetPosName) ?? '--';
  return c.x < 0 || c.y < 0 ? `${name}(- -)` : `${name}(${c.x},${c.y})`;
}
const targetLabel = (type: string): UseHook => (api, params) => {
  const text = targetPositionText(params?.data, type);
  useEffect(() => { api.set('#self', { text }); }, [text]);
  return {};
};
// The "View" button in each row (parentDocument.armyView(data)).
const viewButton = (id: string): UseHook => (_api, params) => ({ slots: { [id]: clickSlot(id, () => showArmyInfo(params?.data)) } });
// The enemy list's check box shows data.selected.
const useEnemyCheck: UseHook = (api, params) => {
  const d = params?.data;
  useEffect(() => { api.set('chkBox', { selected: !!d?.selected }); }, [d]);
  return { on: { __chkBox_click: () => changeIgnoreList(d) } };
};

export function register(){
  viewCode.set('view.module.info.InfoWin', useInfoWin);
  viewCode.set('view.module.info.EnemyInfoDataGrid', useEnemyInfoDataGrid);
  viewCode.set('view.module.info.ArmyInfoDataGrid', useArmyInfoDataGrid);
  viewCode.set('view.module.info.FriendArmyInfoDataGrid', useArmyInfoDataGrid);
  viewCode.set('view.module.info.EnemyInfoDataGrid_inlineComponent1', useEnemyCheck);
  for (const g of ['EnemyInfoDataGrid', 'ArmyInfoDataGrid', 'FriendArmyInfoDataGrid']){
    viewCode.set(`view.module.info.${g}_inlineComponent3`, targetLabel('start'));
    viewCode.set(`view.module.info.${g}_inlineComponent4`, targetLabel('target'));
    viewCode.set(`view.module.info.${g}_inlineComponent7`, viewButton(`_${g}_inlineComponent7_CheckOutButton1`));
  }
  // ArmyMissionLabel.set missionType, ArmyDirectionLabel.set direction
  labelType('view.module.info.ArmyMissionLabel', p => armyMissionText(Number(p.missionType)));
  labelType('view.module.info.ArmyDirectionLabel', p => armyDirectionText(Number(p.direction)));
}

export function armyMissionText(t: number){
  switch (t){
    case OC.ARMY_MISSION_CONSTRUCT: return msg('筑城');
    case OC.ARMY_MISSION_OCCUPY: return msg('攻击');
    case OC.ARMY_MISSION_SCOUT: return msg('侦察');
    case OC.ARMY_MISSION_SEND: return msg('派遣');
    case OC.ARMY_MISSION_TRANS: return msg('运输');
    case OC.ARMY_MISSION_COLONIZE: return msg('殖民');
    case OC.ARMY_MISSION_ANTI_COLONIAL: return msg('协助反殖民');
    case OC.ARMY_MISSION_SUPPRESS: return msg('镇压');
    default: return 'mission.' + t;
  }
}
export function armyDirectionText(d: number){
  if (d === AC.ARMY_BACKWARD) return msg('军队返回');
  if (d === AC.ARMY_STAY) return msg('驻扎');
  return msg('进军');
}
