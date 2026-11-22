// Barrack.as: the Barracks page of the building window: the twelve troop types (SWTypeUI) with Train and Dismiss,
// the troop in training (SWProduceUI) with Speed Up and Cancel, and the waiting queue with its total time.
// Like the Flash client's single Barrack instance, the command replies and the produce / cancel / speed-up events
// are heard here for as long as the client runs; the page shows what they leave in barrackState.
// Not in the original (Fox, m3.103): a Cancel All button calls off the whole queue of this barracks. (Troops now
// arrive one at a time, so the queue is read again quietly each time some come in.)
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { createStore, useSelect, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { timeToString } from '../../state/clock';
import { buildingWin } from '../castle/BuildingInfoWin';
import { setBuildingStatus } from '../world/CityScene';
import { TroopEumDefine } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';
import { isConditionMatch, isResourceConditionMatch } from '../../shims/conditions';
import { TF, CM, TROOP_FIELD, slotChildren, ItemManager } from '../../shims/military';
import { nested } from '../ui/kit';
import { loadLayout, type LNode } from '../../ui/flex/layouts';
import { conditionTooltip, CancelToolTip } from '../ui/tooltips';
import { showSpeedupItemSelector } from '../ui/speedup';
import { showArmyInfoTooltip, hideArmyInfoTooltip } from './ArmyInfoTooltip';
import type { ProduceBean, TroopProduceListBean, BuildingBean } from '../../net/protocol';

export const EVENT = { SHOW: 'Barrack.show', PRODUCE: 'Barrack.produce', SPEEDUP: 'Barrack.speedUp', CANCEL: 'Barrack.cancel', REFRESH: 'Barrack.refresh', FREE_SPEEDUP: 'free.speedup' };

// What the Barrack instance holds: the troop list (one TroopProduceListBean per type) and this barracks' queue.
export const barrackState = createStore<{ list: Record<number, TroopProduceListBean>; queue: ProduceBean[]; listSeq: number; queueSeq: number }>({ list: {}, queue: [], listSeq: 0, queueSeq: 0 });
const bean = (): BuildingBean | null => buildingWin.get().bean;
let oldLevel = -1;

// refreshTypeList(): every Train button off until the server's list arrives
function refreshTypeList(){
  const b = bean(), c = curCastle(); if (!b || !c) return;
  barrackState.set(s => ({ list: {}, listSeq: s.listSeq + 1 }));
  cmd('troop.getTroopProduceList', { castleId: c.id, positionId: b.positionId });
}
// quiet: keep showing the queue until the new one comes (troops arriving every few seconds shouldn't blink it)
function refreshQueue(quiet = false){
  const c = curCastle(); if (!c) return;
  barrackState.set(s => ({ queue: quiet ? s.queue : [], queueSeq: s.queueSeq + 1 }));
  cmd('troop.getProduceQueue', { castleId: c.id });
}
export function refreshBarrack(){ const b = bean(); oldLevel = b?.level ?? -1; refreshTypeList(); refreshQueue(); }

const answer = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) refreshQueue(); else alertWin(r.errorMsg ?? ''); };
let listening = false;
function listen(){
  if (listening) return; listening = true;
  // onGetTroopProduceList
  net.on('troop.getTroopProduceList', (r: any) => {
    if (r.ok !== OK) return;
    const list: Record<number, TroopProduceListBean> = {};
    for (const t of r.troopList ?? []) list[t.typeId] = t;
    barrackState.set({ list });
  });
  // onGetProduceQueue: this barracks' part of the city's queues
  net.on('troop.getProduceQueue', (r: any) => {
    const b = bean(); if (!b || r.ok !== OK) return;
    for (const a of r.allProduceQueue ?? []) if (a.positionId === b.positionId){
      // TownView.setBuildingStatus: the barracks animate while training
      setBuildingStatus(curCastle()!.id!, b.positionId!, (a.allProduceQueue ?? []).length > 0);
      barrackState.set({ queue: a.allProduceQueue ?? [] });
    }
  });
  net.on('server.TroopUpdate', () => { if (buildingWin.get().sub === EVENT.SHOW) refreshQueue(true); });
  net.on('server.BuildComplate', (d: any) => {
    const b = bean();
    if (b && buildingWin.get().sub === EVENT.SHOW && d.castleId === curCastle()?.id && d.buildingBean?.positionId === b.positionId && d.buildingBean?.level !== oldLevel){ oldLevel = d.buildingBean.level; refreshTypeList(); }
  });
  net.on('troop.produceTroop', answer);
  net.on('troop.cancelTroopProduce', answer);
  net.on('troop.accTroopProduce', answer);
  // doProduce: shared over every barracks (positionId 0) or this one
  bus.on(EVENT.PRODUCE, (e: { typeId: number; produceNum: number; isShareTroop: boolean; toIdle: boolean }) => {
    const b = bean(), c = curCastle(); if (!b || !c) return;
    if (e.produceNum > 0) cmd('troop.produceTroop', { castleId: c.id, positionId: e.isShareTroop ? 0 : b.positionId, troopType: e.typeId, num: e.produceNum, isShare: e.isShareTroop, toIdle: e.toIdle });
  });
  bus.on(EVENT.CANCEL, (p: ProduceBean) => alertWin(msg('确定取消'), yes => {
    const b = bean(), c = curCastle();
    if (yes && b && c) cmd('troop.cancelTroopProduce', { castleId: c.id, positionId: b.positionId, queueId: p.queueId });
  }));
  // doSpeedUp: an item, or the free speed-up
  const speed = (free: boolean) => (e: { produceBean: ProduceBean; item?: { id: string } }) => {
    const b = bean(), c = curCastle(); if (!b || !c) return;
    cmd('troop.accTroopProduce', { castleId: c.id, positionId: b.positionId, queueId: e.produceBean.queueId, itemId: free ? CM.FREE_SPEED_ITEM_ID : e.item?.id });
  };
  bus.on(EVENT.SPEEDUP, speed(false));
  bus.on(EVENT.FREE_SPEEDUP, speed(true));
  bus.on(EVENT.REFRESH, () => refreshQueue());
}

