// NewArmyWin.as: the march window: target coordinates (or a bookmark), mission, hero, camp time, the troops
// (TroopInput, at most what the Rally Spot allows) and resources (ResourceInput) to take, the travel time and
// arrival, the food the march eats and the load left; saved troop settings; and the march itself (army.newArmy).
// Like the client's single NewArmyWin, its state lives here between showings (so a bookmark can be picked and the
// troops typed in stay).
import { useEffect } from 'react';
import { viewCode, type UseHook, type FlexApi } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { windows, switchToFuncWindow } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { timeToString } from '../../state/clock';
import { TroopEumDefine } from '../../shims/eum';
import { Coordinate } from '../../shims/factory';
import { liveResource } from '../../shims/resources';
import { TF, OC, FC, BC, TROOP_FIELD, functionWindow } from '../../shims/military';
import { backToTrainningField } from './TrainningField';
import type { HeroBean } from '../../net/protocol';

export const EVENT_SHOW = 'NewArmy.open';
export const EVENT_COORDINATE = 'NewArmyWin.coordinate';
// NewArmyEventData (FieldInfoWin and others open the window with one)
export interface NewArmyEventData { x: number; y: number; missionType: number; isNpc?: boolean }
const REC_SIZE = 60000;   // NewArmyWin.recSize
const mapSize = () => ({ x: game.get().player?.mapSizeX || 800, y: game.get().player?.mapSizeY || 800 });

// troopObjAry's order, and the TroopInput / ResourceInput ids
const TROOPS: Array<[string, number]> = [['input_peasants', TF.T_PEASANTS], ['input_militia', TF.T_MILITIA], ['input_scouter', TF.T_SCOUTER], ['input_pikemen', TF.T_PIKEMAN], ['input_swordsmen', TF.T_SWORDSMEN],
  ['input_archer', TF.T_ARCHER], ['input_carriage', TF.T_CARRIAGE], ['input_lightCavalry', TF.T_LIGHTCAVALRY], ['input_heavyCavalry', TF.T_HEAVYCAVALRY], ['input_ballista', TF.T_BALLISTA],
  ['input_batteringRam', TF.T_BATTERINGRAM], ['input_catapult', TF.T_CATAPULT]];
const RESOURCES = ['input_food', 'input_wood', 'input_stone', 'input_iron', 'input_gold'];
// the speed research each type marches with: Compass for foot, Horseback Riding for the rest (speedFood)
const FOOT = new Set([TF.T_ARCHER, TF.T_MILITIA, TF.T_PEASANTS, TF.T_PIKEMAN, TF.T_SCOUTER, TF.T_SWORDSMEN]);
const MISSIONS = () => [
  { label: msg('运输'), data: OC.ARMY_MISSION_TRANS }, { label: msg('派遣'), data: OC.ARMY_MISSION_SEND }, { label: msg('侦察'), data: OC.ARMY_MISSION_SCOUT },
  { label: msg('攻击'), data: OC.ARMY_MISSION_OCCUPY }, { label: msg('殖民'), data: OC.ARMY_MISSION_COLONIZE }];
const SETTINGS = [{ label: 'Normal' }, { label: 'Last setting' }, { label: 'Settings 1' }, { label: 'Settings 2' }, { label: 'Settings 3' }];
const emptyHero = (): HeroBean => ({ name: ' - - ', id: -1 });

// handles to the inputs' NumberRegulates (src/views/ui/inputs: handle.numInput)
type Handle = { numInput?: { currentValue: number; preValue: number; refresh(): void; setValue(v: number): void; setMyText(t: string): void } };
const handles: Record<string, Handle> = Object.fromEntries([...TROOPS.map(([id]) => id), ...RESOURCES].map(id => [id, {}]));
const val = (id: string) => handles[id].numInput?.currentValue ?? 0;

