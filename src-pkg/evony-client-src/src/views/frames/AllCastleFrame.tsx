// AllCastleFrame.as: the list of the lord's cities on the right (CastleLogo: the city's picture and the first three
// letters of its name, the current one glowing red, a mark when it has colonies or a suzerain), scrolled a row at a
// time with the buttons above and below it; a new city being built shows its progress (CastlePercent). Clicking a
// city makes it the current one; hovering shows CastleTooltip (and, for a city with colonies, the ColonyList).
// Also CastleTooltip's BuildingSituation / ResearchSituation, and the tips used here (view.ui.CastleBuildTip,
// view.ui.TimeUITip: used only by these frames).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { FlexView, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, shallowEq } from '../../state/store';
import { game, curCastle, setCurCastle, castleById } from '../../state/game';
import { useSecond, timeToString } from '../../state/clock';
import { closeAll } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { sizedView, BC, COL, OBJ, ARMY } from './util';
import { frames, startFrames } from './framesStore';
import { showColonyList, scheduleCloseColonyList, cancelCloseColonyList } from './ColonyList';
import type { CastleBean, ArmyBean, BuildingBean, AvailableResearchListBean, ColonyBean } from '../../net/protocol';

export const CASTLE_LOGO_HEIGHT = 38;

// ---------- the list ----------
const useAllCastleFrame: UseHook = (api) => {
  const castles = useSelect(game, s => s.castles.map(c => c.id ?? 0), shallowEq);
  const armies = useSelect(game, s => s.selfArmys);
  useEffect(() => { startFrames(); }, []);
  const n = castles.length;
  // refresh(): the Build City tip shows while the lord has 12 cities or fewer
  useEffect(() => { api.set('ConditionBtn', { x: 3, visible: n <= 12 }); }, [n]);
  const [scroll, setScroll] = useState(0);
  const maxRow = useRef(10);
  // clickHandler: a row up / down
  const page = (dir: 'up' | 'down') => {
    if (dir === 'up'){ if (scroll > 0) setScroll(scroll - 1); }
    else if (maxRow.current < 10 && scroll < n - maxRow.current) setScroll(scroll + 1);
  };
  // rangeCastleLogo: the cities being built, after the list
  const building = armies.filter(a => a.missionType === OBJ.ARMY_MISSION_CONSTRUCT && a.direction === ARMY.ARMY_FORWARD);
  const tip = { over: () => showTooltip({ type: 'view.ui.CastleBuildTip', use: useCastleBuildTip, params: { aryLength: n } }, { key: 'castleBuild' }), out: () => hideTooltip('castleBuild') };
  return {
    vars: { btnEna: true, itemArray: [] },
    slots: { castleList: <CastleList ids={castles} scroll={scroll} building={building} onHeight={h => { maxRow.current = Math.floor(h / CASTLE_LOGO_HEIGHT); }} /> },
    on: {
      ___AllCastleFrame_Button1_click: () => page('up'), ___AllCastleFrame_Button2_click: () => page('down'),
      __ConditionBtn_mouseOver: tip.over, __ConditionBtn_mouseOut: tip.out,
    },
  };
};

function CastleList({ ids, scroll, building, onHeight }: { ids: number[]; scroll: number; building: ArmyBean[]; onHeight: (h: number) => void }){
  const ref = useRef<HTMLDivElement>(null);
  const cur = useSelect(game, s => s.curCastleId);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const f = () => onHeight(el.clientHeight);
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} data-v="castleList" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {ids.slice(scroll).map((id, i) => <CastleRow key={id} id={id} top={i * CASTLE_LOGO_HEIGHT} current={id === cur} />)}
      {building.map((a, i) => <CastlePercent key={a.armyId ?? i} army={a} top={(ids.length + i) * CASTLE_LOGO_HEIGHT + 2} />)}
    </div>
  );
}

