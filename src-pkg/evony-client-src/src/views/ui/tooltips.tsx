// The client's tooltip windows in view.ui, with the static show / hide / move2Mouse the AS gave them:
//   DescribeTooltip.show(title, desc, e?, amount?, itemEum?)   BuildingDescribeTooltip.show(title, desc)
//   CancelToolTip.show("Barracks" | "Academy")   CastleBuildTip.show(cityCount)   TimeUITip.show(seconds)
//   ServerTimeTooltip.show()
//   conditionTooltip() (UIFactory.getConditionTooltip): setBuildingType / setBean / setBeanRecover /
//     setBuildingDoType / setTroopType / setTechType / setCastleProtectType, then show(); destroy() hides it
//   equipConditionTooltip(): setBeanArr(rows) / setDetail(desc, levUpdata, needTime), show(), destroy()
// All follow the mouse by themselves (./tooltip), so move2Mouse / moveToMouse have nothing to do.
import { useEffect } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { createStore, useSelect } from '../../state/store';
import { useSecond, timeToString, two } from '../../state/clock';
import { msg } from '../../data/client';
import { BuildingEumDefine, TechEumDefine, TroopEumDefine, FortificationEumDefine } from '../../shims/eum';
import { conditionRows, ConditionItem, type ConditionItem as Row } from '../../shims/commonConditionItem';
import { showTooltip, hideTooltip, isTooltipShown } from './tooltip';
import { serverClock } from './kit';
import C from '../../data/constants.json';

const K = C as any;
const noop = (_e?: unknown) => {};