// the window's state (the AS instance's fields)
const m = {
  shown: false, stowListOpen: false, api: null as FlexApi | null,
  newArmyData: { x: 0, y: 0, missionType: OC.ARMY_MISSION_TRANS, isNpc: false } as NewArmyEventData,
  heros: [] as HeroBean[], selectedHero: emptyHero(), missionTypeSelectedIndex: 0,
  maxTroopLimit: 0, maxNum: 0, troopCanAdd: 0, troopAmount: 0,
  loadSkillParam: 0, marchSkillParam: 0, driveSkillParam: 0, transportStationParam: 0, transportSpeedAdd: false,
  costObj: {} as Record<number, number>, loadObj: {} as Record<number, number>, speedObj: {} as Record<number, number>,
  portableFood: 0, loads: 0, needTime: 0, needTimeStr: '', needFood: 0, leftFood: 0, leftSpace: 0, encampTime: 0, disCount: 0, reachTime: '',
  TypeId: 0, Costnum: 0, distane: 0, hourText: '', minuteText: '', xText: '0', yText: '0',
  curSel: 'Normal', setBtnEnable: false, lastTroopSet: {} as Record<string, number>,
  param: {} as Record<string, any>,
};
const render = () => m.api?.setVars({ tick: (m.api.vars.tick ?? 0) + 1 });
const food = () => liveResource(curCastle())?.food ?? 0;

// countDistance: the shortest way across the world's wrapping edges
export function countDistance(from?: { x: number; y: number } | null, to?: { x: number; y: number } | null){
  const { x: W, y: H } = mapSize(), me = new Coordinate(curCastle()?.fieldId ?? 0);
  const a = from ?? { x: me.x, y: me.y }, b = to ?? { x: m.newArmyData.x, y: m.newArmyData.y };
  let d = Infinity;
  for (const dx of [0, W, -W]) for (const dy of [0, H, -H]) d = Math.min(d, Math.hypot(a.x - (b.x + dx), a.y - (b.y + dy)));
  return d;
}
const getdistance = () => countDistance(null, { x: parseInt(m.xText) || 0, y: parseInt(m.yText) || 0 });

// speedFood(num, type, distance): food, load and travel time for what's chosen
function speedFood(num: number, type: number, distance: number){
  m.portableFood = 0; m.loads = 0; m.TypeId = type; m.Costnum = num; m.distane = distance;
  const dist = distance * REC_SIZE, eum = TroopEumDefine.getTroopEumByType(type);
  m.troopAmount = TROOPS.reduce((n, [id]) => n + val(id), 0);
  m.troopCanAdd = m.maxNum - m.troopAmount;
  if (eum){
    const heroSpeed = Number(m.selectedHero?.speed ?? 0);
    m.costObj[type] = eum.foodRequest * 2 * num;
    m.loadObj[type] = eum.load * num * (1 + m.loadSkillParam / 100);
    m.speedObj[type] = num !== 0 ? eum.speed * (1 + (FOOT.has(type) ? m.marchSkillParam : m.driveSkillParam) / 100) * (1 + heroSpeed / 100) : 0;
  }
  for (const v of Object.values(m.loadObj)) m.loads += v;
  const speeds = Object.values(m.speedObj).filter(v => v > 0);
  let slowest = speeds.length ? Math.trunc(speeds[0]) : 0;
  for (const s of speeds) if (slowest > s) slowest = Math.trunc(s);
  if (m.transportSpeedAdd) slowest = m.transportStationParam * slowest;
  m.needTime = slowest !== 0 ? Math.trunc(dist / slowest * 1000) : 0;
  // the city's and the lord's march-time buffs
  const now = Date.now() - game.get().timeDiff;
  let until = 0;
  for (const b of curCastle()?.buffs ?? []) if (String(b.typeId ?? '').indexOf('IncArmyActionTimeBuff') !== -1 && (b.endTime ?? 0) > until) until = b.endTime ?? 0;
  if (until > 0) m.needTime += Math.trunc(m.needTime * (until - now > 8 * 3600000 ? 60 : until - now > 4 * 3600000 ? 40 : 20) / 100);
  until = 0;
  for (const b of game.get().buffs) if (String(b.typeId ?? '').indexOf('ReduceArmyActionBuff') !== -1 && (b.endTime ?? 0) > until) until = b.endTime ?? 0;
  if (until > 0) m.needTime -= Math.trunc(m.needTime * (until - now > 8 * 3600000 ? 105 : until - now > 4 * 3600000 ? 70 : 35) / 100);
  for (const b of game.get().buffs) if (String(b.typeId ?? '').indexOf('HarvesterWagesBuff') !== -1) m.needTime = Math.trunc(m.needTime * 90 / 100);
  m.needTimeStr = timeToString(m.needTime / 1000);
  for (const c of Object.values(m.costObj)) m.portableFood = Math.trunc(m.portableFood + c * (m.needTime / 3600 / 1000));
  m.needFood = m.portableFood;
  if (!m.newArmyData.isNpc && (m.newArmyData.missionType === OC.ARMY_MISSION_OCCUPY || m.newArmyData.missionType === OC.ARMY_MISSION_COLONIZE))
    for (const b of game.get().buffs) if (String(b.typeId ?? '').indexOf('EasterPVPBuff') !== -1) m.needFood = Math.trunc(m.needFood * (1 - 0.2));
  m.leftFood = Math.floor(food() - m.needFood);
  m.leftSpace = Math.floor(m.loads - m.portableFood);
  if (m.hourText !== '' || m.minuteText !== '') timeInPutChange();
  render();
}
const recalcAll = () => { for (const [id, t] of TROOPS) speedFood(val(id), t, getdistance()); };