// The twelve SWTypeUIs (their bakTypeId is bound to a TFConstants type)
const TYPE_UIS: Array<[string, number]> = [TF.T_PEASANTS, TF.T_MILITIA, TF.T_SCOUTER, TF.T_PIKEMAN, TF.T_SWORDSMEN, TF.T_ARCHER, TF.T_LIGHTCAVALRY, TF.T_HEAVYCAVALRY, TF.T_CARRIAGE, TF.T_BALLISTA, TF.T_BATTERINGRAM, TF.T_CATAPULT]
  .map((t, i) => [`_Barrack_SWTypeUI${i + 1}`, t]);

const useBarrack: UseHook = (api) => {
  const b = useSelect(buildingWin, s => s.bean);
  const { list, queue } = useSelect(barrackState, s => s);
  const pos = b?.positionId;
  // refresh() when shown, and for another barracks
  useEffect(() => { if (b) refreshBarrack(); }, [pos]);
  useEffect(() => { for (const [id, t] of TYPE_UIS) api.set(id, { bean: list[t] ?? null }); }, [list]);
  // produceQueue(): the first in training, the rest waiting
  const cur = queue[0] ?? null;
  useEffect(() => { api.set('curProduceTroopUi', { produceBean: cur, visible: !!cur }); }, [cur]);
  const total = queue.reduce((n, q) => n + (q.costTime ?? 0), 0);
  useEffect(() => { api.set(CANCEL_ALL, { enabled: queue.length > 0 }); }, [queue.length]);
  return {
    vars: { buildingBean: b ?? {}, needAllTime: timeToString(total), remainAmount: queue.length > 0 ? queue.length - 1 : 0, produceAmount: queue.length > 0 ? 1 : 0 },
    slots: { queueContainer: slotChildren('queueContainer', queue.slice(1).map((q, i) => ({ type: 'view.module.barrack.SWProduceUI', id: `__queue${i}`, props: { produceBean: q } }))) },
    on: { [`__${CANCEL_ALL}_click`]: () => cancelAll(queue.length) },
  };
};

