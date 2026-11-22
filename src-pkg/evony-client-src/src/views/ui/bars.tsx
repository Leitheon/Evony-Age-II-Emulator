// The progress bars under the city (built by _BottomToolBar, one per item): BuildingBar (a building being built or
// demolished, or one waiting in the queue, with its speed-up button), TechnologyBar (the research), ArmyMovementBar,
// ColonyBar, MercenaryBar, WarDeclarationsBar; and the loading bars BackgroundProgressBar / DemandProgressBar.
//
// Draw one with <Nested type="view.ui.BuildingBar" params={{ myBuilding: bean, callBack }} /> (or put the bar in a
// layout and api.set(id, {...})). Params, as the AS setters: BuildingBar myBuilding | myBuildingQueue, callBack;
// TechnologyBar myTechBean, callBack; ArmyMovementBar armyBean; ColonyBar colonyBean; MercenaryBar mercenaryBean;
// WarDeclarationsBar declaredWarBean. Loading bars: updateProgress via params {progressUrl, loaded, total}.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { Img } from '../../ui/flex/Img';
import { useSecond } from '../../state/clock';
import { serverNow, curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { BuildingEumDefine, TechEumDefine } from '../../shims/eum';
import { Coordinate } from '../../shims/factory';
import { nested, barSecondToString, callExport } from './kit';
import { showSpeedupSelector, ItemManager, SPEED } from './speedupAdapter';
import C from '../../data/constants.json';

const K = C as any, BC = K.BuildingConstants, CM = K.CommonConstants;
const LIMIT = CM.FREE_SPEED_TIME_LIMIT ?? 300;
// SpeedUpCheckOut: more than five minutes to go needs an item
export const checkOutBuilding = (b: { typeId?: number; level?: number }) => BuildingEumDefine.getTime(b) > LIMIT;
export const checkOutTech = (b: { typeId?: number; level?: number }) => TechEumDefine.getTime(b) > LIMIT;

// buildingPBinstance: the bar's picture, stretched to imgWidth (EvonyImage.imgWidth)
function progress(source: unknown, imgWidth: number, left = 5): ReactNode {
  return (
    <div data-v="buildingPBinstance" style={{ position: 'absolute', left, top: '50%', transform: 'translateY(-50%)', height: 23, width: Math.max(0, imgWidth), overflow: 'hidden', pointerEvents: 'none' }}>
      {source ? <Img source={source} style={{ width: Math.max(0, imgWidth), height: 23 }} /> : null}
    </div>
  );
}

// ---------- BuildingBar ----------
const useBuildingBar: UseHook = (_api, p) => {
  useSecond();
  const q = p?.myBuildingQueue, b = p?.myBuilding, isQueue = !!q && !b;
  const fired = useRef(false);
  const st = useRef({ isLowFiveMimutes: false }).current;
  // getTypeProperty
  let isUpdate: boolean, imgBar: string | null, imgPath: string;
  if (isQueue){ isUpdate = q.queueType === BC.BUILDING_QUEUE_UPGRADING; imgBar = null; imgPath = isUpdate ? 'embed:view.ui.BuildingBar_buidingQueueUpdate' : 'embed:view.ui.BuildingBar_buildingQueueDisClass'; }
  else { imgBar = b?.status === BC.STATUS_DESTRUCTING ? 'fla/dynamic/ui234.swf@buildDes.png' : 'fla/dynamic/ui234.swf@buildPlan.png'; isUpdate = b?.status !== BC.STATUS_DESTRUCTING; imgPath = isUpdate ? 'embed:view.ui.BuildingBar_buidingUpdate' : 'embed:view.ui.BuildingBar_buildingDisClass'; }
  // timerHandler: the time left and how far along
  let doneTime = 0, doneTimePer = 0, done = false;
  if (isQueue){ doneTime = q.costTime ?? 0; doneTimePer = 0; }
  else if (b){
    const total = Number(b.endTime) - Number(b.startTime);
    let left = Number(b.endTime) - serverNow();
    if (left > total) left = total;
    doneTime = left / 1000;
    if (left > 0){ doneTimePer = (1 - left / total) * 100; if (doneTimePer < 0){ doneTimePer = 0; doneTime = 0; } }
    else { doneTimePer = 100; done = true; }
  }
  useEffect(() => { if (done && !fired.current && Number(b?.endTime) > 0){ fired.current = true; p?.callBack?.(); } }, [done]);
  const showLevel = isQueue ? Math.max(0, q.level ?? 0) : isUpdate ? (b?.level ?? 0) + 1 : (b?.level ?? 0) - 1;
  const onCommandResponse = (r: { ok: number; errorMsg?: string }) => {
    if (r.ok !== OK) alertWin(r.errorMsg ?? '');
    else if (st.isLowFiveMimutes){ alertWin(msg('生产时间低于5分钟免费加速')); st.isLowFiveMimutes = false; }
  };
  // onBuildingSpeedUpItemSelected
  const onItem = (item: { id: string }) => {
    const castleId = curCastle()!.id;
    if (isQueue) cmd('castle.speedupBuildingQueue', { castleId, queueId: q.id, itemId: item.id }).then(onCommandResponse);
    else cmd('castle.speedUpBuildCommand', { castleId, positionId: b.positionId, itemId: item.id }).then(onCommandResponse);
  };
  // onBuildingSpeedUp: an item for more than five minutes, the free speed-up for less
  const speedUp = () => {
    const castleId = curCastle()!.id;
    if (isQueue){
      if (checkOutBuilding({ typeId: q.typeId, level: 0 })) showSpeedupSelector(ItemManager.speedItemArray, onItem, { speedType: SPEED.ON_COIN_BUILD_QUEUE_SPEED, buildQueueBean: q });
      else { st.isLowFiveMimutes = true; cmd('castle.speedupBuildingQueue', { castleId, queueId: q.id, itemId: CM.FREE_SPEED_ITEM_ID }).then(onCommandResponse); }
      return;
    }
    if (!b) return;
    if (b.status === BC.STATUS_DESTRUCTING || checkOutBuilding(b)) showSpeedupSelector(ItemManager.speedItemArray, onItem, { speedType: SPEED.ON_COIN_BUILD_SPEED, bean: b });
    else { st.isLowFiveMimutes = true; cmd('castle.speedUpBuildCommand', { castleId, positionId: b.positionId, itemId: CM.FREE_SPEED_ITEM_ID }).then(onCommandResponse); }
  };
  return {
    vars: { doneTime, doneTimePer, queueText: isQueue ? msg('已排队') : null, myName: isQueue ? q.name : b?.name, showLevel, imgPath, imgBar, secondToString: barSecondToString },
    slots: { buildingPBinstance: progress(imgBar, 414 * doneTimePer / 100) },
    on: { __firstBtn_click: speedUp },
  };
};

// ---------- TechnologyBar ----------
const useTechnologyBar: UseHook = (_api, p) => {
  useSecond();
  const t = p?.myTechBean, fired = useRef(false);
  let doneTime = 0, doneTimePer = 0, done = false;
  if (t){
    const left = (Number(t.endTime) - serverNow()) / 1000;
    doneTime = Math.trunc(left);
    if (left > 0){ doneTimePer = (1 - left * 1000 / (Number(t.endTime) - Number(t.startTime))) * 100; if (doneTimePer < 0){ doneTimePer = 0; doneTime = 0; } }
    else { doneTimePer = 100; done = true; }
  }
  useEffect(() => { if (done && !fired.current){ fired.current = true; p?.callBack?.(); } }, [done]);
  const techDesc = t ? (TechEumDefine.getTechEumByType(t.typeId)?.name ?? '') + ' (' + msg('等级（简）') + String(Math.trunc(Number(t.level)) + 1) + ')' : '';
  // onTechSpeedUp
  const speedUp = () => {
    if (!t) return;
    if (checkOutTech(t)) showSpeedupSelector(ItemManager.speedItemArray, item => { cmd('tech.speedUpResearch', { castleId: curCastle()!.id, itemId: item.id }); }, { speedType: SPEED.ON_COIN_TECH_SPEED, teachbean: t });
    else alertWin(msg('生产时间低于5分钟免费加速'), yes => { if (yes) cmd('tech.speedUpResearch', { castleId: curCastle()!.id, itemId: CM.FREE_SPEED_ITEM_ID }); });
  };
  return {
    vars: { doneTime, doneTimePer, techDesc, secondToString: barSecondToString },
    slots: { buildingPBinstance: progress('fla/dynamic/ui234.swf@skillPlan.png', 414 * doneTimePer / 100) },
    on: { ___TechnologyBar_Button1_click: speedUp },
  };
};

// ---------- the moving bars: armies, colonies, commissions, wars ----------
// onTimeCount: the time left and how far along, between startTime and an end
function along(start: number, end: number){
  const now = serverNow();
  let percent = (now - start) / (end - start);
  if (!(percent < 1)) percent = 1;
  return { spaceTime: end - now, percent };
}
const useArmyMovementBar: UseHook = (_api, p) => {
  useSecond();
  const a = p?.armyBean;
  let typeStr = '', typeIcon: string | null = null, typePb: string | null = null;
  if (a){
    // getTypeProperty
    const OC = K.ObjConstants, AC = K.ArmyConstants;
    if (a.direction === AC.ARMY_FORWARD){
      typePb = 'fla/dynamic/ui234.swf@armyToBar.png';
      switch (a.missionType){
        case OC.ARMY_MISSION_CONSTRUCT: typeStr = 'Build City'; typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyconstruceIcon'; break;
        case OC.ARMY_MISSION_OCCUPY: typeStr = 'Attack'; typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyAttackIcon'; break;
        case OC.ARMY_MISSION_SCOUT: typeStr = 'Scout'; typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyScoutIcon'; break;
        case OC.ARMY_MISSION_SEND: typeStr = 'Send'; typePb = 'fla/dynamic/ui234.swf@armySend.png'; typeIcon = 'embed:view.ui.ArmyMovementBar_ArmySendIcon'; break;
        case OC.ARMY_MISSION_TRANS: typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyTransportIcon'; typePb = 'fla/dynamic/ui234.swf@armySend.png'; typeStr = 'Trans'; break;
        case OC.ARMY_MISSION_COLONIZE: typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyAttackIcon'; typeStr = 'Colonize'; break;
      }
    } else if (a.direction === AC.ARMY_BACKWARD){ typeStr = 'Return'; typeIcon = 'embed:view.ui.ArmyMovementBar_ArmyReturnIcon'; typePb = 'fla/dynamic/ui234.swf@armyReturnBar.png'; }
  }
  const c = new Coordinate(Number(a?.targetFieldId ?? 0));
  const { spaceTime, percent } = a ? along(Number(a.startTime), Number(a.reachTime)) : { spaceTime: 0, percent: 0.001 };
  return {
    vars: { _armyBean: a ?? {}, typeStr, typeIcon, typePb, targetX: c.x, targetY: c.y, spaceTime, percent, secondToString: barSecondToString, GlowFilter: Glow },
    slots: { buildingPBinstance: progress(typePb, 414 * percent) },
  };
};
// (the bars' text glow: GlowFilter(0, 1, 4, 4, 25) as a text shadow is all the renderer could do with it)
function Glow(){ return {}; }
const useColonyBar: UseHook = (_api, p) => {
  useSecond();
  const c = p?.colonyBean, CC = K.ColonyConstants;
  let typeStr = '', typePb: string | null = null;
  if (c){
    if (c.status === CC.COLONY_STATUS_ATTACKING){ typeStr = 'Suppression'; typePb = c.relation === CC.COLONY_RELATION_COLONYING ? 'fla/dynamic/ui234.swf@Suppression.png' : 'fla/dynamic/ui234.swf@againstSuppression.png'; }
    else if (c.status === CC.COLONY_STATUS_UPRISING){ typeStr = 'Uprising'; typePb = c.relation === CC.COLONY_RELATION_COLONYING ? 'fla/dynamic/ui234.swf@againstUprising.png' : 'fla/dynamic/ui234.swf@uprising.png'; }
    else if (c.status === CC.COLONY_STATUS_ABANDON){ typeStr = 'Handover'; typePb = 'fla/dynamic/ui234.swf@armyReturnBar.png'; }
  }
  const { spaceTime, percent } = c ? along(Number(c.startTime), Number(c.endTime)) : { spaceTime: 0, percent: 0.001 };
  return {
    vars: { _colonyBean: c ?? {}, typeStr, typePb, spaceTime, percent, secondToString: barSecondToString, GlowFilter: Glow },
    slots: { buildingPBinstance: progress(typePb, 414 * percent) },
    // onBuildingSpeedUp: AbondonColonyItemWin.show(instant handover items, colony)
    on: { __firstBtn_click: () => { callExport('showAbondonColonyItemWin', ItemManager.abondonColonyItemArray, c).then(ok => { if (!ok) alertWin('Instant Handover: coming in the next build of the new client.'); }); } },
  };
};
const useMercenaryBar: UseHook = (_api, p) => {
  useSecond();
  const m = p?.mercenaryBean;
  const { spaceTime, percent } = m ? along(Number(m.startTime), Number(m.endTime)) : { spaceTime: 0, percent: 0.001 };
  return {
    vars: { _mercenaryBean: m ?? {}, typeStr: m?.status === 1 ? 'Commission Battle' : '', spaceTime, percent, secondToString: barSecondToString, GlowFilter: Glow },
    slots: { buildingPBinstance: progress('fla/dynamic/ui234.swf@mercenary.png', 414 * percent) },
  };
};
const useWarDeclarationsBar: UseHook = (_api, p) => {
  useSecond();
  const w = p?.declaredWarBean;
  const typeStr = w?.status === 1 ? 'War Declaration' : w?.status === 2 ? 'Wartime' : '';
  const typePb = w?.status === 1 ? 'fla/dynamic/ui234.swf@warDeclare.png' : w?.status === 2 ? 'fla/dynamic/ui234.swf@armyToBar.png' : null;
  const { spaceTime, percent } = w ? along(Number(w.startTime), Number(w.endTime)) : { spaceTime: 0, percent: 0.001 };
  return {
    vars: { _declaredWarBean: w ?? {}, typeStr, typePb, spaceTime, percent, secondToString: barSecondToString, GlowFilter: Glow },
    slots: { buildingPBinstance: progress(typePb, 414 * percent) },
  };
};

// ---------- loading bars ----------
// updateProgress(url, loaded, total): "Loading <file> 42%", fading out as it fills, gone at 100%
function loading(p: any){
  const ratio = Number(p?.loaded ?? 0) / (Number(p?.total) || 1), pct = Math.trunc(ratio * 100);
  const url = String(p?.progressUrl ?? ''), file = url.slice(url.lastIndexOf('/') + 1);
  return { ratio, pct, label: 'Loading ' + file + ' ' + pct + '%' };
}
const useBackgroundProgressBar: UseHook = (api, p) => {
  const l = loading(p);
  useEffect(() => { api.set('#self', { alpha: 1 - l.ratio, visible: l.pct !== 100 }); api.set('progressBar', { label: l.label, value: l.pct, maximum: 100 }); }, [l.pct, l.label]);
};
const useDemandProgressBar: UseHook = (api, p) => {
  const l = loading(p);
  useEffect(() => { api.set('#self', { alpha: 1 - l.ratio }); api.set('progressBar', { label: l.label, value: l.pct, maximum: 100 }); }, [l.pct, l.label]);
};

export function register(){
  for (const [t, h] of [['view.ui.BuildingBar', useBuildingBar], ['view.ui.TechnologyBar', useTechnologyBar], ['view.ui.ArmyMovementBar', useArmyMovementBar], ['view.ui.ColonyBar', useColonyBar],
    ['view.ui.MercenaryBar', useMercenaryBar], ['view.ui.WarDeclarationsBar', useWarDeclarationsBar], ['view.ui.BackgroundProgressBar', useBackgroundProgressBar], ['view.ui.DemandProgressBar', useDemandProgressBar]] as Array<[string, UseHook]>){
    nested(t, h); viewCode.set(t, h);
  }
}