// timeInPutChange: the camp time, the food it eats, the time out
function timeInPutChange(){
  const cost = Object.values(m.costObj).reduce((n, v) => n + v, 0);
  if ((parseInt(m.hourText) || 0) >= 24){ m.hourText = '24'; m.minuteText = '00'; m.api?.set('hourInput', { text: '24' }); m.api?.set('mimuteInput', { text: '00' }); }
  if ((parseInt(m.minuteText) || 0) > 60){ m.minuteText = '60'; m.api?.set('mimuteInput', { text: '60' }); }
  m.encampTime = ((parseInt(m.hourText) || 0) * 60 + (parseInt(m.minuteText) || 0)) * 60 * 1000;
  m.needFood = Math.trunc(m.portableFood + cost * (m.encampTime / 1000 / 3600));
  m.leftFood = Math.floor(food() - m.needFood);
  m.leftSpace = m.loads - m.needFood;
  m.needTimeStr = timeToString((m.needTime + m.encampTime) / 1000);
  render();
}
// getNowTime: arrival in the player's clock, "M-D h:m:s"
function getNowTime(){
  const d = new Date(m.needTime + m.encampTime + Date.now());
  return `${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`;
}
function setCoordinateText(x: number, y: number){ m.xText = String(x); m.yText = String(y); m.api?.set('input_x', { text: m.xText }); m.api?.set('input_y', { text: m.yText }); }
// targetChange: to a city of yours or your alliance's with a Relief Station here, the march is faster
function targetChange(){
  const c = curCastle(), info = game.get().info;
  const station = (c?.buildings ?? []).some(b => b.typeId === BC.TYPE_TRANSPORT_STATION);
  if (station && (info?.alliance != null || (info?.castleCount ?? 0) > 1)){
    const fieldId = (parseInt(m.yText) || 0) * mapSize().y + (parseInt(m.xText) || 0);
    cmd('field.getOtherFieldInfo', { castleId: c!.id, fieldId }).then(otherFieldInfo);
  } else recalcAll();
  m.disCount = getdistance();
  if (m.hourText !== '' || m.minuteText !== '') timeInPutChange();
  render();
}
function otherFieldInfo(r: any){
  if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); setCoordinateText(0, 0); return; }
  const me = game.get().info, b = r.bean ?? {};
  if (b.userName === me?.userName || b.allianceName === me?.alliance){
    if ((b.type ?? 0) > 10){ m.transportSpeedAdd = true; getTroopParam(); }
  } else m.transportSpeedAdd = false;
  recalcAll();
}
function getTroopParam(){
  cmd('army.getTroopParam', { castleId: curCastle()!.id }).then(r => {
    if (r.ok !== OK) return;
    m.loadSkillParam = r.loadSkillParam ?? 0; m.marchSkillParam = r.marchSkillParam ?? 0; m.driveSkillParam = r.driveSkillParam ?? 0; m.transportStationParam = r.transportStationParam ?? 0;
    render();
  });
}
// heroes sent from this window since it opened: off the list at once, even before the server's word that they left
const sentHeros = new Set<number>();
function freeHeros(){
  m.heros = [emptyHero(), ...(curCastle()?.heros ?? []).filter(h => h.status === 0 && !sentHeros.has(h.id ?? -1))];
  m.selectedHero = m.heros[0];
  let i = 0;
  // setDefaultHero: attacks and colonizing take the first hero
  if ((m.newArmyData.missionType === OC.ARMY_MISSION_OCCUPY || m.newArmyData.missionType === OC.ARMY_MISSION_COLONIZE) && m.heros.length > 1){
    i = 1; m.selectedHero = m.heros[1];
    if (m.TypeId !== 0) speedFood(m.Costnum, m.TypeId, m.distane);
  }
  m.api?.set('heroSelCom', { selectedIndex: i });
}
// useFlagChange: a War Ensign takes 25% more troops, a Horde (the item) ten times as many
function useFlagChange(api: FlexApi){
  m.maxNum = api.get('useFlag').selected ? Math.trunc(m.maxTroopLimit * 1.25) : m.maxTroopLimit;
  m.troopCanAdd = m.maxNum - m.troopAmount;
  if (api.get('useHorde').selected){ m.maxNum *= 10; m.troopCanAdd = m.maxNum - m.troopAmount; }
  render();
}
function setTroopInput(t: Record<string, number> | undefined){ for (const [id, type] of TROOPS) handles[id].numInput?.setValue(t?.[TROOP_FIELD[type]] ?? 0); }
function troopBean(){ const t: Record<string, number> = {}; for (const [id, type] of TROOPS) t[TROOP_FIELD[type]] = val(id); return t; }

