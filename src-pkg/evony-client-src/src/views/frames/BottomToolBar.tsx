// _BottomToolBar.as: the progress bars under the top bar, in three pages: Construction (each building being built
// or demolished, the queued ones, and the research going on: view.ui.BuildingBar, view.ui.TechnologyBar), Troops
// (armies on the move from this city, colonies being suppressed / rising / handed over, commission battles:
// ArmyMovementBar, ColonyBar, MercenaryBar) and War Declarations (WarDeclarationsBar). The three buttons below
// switch pages or fold the bars away; news (a building done, an army sent, a war declared) brings its page up.
// The bars themselves are view.ui's (src/views/ui/bars.tsx): this makes one per item, as the AS addChild'ed them.
import { useEffect, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, shallowEq } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { Dyn } from '../../shims/buildingsUi';
import { frames, startFrames } from './framesStore';
import { cmd } from '../../net/cmd';
import { BC, ARMY } from './util';
import type { LNode } from '../../ui/flex/layouts';

const ROW = 23;

// ---------- _BottomToolBar ----------
const useBottomToolBar: UseHook = (api) => {
  const castle = useSelect(game, s => curCastle(s));
  const cid = castle?.id ?? 0, fieldId = castle?.fieldId;
  const selfArmys = useSelect(game, s => s.selfArmys);
  const { techList, techSeq, academyUpdate, declaredWars } = useSelect(frames, s => ({ techList: s.techList, techSeq: s.techSeq, academyUpdate: s.academyUpdate, declaredWars: s.declaredWars }), shallowEq);
  const [page, setPage] = useState(0);            // viewStack.selectedIndex
  const [isPressed, setPressed] = useState(false);
  // refreshBuilding: what's being built or demolished here, then the queue
  const building = (castle?.buildings ?? []).filter(b => b.status !== BC.STATUS_NORMAL && b.status !== BC.STATUS_WAITING);
  const queues = castle?.buildingQueues ?? [];
  const hasBuilding = building.length > 0 || queues.length > 0;
  const nowHasBuilding = building.length + queues.length;
  // onRefreshResearchList: the research going on in this city (as the last research list said)
  const tech = techList.find(t => t.upgradeing && t.castleId === cid) ?? null;
  const hasTech = !!tech;
  const techBean = academyUpdate && academyUpdate.castleId === cid && tech ? academyUpdate : tech;
  // selfArmysFresh: armies on the move from this city, colonies in trouble, commission battles
  const armies = selfArmys.filter(a => a.direction !== ARMY.ARMY_STAY && a.startFieldId === fieldId);
  const colonies = (castle?.colonyBeans ?? []).filter(c => c.status !== 2);
  const mercenaries = castle?.mercenaryBeans ?? [];
  const troopsCount = armies.length + colonies.length + mercenaries.length;

  // the page news brings up (onBuildingUpdate / onSelfArmysUpdate / onGetResearchList / onDeclaredWarUpdate)
  const st = useRef({ hasBuilding, hasTech, troopsCount, wars: declaredWars.length }); st.current = { hasBuilding, hasTech, troopsCount, wars: declaredWars.length };
  const choose = (order: Array<'build' | 'troops' | 'war'>) => {
    const s = st.current;
    for (const o of order){
      if (o === 'build' && (s.hasTech || s.hasBuilding)){ setPressed(false); setPage(0); return; }
      if (o === 'troops' && s.troopsCount > 0){ setPressed(false); setPage(1); return; }
      if (o === 'war' && s.wars > 0){ setPressed(false); setPage(2); return; }
    }
    setPressed(true);
  };
  useEffect(() => { startFrames(); }, []);
  // refresh (and init): the city's research list
  useEffect(() => { if (cid) cmd('tech.getResearchList', { castleId: cid }).catch(() => {}); }, [cid]);
  const buildKey = building.map(b => `${b.positionId}:${b.status}:${b.level}`).join() + '|' + queues.map(q => q.id).join();
  const first = useRef(true);
  useEffect(() => { if (first.current){ first.current = false; return; } choose(['build', 'troops', 'war']); }, [buildKey]);
  useEffect(() => { choose(['troops', 'build', 'war']); }, [selfArmys, castle?.colonyBeans, castle?.mercenaryBeans]);
  useEffect(() => { if (techSeq) choose(['build', 'troops', 'war']); }, [techSeq]);
  const warsFirst = useRef(true);
  useEffect(() => { if (warsFirst.current){ warsFirst.current = false; return; } choose(['war', 'build', 'troops']); }, [declaredWars]);

  // onBottomTBClick: a page's button shows it, or folds the bars when it's already shown
  const onClick = (i: number) => {
    let pressed = page === i ? !isPressed : false;
    if (i === 0 && !(hasBuilding || hasTech)) pressed = true;
    if (i === 1 && troopsCount <= 0) pressed = true;
    if (i === 2 && declaredWars.length <= 0) pressed = true;
    setPressed(pressed); setPage(i);
  };
  // setSize: the pages' heights, and which row of buttons shows
  const buildingViewH = page === 0 ? (hasBuilding || hasTech ? ROW * (nowHasBuilding + (hasTech ? 1 : 0)) : 0) : undefined;
  const viewStackH = page === 0 ? buildingViewH ?? 0 : page === 1 ? ROW * troopsCount : Math.min(230, ROW * declaredWars.length);
  const showBars = !isPressed && (page !== 1 || troopsCount > 0) && (page !== 2 || declaredWars.length > 0) && (page !== 0 || hasBuilding || hasTech);
  useEffect(() => {
    api.set('viewStack', { selectedIndex: page, height: viewStackH });
    api.set('viewStack2', { selectedIndex: isPressed ? 0 : showBars ? 1 : 0 });
    api.set('buidingView', { height: buildingViewH ?? 0, visible: page === 0 && (hasBuilding || hasTech) });
    api.set('buildingBar', { height: ROW * nowHasBuilding });
    // (Flex measured the bars' canvas from the bars in it)
    api.set('__BottomToolBar_Canvas2', { height: ROW * nowHasBuilding });
    api.set('armyMovementView', { height: ROW * troopsCount, visible: page === 1 });
    api.set('declareWarView', { height: ROW * declaredWars.length, visible: page === 2 });
    api.set('techBar', { myTechBean: techBean });
    // (the panel's own size, as Flex measured it: the bars shown and the row of buttons, 37 high)
    api.set('viewStack2', { height: 37 });
    api.set('#self', { width: 425, height: (isPressed ? 0 : viewStackH) + 37 });
  }, [page, viewStackH, isPressed, showBars, buildingViewH, hasBuilding, hasTech, nowHasBuilding, troopsCount, declaredWars.length, techBean]);

  // (a bar is as wide as the panel, 425: Flex measured the columns they sit in from them)
  const kid = (type: string, id: string, props: Record<string, any>): LNode => ({ type, id, props: { width: 425, height: ROW, ...props } });
  const buildingKids = [
    ...building.map((b, i) => kid('view.ui.BuildingBar', `bb${i}`, { myBuilding: b })),
    ...queues.map((q, i) => kid('view.ui.BuildingBar', `bq${i}`, { myBuildingQueue: q })),
  ];
  const troopKids = [
    ...armies.map((a, i) => kid('view.ui.ArmyMovementBar', `am${i}`, { armyBean: a })),
    ...colonies.map((c, i) => kid('view.ui.ColonyBar', `cb${i}`, { colonyBean: c })),
    ...mercenaries.map((m, i) => kid('view.ui.MercenaryBar', `mb${i}`, { mercenaryBean: m })),
  ];
  const warKids = declaredWars.map((w, i) => kid('view.ui.WarDeclarationsBar', `wd${i}`, { declaredWarBean: w }));
  return {
    vars: { isPressed, hasBuilding, hasTech },
    slots: {
      buildingBar: <Dyn id="buildingBar" children={buildingKids} />,
      armyMovementView: <Dyn id="armyMovementView" parent="absolute" children={troopKids} />,
      declareWarView: <Dyn id="declareWarView" parent="absolute" children={warKids} />,
    },
    on: {
      ____BottomToolBar_Button1_click: () => onClick(0), ____BottomToolBar_Button4_click: () => onClick(0),
      ____BottomToolBar_Button2_click: () => onClick(1), ____BottomToolBar_Button5_click: () => onClick(1),
      ____BottomToolBar_Button3_click: () => onClick(2), ____BottomToolBar_Button6_click: () => onClick(2),
    },
  };
};

export function register(){ viewCode.set('view.castle._BottomToolBar', useBottomToolBar); }