// ---------- one city (AllCastleFrame_inlineComponent1 + CastleLogo) ----------
function CastleRow({ id, top, current }: { id: number; top: number; current: boolean }){
  const castle = useSelect(game, s => castleById(id, s));
  if (!castle) return null;
  // CastleLogo.playMyEffect: the current city glows red
  const glow: CSSProperties = current ? { filter: 'drop-shadow(0 0 2px #ff0000) drop-shadow(0 0 1px #ff0000)' } : {};
  return (
    <div data-v="castleLogoRow" style={{ position: 'absolute', left: 0, top, width: 66, height: CASTLE_LOGO_HEIGHT, cursor: 'pointer', ...glow }}
      onClick={e => { e.stopPropagation(); onCurCastleChangeEvent(castle); }}
      onMouseEnter={e => logoOver(castle, e.currentTarget as HTMLElement)} onMouseLeave={() => logoOut(castle)}>
      <FlexView type="view.castleList.AllCastleFrame_inlineComponent1" vars={{ data: { castle } }} params={{ data: { castle } }} style={{ position: 'relative', width: 66, height: CASTLE_LOGO_HEIGHT, pointerEvents: 'none' }} />
    </div>
  );
}
// AllCastleFrame.onCurCastleChangeEvent: the clicked city becomes the current one
function onCurCastleChangeEvent(c: CastleBean){
  const old = curCastle();
  if (old) cmd('castle.UpdateCastleResources', { castleId: old.id }).catch(() => {});
  setCurCastle(c.id ?? 0);
  closeAll();
}
// CastleLogo.CheckColonyState / setState: the mark (colonies; a suzerain) and whether it has a colony list
function colonyState(c: CastleBean){
  const list = (c.colonyBeans ?? []).filter(x => x.status !== COL.COLONY_STATUS_ATTACKING);
  const isNormal = list.length === 0;
  const free = !list.some(x => x.relation === COL.COLONY_RELATION_BEING_COLONIED);
  return { isNormal, mark: (c.colonyBeans ?? []).length === 0 || isNormal ? null : free ? 'images/icon/cityLogo/marklogo_01.png' : 'images/icon/cityLogo/marklogo_02.png' };
}
// logoOverHandle: the city's tooltip, and its colonies' list
const colonyArrs = new Map<number, ColonyBean[]>();
function logoOver(c: CastleBean, el: HTMLElement){
  showTooltip({ type: 'view.castleList.CastleTooltip', use: useCastleTooltip, params: { castleId: c.id } }, { key: 'castleTooltip' });
  if (!colonyState(c).isNormal && (c.colonyBeans ?? []).length !== 0){
    const r = el.getBoundingClientRect(), at = { x: r.left - 83, y: r.top + 19 };
    const have = colonyArrs.get(c.id ?? 0);
    if (have && have.length) showColonyList(c, have, at);
    else cmd('colony.getColonialCastlesInfo', { castleId: c.id }).then(x => { if (x.ok === OK){ const l = (x as any).colonyBeans ?? []; colonyArrs.set(c.id ?? 0, l); showColonyList(c, l, at); } });
    cancelCloseColonyList();
  }
}
function logoOut(c: CastleBean){
  hideTooltip('castleTooltip');
  if (!colonyState(c).isNormal || (c.colonyBeans ?? []).length !== 0) scheduleCloseColonyList();
}
const useAllCastleRow: UseHook = (_api, params) => ({ vars: { data: params?.data ?? {} } });
// CastleLogo's bindings: castleBean, markPicPath
const useCastleLogo: UseHook = (_api, params) => {
  const c: CastleBean = params?.setCastle ?? {};
  // (refresh() forgets the colony list it fetched)
  useEffect(() => { colonyArrs.delete(c.id ?? 0); }, [c.colonyBeans]);
  // ___CastleLogo_Canvas1_click -> click(): CurCastleChangeEvent, the clicked city becomes the current one
  return { vars: { castleBean: c, markPicPath: colonyState(c).mark, ColonyConstants: COL }, on: { ___CastleLogo_Canvas1_click: () => { if (c.id) onCurCastleChangeEvent(c); } } };
};

// ---------- a city being built (CastlePercent.as) ----------
function CastlePercent({ army, top }: { army: ArmyBean; top: number }){
  const now = useSecond();
  const needTime = (Number(army.reachTime) - Number(army.startTime)) / 1000;
  const buildTime = (Number(army.reachTime) - now) / 1000;
  const key = 'castlePercent' + army.armyId;
  useEffect(() => () => hideTooltip(key), []);
  if (buildTime <= 0){ hideTooltip(key); return null; }
  return (
    <div style={{ position: 'absolute', left: 2, top, width: 61, height: 36 }}
      onMouseEnter={() => showTooltip({ type: 'view.ui.TimeUITip', use: useTimeUITip, params: { reachTime: army.reachTime } }, { key })} onMouseLeave={() => hideTooltip(key)}>
      <FlexView type="view.castleList.CastlePercent" use={useCastlePercent} params={{ perent: Math.round((needTime - buildTime) / needTime * 100) + '%', square: buildTime / needTime * 36 }} style={{ position: 'relative', width: 61, height: 36 }} />
    </div>
  );
}
const useCastlePercent: UseHook = (_api, params) => {
  const h = Number(params?.square ?? 0);
  return {
    vars: { perent: params?.perent ?? '' },
    // getSprite: a dark square over the picture, shrinking as the city gets built (under the percentage)
    slots: { cityPercent: <>
      <div style={{ position: 'absolute', left: 3, top: 3 + 36 - h, width: 61, height: h, background: 'rgba(0,0,0,.6)', pointerEvents: 'none' }} />
      <div data-v="cityPercent" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 70, textAlign: 'center', fontWeight: 'bold', color: '#ffffff', whiteSpace: 'nowrap' }}>{params?.perent ?? ''}</div>
    </> },
  };
};
// TimeUITip: "Remaining time: ..."
const useTimeUITip: UseHook = (_api, params) => {
  const now = useSecond();
  return { vars: { _time: timeToString((Number(params?.reachTime ?? 0) - now) / 1000) } };
};
// CastleBuildTip: the title a new city needs
const NOBILITY = ['', '骑士', '准男爵', '男爵', '子爵', '伯爵', '侯爵', '公爵', '下级亲王', '上级亲王'];
const useCastleBuildTip: UseHook = (_api, params) => ({ vars: { nobility: NOBILITY[Number(params?.aryLength ?? 0)] ? msg(NOBILITY[Number(params?.aryLength ?? 0)]) : undefined } });