// refresh(): each time the window is shown
function refresh(api: FlexApi, data: any){
  const c = curCastle(); if (!c) return;
  let mult = ({ [FC.POWER_NORMAL]: 1, [FC.POWER_COUNTY]: 1.25, [FC.POWER_STATE]: 1.5, [FC.POWER_NATION]: 2, [FC.POWER_WORLD]: 3 } as Record<number, number>)[c.powerlevel ?? FC.POWER_NORMAL] ?? 1;
  for (const b of game.get().buffs){ if (b.typeId === 'HauntedCastleBuf' || b.typeId === 'HauntedCastleAdvBuf') mult += 0.25; if (b.typeId === 'EasterPVPBuff') mult += 0.1; }
  for (const b of c.buildings ?? []) if (b.typeId === BC.TYPE_TRAINNING_FEILD){
    const L = b.level ?? 0;
    m.maxTroopLimit = Math.trunc(L > 10 ? 10 * 10000 * mult + (L - 10) * 15000 : L * 10000 * mult);
    m.maxNum = m.maxTroopLimit; m.troopCanAdd = m.maxTroopLimit;
  }
  m.newArmyData = data && typeof data === 'object' && 'missionType' in data ? { ...data } : { x: 0, y: 0, missionType: OC.ARMY_MISSION_TRANS, isNpc: false };
  m.missionTypeSelectedIndex = Math.max(-1, MISSIONS().findIndex(x => x.data === m.newArmyData.missionType));
  api.set('_NewArmyWin_ComboBox1', { selectedIndex: m.missionTypeSelectedIndex });
  setCoordinateText(m.newArmyData.x, m.newArmyData.y);
  sentHeros.clear();
  freeHeros();
  m.leftFood = Math.floor(food());
  getTroopParam();
  m.disCount = getdistance();
  if (m.shown && !m.stowListOpen){
    // numInit
    for (const id of [...RESOURCES, ...TROOPS.map(([id]) => id)]) handles[id].numInput?.refresh();
    api.set('useFlag', { selected: false }); api.set('useHorde', { selected: false });
    api.set('troopConfig', { selectedIndex: 0 });
  } else m.stowListOpen = false;
  m.shown = true;
  cmd('army.IsDropItemInCastle', { x: m.newArmyData.x, y: m.newArmyData.y }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
  render();
}

// sendArmy
function sendArmy(api: FlexApi){
  const p = m.param;
  p.resource = { wood: val('input_wood'), food: val('input_food'), iron: val('input_iron'), gold: val('input_gold'), stone: val('input_stone') };
  p.troops = troopBean();
  if (m.selectedHero) p.heroId = m.selectedHero.id;
  p.targetPoint = (parseInt(m.yText) || 0) * mapSize().y + (parseInt(m.xText) || 0);
  p.missionType = m.newArmyData.missionType;
  p.restTime = m.encampTime / 1000;
  p.useFlag = !!api.get('useFlag').selected;
  p.useItem = !!api.get('useHorde').selected;
  m.troopAmount = TROOPS.reduce((n, [id]) => n + val(id), 0);
  const heroId = p.heroId;
  const send = () => cmd('army.newArmy', { castleId: curCastle()!.id, newArmyBean: { ...p } }).then(r => {
    // onNewArmyResponse
    if (r.ok === OK){ if (heroId != null && heroId >= 0) sentHeros.add(heroId); alertWin(msg('出征成功您可以在军情情报中看到你的部队的信息')); freeHeros(); m.lastTroopSet = p.troops; render(); }
    else alertWin(r.errorMsg ?? '');
  });
  if (m.needFood > food()) alertWin(msg('资源不够出征耗粮大于本城资源'));
  else if (m.troopAmount === 0) alertWin(msg('请最少选一名士兵'));
  else if (m.leftSpace < 0) alertWin(msg('负重空间不够'));
  else if (m.newArmyData.missionType === OC.ARMY_MISSION_CONSTRUCT) alertWin(msg('是否遣送部队回城'), yes => { p.backAfterConstruct = yes; send(); }, msg('是'), msg('否'));
  else send();
}

// StowLists.setCoordinate: switchToFuncWindow (the window refreshes) and then the coordinates arrive
let pendingRefresh = false, pendingCoord: { x: number; y: number } | null = null;
export function sendCoordinate(c: { x: number; y: number }){ pendingCoord = c; pendingRefresh = true; bus.emit(EVENT_COORDINATE, c); }
function applyCoordinate(){
  const c = pendingCoord; if (!c) return;
  pendingCoord = null;
  m.newArmyData.x = c.x; m.newArmyData.y = c.y; setCoordinateText(c.x, c.y); targetChange();
}

const useNewArmyWin: UseHook = (api) => {
  m.api = api;
  const { event, seq, data } = useSelect(windows, s => s);
  const castle = useSelect(game, s => curCastle(s));
  const configs = useSelect(game, s => s.player?.troopConfigBeans);
  useEffect(() => {
    for (const id of Object.keys(handles)) api.set(id, { handle: handles[id] });
    // (a ResourceInput is as tall as Flex measured its row: the number box)
    for (const id of RESOURCES) api.set(id, { height: 27 });
    // a bookmark picked in StowLists (onGetCoordinate), when the window is already shown
    const off = bus.on(EVENT_COORDINATE, () => { if (!pendingRefresh) applyCoordinate(); });
    return () => { off(); if (m.api === api) m.api = null; };
  }, []);
  useEffect(() => { if (event === EVENT_SHOW){ refresh(api, data); pendingRefresh = false; applyCoordinate(); } }, [seq]);
  // the timer: the arrival time and the city's resources, every second while shown
  useEffect(() => {
    const t = setInterval(() => { m.reachTime = getNowTime(); m.leftFood = Math.floor(food() - m.needFood); render(); }, 1000);
    return () => clearInterval(t);
  }, []);
  const res = liveResource(castle);
  return {
    vars: {
      newArmyData: m.newArmyData, missionTypeArray: MISSIONS(), missionTypeSelectedIndex: m.missionTypeSelectedIndex, heros: m.heros,
      leftFood: m.leftFood, leftSpace: m.leftSpace, resource: { wood: { amount: res?.wood ?? 0 }, stone: { amount: res?.stone ?? 0 }, iron: { amount: res?.iron ?? 0 }, gold: res?.gold ?? 0 },
      troops: castle?.troop ?? {}, troopCanAdd: m.troopCanAdd, disCount: m.disCount, setTroopArray: SETTINGS, setBtnEnable: m.setBtnEnable,
      needTimeStr: m.needTimeStr, reachTime: m.reachTime, needFood: m.needFood,
      // the inputs' callbacks
      speedFood, carryResouce: () => { m.leftSpace = m.loads - m.needFood - RESOURCES.reduce((n, id) => n + val(id), 0); render(); },
      targetChange: () => {},
    },
    on: {
      // the coordinates (NumberInput: digits only)
      'input_x.change': e => { m.xText = String(e.value ?? '').replace(/\D/g, ''); targetChange(); },
      'input_y.change': e => { m.yText = String(e.value ?? '').replace(/\D/g, ''); targetChange(); },
      ___NewArmyWin_Button1_click: () => { m.stowListOpen = true; switchToFuncWindow('StowList.open'); },
      ___NewArmyWin_ComboBox1_change: e => { m.newArmyData.missionType = e.item?.data; m.missionTypeSelectedIndex = e.index ?? 0; render(); },
      // heroSelected
      __heroSelCom_change: e => { m.selectedHero = e.item ?? emptyHero(); speedFood(m.Costnum, m.TypeId, m.distane); recalcAll(); },
      __hourInput_change: e => { m.hourText = String(e.value ?? ''); timeInPutChange(); },
      __mimuteInput_change: e => { m.minuteText = String(e.value ?? ''); timeInPutChange(); },
      ___NewArmyWin_Button2_click: () => sendArmy(api),
      __returnBtn_click: () => backToTrainningField(),
      // Max: every troop the city has; Clear: none
      __troopMaxBtn_click: () => { const t = castle?.troop as any; for (const [id, type] of TROOPS){ handles[id].numInput?.setValue(Math.trunc(t?.[TROOP_FIELD[type]] ?? 0)); speedFood(Math.trunc(t?.[TROOP_FIELD[type]] ?? 0), type, m.disCount); } },
      __troopMinBtn_click: () => { for (const [id, type] of TROOPS){ handles[id].numInput?.refresh(); speedFood(0, type, m.disCount); } },
      __useFlag_change: () => useFlagChange(api), __useHorde_change: () => useFlagChange(api),
      // changeSet: a saved setting fills the troops in
      __troopConfig_change: e => {
        m.curSel = e.item?.label ?? 'Normal';
        m.setBtnEnable = m.curSel.startsWith('Settings');
        render();
        if (m.curSel === 'Last setting') return setTroopInput(m.lastTroopSet);
        const saved = (configs ?? []).find(x => x.name === m.curSel);
        if (saved) return setTroopInput(saved.troop as any);
        for (const [id] of TROOPS) handles[id].numInput?.refresh();
      },
      // setTroopConfig: save the troops under the chosen setting
      ___NewArmyWin_Button6_click: () => cmd('common.setTroopConfig', { name: m.curSel, config: troopBean() }).then((r: any) => {
        if (r.ok === OK){ game.set(s => ({ player: s.player ? { ...s.player, troopConfigBeans: r.troopConfigBeans ?? [] } : s.player })); alertWin('Setting saved.'); }
        else alertWin(r.errorMsg ?? '');
      }),
      // changeAlpha: see through the window
      ___NewArmyWin_CheckBox3_change: e => api.set('#self', { alpha: e.value ? 0.4 : 1 }),
    },
  };
};

export function register(){
  viewCode.set('view.module.trainningField.NewArmyWin', useNewArmyWin);
  functionWindow('view.module.trainningField.NewArmyWin', () => msg('出征'));
}