// Cancel All (not in the original): every batch in this barracks, the one in training too; the troops it has
// already turned out stay. It sends the original client's cancel for each batch, last first, so it works on an
// official server as well as this one.
const CANCEL_ALL = 'cancelAllBtn';
function cancelAll(n: number){
  const b = bean(), c = curCastle(); if (!b || !c || !n) return;
  alertWin(`Call off all ${n} training batch${n > 1 ? 'es' : ''} in this Barracks? The troops already trained stay, and the resources for the rest come back.`, yes => {
    if (!yes) return;
    for (const q of [...barrackState.get().queue].reverse()) cmd('troop.cancelTroopProduce', { castleId: c.id, positionId: b.positionId, queueId: q.queueId });
  });
}
// The button sits at the right of the Waiting row (Waiting: n/m is 150 wide at the left).
function addCancelAll(){
  loadLayout('view.module.barrack.Barrack').then(l => {
    const find = (n: LNode | null | undefined): LNode | undefined => n?.id === 'labelContainer' ? n : (n?.children ?? []).map(find).find(Boolean);
    const box = find(l?.root);
    if (box && !box.children?.some(x => x.id === CANCEL_ALL)) (box.children ??= []).push({ type: 'mx.controls.Button', id: CANCEL_ALL,
      styles: { right: '14', top: '116' }, props: { styleName: 'b75', label: 'Cancel All', enabled: false, toolTip: 'Call off every batch in this Barracks' }, events: { click: `__${CANCEL_ALL}_click` } });
  });
}

// SWTypeUI: one troop type: picture, name, how many the city has; Train lights up once the conditions and the
// resources are met (checked every second, as the client's conditionTimer did); Dismiss.
const useSWTypeUI: UseHook = (api, p) => {
  const t: TroopProduceListBean | null = p?.bean ?? null;
  const type: number = t?.typeId ?? p?.bakTypeId;
  const field = TROOP_FIELD[type];
  const curAmount = useSelect(game, s => (curCastle(s)?.troop as any)?.[field] ?? 0);
  // set bean(): Train off, then the condition timer
  useEffect(() => {
    api.setVars({ btnEnable: false });
    if (!t) return;
    let n = 0;
    const check = () => {
      const ok = isConditionMatch(t.conditionBean), res = isResourceConditionMatch(t.conditionBean);
      if (ok && res) api.setVars({ btnEnable: true });
      return res || ++n > 600;
    };
    if (check()) return;
    const timer = setInterval(() => { if (check()) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [t]);
  return {
    vars: { imgSrc: t ? ImageManager.getTroopLargeLogo(t.typeId!) : null, troopName: t ? TroopEumDefine.getTroopEumByType(t.typeId!)?.name : '', curAmount, btnEnable: api.vars.btnEnable ?? false },
    on: {
      __enlistBtn_click: () => { if (t) import('./SWEnlist').then(m => m.showSWEnlist(t)); },
      __disbandBtn_click: () => { if (t) import('./SWDisband').then(m => m.showSWDisband(t)); },
      ___SWTypeUI_Image1_mouseOver: () => showArmyInfoTooltip(p?.bakTypeId), ___SWTypeUI_Image1_mouseOut: () => hideArmyInfoTooltip(),
      // the conditions to train it
      __enlistBtn_mouseOver: () => { if (t){ const tips = conditionTooltip(); tips.setTroopType(msg('招募'), t.typeId!); tips.setBean(t.conditionBean); tips.show(); } },
      __enlistBtn_mouseOut: () => conditionTooltip().destroy(),
    },
  };
};

// SWProduceUI: a troop in training (its time left) or waiting (its time), Speed Up and Cancel.
const useSWProduceUI: UseHook = (api, p) => {
  const q: ProduceBean | null = p?.produceBean ?? null;
  return {
    vars: { bean: q ?? {}, typeName: q ? TroopEumDefine.getTroopEumByType(q.type!)?.name : '', vsSelectIndex: q && (q.endTime ?? 0) > 0 ? 0 : 1 },
    on: {
      __quickenUpBtn_click: () => { if (q) showSpeedupItemSelector(ItemManager.speedArmyArray, item => bus.emit(EVENT.SPEEDUP, { produceBean: q, item })); },
      __cancelBtn_click: () => { if (q) bus.emit(EVENT.CANCEL, q); },
      __cancelBtn_mouseOver: () => CancelToolTip.show('Barracks'),
      __cancelBtn_mouseOut: () => CancelToolTip.hide(),
    },
  };
};

export function register(){
  addCancelAll();
  listen();
  viewCode.set('view.module.barrack.Barrack', useBarrack);
  nested('view.module.barrack.SWTypeUI', useSWTypeUI);
  nested('view.module.barrack.SWProduceUI', useSWProduceUI);
}