// ---------- CastleTooltip.as ----------
const useCastleTooltip: UseHook = (_api, params) => {
  const c = useSelect(game, s => castleById(Number(params?.castleId), s));
  const enemies = useSelect(game, s => s.enemyArmys);
  const techList = useSelect(frames, s => s.techList);
  if (!c) return {};
  // showColonyInfo
  const col = c.colonization ?? COL.CASTLE_COLONIZATION_FREE;
  const hasColony = col !== COL.CASTLE_COLONIZATION_FREE && (col === COL.CASTLE_COLONIZATION_SUZERAIN || col === COL.CASTLE_COLONIZATION_COLONY);
  const colonyInfo = col === COL.CASTLE_COLONIZATION_SUZERAIN ? 'Suzerain' : col === COL.CASTLE_COLONIZATION_COLONY ? 'Colony' : '';
  // peace: an enemy army on its way here
  const hasWar = enemies.some(a => a.targetFieldId === c.fieldId);
  // canBuilt: the building being built
  const buildingBean: BuildingBean | undefined = (c.buildings ?? []).find(b => b.status !== BC.STATUS_NORMAL);
  // onGetResearchList: the research going on in this city
  const techBean: AvailableResearchListBean | undefined = techList.find(t => t.upgradeing && t.castleId === c.id);
  const r = c.resource ?? {};
  const cur = Number(r.curPopulation ?? 0);
  const populationStyle = cur < 1 ? 'tooltipsValue3' : Math.trunc(cur - Number(r.buildPeople ?? 0) - Number(r.workPeople ?? 0)) > 0 ? 'tooltipsValue2' : 'tooltipsValue3';
  const foodStyle = Math.floor(Number(r.food?.increaseRate ?? 0) - Number(r.troopCostFood ?? 0)) > 0 ? 'tooltipsValue1' : 'tooltipsValue3';
  return { vars: { castleBean: c, hasColony, colonyInfo, hasWar, hasBuilding: !!buildingBean, buildingBean: buildingBean ?? null, hasTech: !!techBean, techBean: techBean ?? null, populationStyle, foodStyle } };
};
// BuildingSituation / ResearchSituation: how far along, in percent
const useBuildingSituation: UseHook = (_api, params) => {
  const now = useSecond();
  const b: BuildingBean | null = params?.myBuilding ?? null;
  if (!b) return { vars: { doneTimePer: 100 } };
  const left = Number(b.endTime) - now, total = Number(b.endTime) - Number(b.startTime);
  return { vars: { doneTimePer: left > 0 ? Math.trunc((1 - left / total) * 100) : 100 } };
};
const useResearchSituation: UseHook = (_api, params) => {
  const now = useSecond();
  const t: AvailableResearchListBean | null = params?.myTechBean ?? null;
  if (!t) return { vars: { doneTimePer: 100 } };
  const left = Math.trunc((Number(t.endTime) - now) / 1000);
  return { vars: { doneTimePer: left > 0 ? Math.round((1 - left * 1000 / (Number(t.endTime) - Number(t.startTime))) * 100) : 100 } };
};

export function register(){
  viewCode.set('view.castleList.AllCastleFrame', useAllCastleFrame);
  viewCode.set('view.castleList.AllCastleFrame_inlineComponent1', useAllCastleRow);
  viewCode.set('view.castleList.CastleLogo', useCastleLogo);
  sizedView('view.castleList.BuildingSituation', 45, 20, useBuildingSituation);
  sizedView('view.castleList.ResearchSituation', 45, 20, useResearchSituation);
}