export const DescribeTooltip = {
  show(title: string, desc: string, _e?: unknown, amount = 0, itemEum?: { price?: number } | null){
    const isFlag = amount !== 0, value = isFlag && itemEum ? (itemEum.price ?? 0) * amount : 0;
    showTooltip({ type: 'view.ui.DescribeTooltip', vars: { title, desc, isFlag, value } }, { key: 'DescribeTooltip' });
  },
  hide(){ hideTooltip('DescribeTooltip'); }, move2Mouse: noop,
};
export const BuildingDescribeTooltip = {
  show(title: string, desc: string, _e?: unknown){ showTooltip({ type: 'view.ui.BuildingDescribeTooltip', vars: { title, desc } }, { key: 'BuildingDescribeTooltip' }); },
  hide(){ hideTooltip('BuildingDescribeTooltip'); }, move2Mouse: noop,
};
export const CancelToolTip = {
  show(kind: string, _e?: unknown){
    const descText = kind === 'Barracks' ? msg('取消军队提示') : kind === 'Academy' ? msg('取消科技提示') : '';
    showTooltip({ type: 'view.ui.CancelToolTip', vars: { descText } }, { key: 'CancelToolTip' });
  },
  hide(){ hideTooltip('CancelToolTip'); }, move2Mouse: noop,
};
// CastleBuildTip.aryLength = the lord's number of cities: the title a new city needs
const NOBILITY = ['', '骑士', '准男爵', '男爵', '子爵', '伯爵', '侯爵', '公爵', '下级亲王', '上级亲王'];
export const CastleBuildTip = {
  show(aryLength: number, _e?: unknown){ showTooltip({ type: 'view.ui.CastleBuildTip', vars: { len: aryLength, nobility: NOBILITY[aryLength] ? msg(NOBILITY[aryLength]) : undefined } }, { key: 'CastleBuildTip' }); },
  hide(){ hideTooltip('CastleBuildTip'); },
};
export const TimeUITip = {
  show(time: number, _e?: unknown){ showTooltip({ type: 'view.ui.TimeUITip', vars: { _time: timeToString(time) } }, { key: 'TimeUITip' }); },
  hide(){ hideTooltip('TimeUITip'); },
};
// ServerTimeTooltip: the server's name and its clock (Context.serverYear...)
const useServerTime: UseHook = () => {
  useSecond(); const d = serverClock();
  const ctx = { serverYear: d.getFullYear(), serverMonth: d.getMonth() + 1, serverDate: d.getDate(), serverHours: d.getHours(), serverMinutes: d.getMinutes() };
  return { vars: { Context: { getInstance: () => ctx }, GameConfig: { instance: { strserverAlias: serverAlias, serverID } }, UIUtil: { FormatTwoString: two } } };
};
let serverAlias = 'Local', serverID = 'local';
fetch(new URL('/config2.xml', location.href)).then(r => (r.ok ? r.text() : '')).then(t => {
  const g = (tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(t)?.[1];
  serverAlias = g('serverAlias') ?? serverAlias; serverID = g('serverID') ?? serverID;
}).catch(() => {});
export const ServerTimeTooltip = {
  show(_e?: unknown){ showTooltip({ type: 'view.ui.ServerTimeTooltip', use: useServerTime }, { key: 'ServerTimeTooltip' }); },
  hide(){ hideTooltip('ServerTimeTooltip'); },
};

// ---------- ConditionTooltip ----------
interface CondState { title: string; desc: string; bean: any; recover: any; destructTime: number; buildingTime: string | null; view: 'update' | 'destruct' }
const cond = createStore<CondState>({ title: '', desc: '', bean: null, recover: null, destructTime: 0, buildingTime: null, view: 'update' });
const RECYCLE = K.BuildingConstants?.DESTRUCT_RESOURSE_RECYCLE_RATE ?? 50;
const useConditionTooltip: UseHook = (api) => {
  const s = useSelect(cond, x => x);
  useSecond();   // the resource rows follow the city's stock
  const dataP: Row[] = conditionRows(s.bean);
  const recoverDataP: Row[] = [];
  const r = s.recover;
  if (r){
    if (r.food > 0) recoverDataP.push(ConditionItem.food(r.food * RECYCLE / 100));
    if (r.wood > 0) recoverDataP.push(ConditionItem.wood(r.wood * RECYCLE / 100));
    if (r.stone > 0) recoverDataP.push(ConditionItem.stone(r.stone * RECYCLE / 100));
    if (r.iron > 0) recoverDataP.push(ConditionItem.iron(r.iron * RECYCLE / 100));
  }
  // conditionContain (a ViewStack sized to its page): the build conditions, or what demolishing gives back
  const rows = s.view === 'update' ? dataP.length : recoverDataP.length;
  useEffect(() => { api.set('conditionContain', { selectedChild: s.view === 'update' ? 'updateBuilding_view' : 'desctructBuilding_view', height: 28 * rows + 35 }); }, [s.view, rows]);
  return { vars: { title: s.title, desc: s.desc, dataP, recoverDataP, buildingTime: s.buildingTime } };
};
const COND_KEY = 'ConditionTooltip';
export const conditionTooltipApi = {
  setTroopType(what: string, type: number){ const t = TroopEumDefine.getTroopEumByType(type); cond.set({ title: what + ':' + (t?.name ?? ''), desc: t?.desc ?? '' }); },
  setCastleProtectType(what: string, type: number){ const f = FortificationEumDefine.getFortificationEumByType(type); cond.set({ title: what + ':' + (f?.name ?? ''), desc: f?.desc ?? '' }); },
  setTechType(what: string, type: number, level: number){
    const t: any = TechEumDefine.getTechEumByType(type);
    cond.set({ title: level < 10 ? what + ' ' + (t?.name ?? '') + ' ' + msg('到等级{0}', level) : (t?.name ?? '') + ' ' + msg('到等级10（最高）'), desc: t?.desc ?? '' });
  },
  // setBuildingType(what, type, level): level -1 is a new building, 0 a demolition's last level
  setBuildingType(what: string, type: number, level: number){
    const e = BuildingEumDefine.getBuildingEumByType(type), name = BuildingEumDefine.getName(type);
    let title = cond.get().title;
    if (level === -1){ cond.set({ title: msg('{0}{1}tolv{2}', what, name, 1), desc: e?.getUpLevelDesc(0)?.upLevelDesc ?? '' }); return; }
    if (level === 0) title = msg('desctruct{0}{1}', what, name, level);
    if (level > 0 && what === msg('升级')) title = msg('{0}{1}tolv{2}', what, name, level + 1);
    else if (level > 0 && what === msg('拆除')) title = msg('{0}{1}tolv{2}', what, name, level);
    cond.set({ title, desc: e?.getUpLevelDesc(level)?.upLevelDesc ?? '' });
  },
  setBean(c: any){ cond.set({ bean: c, buildingTime: c ? timeToString(c.time ?? 0) : null, view: 'update' }); },
  setBeanRecover(c: any){ cond.set(s => ({ recover: c, buildingTime: timeToString(s.destructTime) })); },
  setBuildingDoType(kind: string, time: number){
    if (kind === 'desctructBuilding') cond.set({ destructTime: time, view: 'destruct', desc: msg('拆除文字提示') });
    else cond.set({ view: 'update' });
  },
  show(_e?: unknown){ if (!isTooltipShown(COND_KEY)) showTooltip({ type: 'view.ui.ConditionTooltip', use: useConditionTooltip }, { key: COND_KEY }); },
  moveToMouse(_e?: unknown){ conditionTooltipApi.show(); },
  destroy(){ hideTooltip(COND_KEY); },
};
export const conditionTooltip = () => conditionTooltipApi;

// ---------- EquipConditionTooltip ----------
const equip = createStore<{ dataP: Row[]; desc: string; levUpdata: string; needTime: string }>({ dataP: [], desc: '', levUpdata: '', needTime: '' });
const useEquipConditionTooltip: UseHook = () => {
  const s = useSelect(equip, x => x);
  return { vars: { dataP: s.dataP, desc: s.desc, levUpdata: s.levUpdata, needTime: s.needTime } };
};
const EQUIP_KEY = 'EquipConditionTooltip';
export const equipConditionTooltipApi = {
  setBeanArr(rows: Row[]){ equip.set({ dataP: rows ?? [] }); },
  setDetail(desc: string, levUpdata: string, needTime: string){ equip.set({ desc, levUpdata, needTime }); },
  show(_e?: unknown){ if (!isTooltipShown(EQUIP_KEY)) showTooltip({ type: 'view.ui.EquipConditionTooltip', use: useEquipConditionTooltip }, { key: EQUIP_KEY }); },
  moveToMouse(_e?: unknown){ equipConditionTooltipApi.show(); },
  destroy(){ hideTooltip(EQUIP_KEY); },
};
export const equipConditionTooltip = () => equipConditionTooltipApi;

export function register(){}
