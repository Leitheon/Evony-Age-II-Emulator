// The Walls' page (view.module.wall.Wall): the five defences (CastleDefTypeUI), the one being built and the queue
// (CastleDefProduceUI), the wall space; Build (CastleDefProduce) and Demolish (CastleDefDemolition) windows.
// The pieces talk through the bus as they did through MsgDispacther (Wall.EVENT_PRODUCE, EVENT_CANCEL...).
import { useEffect, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game, curCastle, serverNow } from '../../state/game';
import { net } from '../../net/socket';
import { useSecond, timeToString } from '../../state/clock';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { FortificationEumDefine } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';
import { isConditionMatch, isResourceConditionMatch } from '../../shims/conditions';
import { Dyn, Hover, kids, popupAt, useBuildingPage, useSelfSizes } from '../../shims/buildingsUi';
import { DescribeTooltip, conditionTooltipApi } from '../ui/tooltips';
import { ProduceBuildingResourceData } from '../../shims/buildingsData';
import { speedUpFortifications } from '../ui/speedup';
import C from '../../data/constants.json';
import type { FortProduceListBean, ProduceBean, FortificationsBean } from '../../net/protocol';

const K = C as any, TF = K.TFConstants, W = K.Wall;
const FIELD: Record<number, keyof FortificationsBean> = { [TF.F_TRAP]: 'trap', [TF.F_ABATIS]: 'abatis', [TF.F_ARROWTOWER]: 'arrowTower', [TF.F_ROLLINGLOGS]: 'rollingLogs', [TF.F_ROCKFALL]: 'rockfall' };
const SPACE: Record<number, number> = { [TF.F_TRAP]: 1, [TF.F_ABATIS]: 2, [TF.F_ARROWTOWER]: 3, [TF.F_ROLLINGLOGS]: 4, [TF.F_ROCKFALL]: 5 };
// CastleDefProduce.countFortSpace / fortProduce
export const countFortSpace = (type: number, n: number) => n * (SPACE[type] ?? 0);
const fortProduce = (space: number, type: number) => (SPACE[type] ? Math.floor(space / SPACE[type]) : 0);
// Wall.changeCastleSpace: the wall's space by level
const TOTAL = [0, 1000, 3000, 6000, 10000, 15000, 21000, 28000, 36000, 45000, 55000];
// Wall.wallInstance.leftSpace, read by the Build window
let wallLeftSpace = 0;
const TYPE_UI: Record<number, string> = { [TF.F_TRAP]: '_Wall_CastleDefTypeUI1', [TF.F_ABATIS]: '_Wall_CastleDefTypeUI2', [TF.F_ARROWTOWER]: '_Wall_CastleDefTypeUI3', [TF.F_ROLLINGLOGS]: '_Wall_CastleDefTypeUI4', [TF.F_ROCKFALL]: '_Wall_CastleDefTypeUI5' };

// ---------- Wall ----------
const useWall: UseHook = (api) => {
  const { bean, shown } = useBuildingPage();
  const forts = useSelect(game, s => curCastle(s)?.fortification);
  const [queue, setQueue] = useState<ProduceBean[]>([]);
  const level = bean?.level ?? 0;
  useSelfSizes(api, Object.fromEntries(Object.values(TYPE_UI).map(id => [id, 'view.module.wall.CastleDefTypeUI'])));
  const cid = () => curCastle()!.id;
  // refreshTypeList
  const refreshTypeList = () => {
    api.set('produceTypeContainer', { enabled: false });
    cmd('fortifications.getFortificationsProduceList', { castleId: cid() }).then(r => {
      if (!r.ok) return;
      for (const b of r.fortList ?? []) if (TYPE_UI[b.typeId ?? 0]) api.set(TYPE_UI[b.typeId!], { bean: b });
      api.set('produceTypeContainer', { enabled: true });
    });
  };
  // refreshQueue
  const refreshQueue = () => cmd('fortifications.getProduceQueue', { castleId: cid() }).then(r => setQueue((r.allProduceQueue?.[0]?.allProduceQueue ?? []) as ProduceBean[]));
  const refresh = useRef({ refreshQueue, refreshTypeList }); refresh.current = { refreshQueue, refreshTypeList };
  useEffect(() => { refreshTypeList(); refreshQueue(); }, [shown]);
  // the level changed (BuildComplate): the list again
  const oldLevel = useRef(level);
  useEffect(() => { if (level !== oldLevel.current){ oldLevel.current = level; refreshTypeList(); } }, [level]);
  // the pieces' events and the server's pushes
  useEffect(() => {
    const answer = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) refresh.current.refreshQueue(); else alertWin(r.errorMsg ?? ''); };
    const offs = [
      net.on('server.FortificationsUpdate', () => refresh.current.refreshQueue()),
      bus.on(W.EVENT_REFRESH, () => refresh.current.refreshQueue()),
      // doProduce
      bus.on(W.EVENT_PRODUCE, (typeId: number, num: number) => { if (num > 0) cmd('fortifications.produceWallProtect', { castleId: cid(), wallProtectType: typeId, num }).then(answer); }),
      // doCancel
      bus.on(W.EVENT_CANCEL, (p: ProduceBean) => alertWin(msg('确定取消'), yes => { if (yes) cmd('fortifications.cancelFortificationProduce', { castleId: cid(), queueId: p.queueId }).then(answer); })),
      // doSpeedUp: an item, or the free speed-up
      bus.on(W.EVENT_SPEEDUP, (p: ProduceBean) => speedUpFortifications(p, answer)),
      bus.on(W.EVENT_FREE_SPEEDUP, (p: ProduceBean) => cmd('fortifications.accTroopProduce', { castleId: cid(), queueId: p.queueId, itemId: K.CommonConstants.FREE_SPEED_ITEM_ID }).then(answer)),
    ];
    return () => offs.forEach(f => f());
  }, []);
  // onGetProduceQueue + countSpace
  const first = queue[0];
  const currentProduceNum = queue.reduce((a, q) => a + countFortSpace(q.type ?? 0, q.num ?? 0), 0);
  const allWaitTime = queue.slice(1).reduce((a, q) => a + (q.costTime ?? 0), 0);
  const totalSpace = TOTAL[level] ?? 0;
  let used = 0; for (const [t, f] of Object.entries(FIELD)) used += Number(forts?.[f] ?? 0) * SPACE[Number(t)];
  const usedSpace = used + currentProduceNum, leftSpace = totalSpace - usedSpace;
  wallLeftSpace = leftSpace;
  useEffect(() => { api.set('curProduceTroopUi', { produceBean: first ?? null, visible: !!first }); }, [first]);
  // enterFrameHandler: the total time left
  const now = useSecond();
  const left = first?.endTime ? Math.max(0, (first.endTime - now) / 1000) : 0;
  const needAllTime = timeToString(left + allWaitTime);
  return {
    vars: { buildingBean: bean ?? {}, needAllTime, remainAmount: first ? queue.length - 1 : 0, produceAmount: first ? 1 : 0, totalSpace, usedSpace, leftSpace },
    slots: { queueContainer: <Dyn id="queueContainer" children={kids('view.module.wall.CastleDefProduceUI', queue.slice(1), q => ({ produceBean: q }))} /> },
  };
};

// ---------- CastleDefTypeUI: one defence ----------
const useCastleDefTypeUI: UseHook = (api, params) => {
  const b: FortProduceListBean | null = params?.bean ?? null;
  const forts = useSelect(game, s => curCastle(s)?.fortification);
  const [btnEnable, setEnable] = useState(false);
  // onConditionTime: Build lights up once the conditions and resources are there
  useEffect(() => {
    setEnable(false);
    if (!b) return;
    const check = () => { const ok = isConditionMatch(b.conditionBean), res = isResourceConditionMatch(b.conditionBean); if (ok && res) setEnable(true); return res; };
    if (check()) return;
    const t = setInterval(() => { if (check()) clearInterval(t); }, 1000);
    return () => clearInterval(t);
  }, [b]);
  const fce = b ? FortificationEumDefine.getFortificationEumByType(b.typeId ?? 0) : null;
  // onMouseOver: ConditionTooltip.setCastleProtectType("Build", type), setBean
  const tip = () => { if (!b) return; conditionTooltipApi.setCastleProtectType(msg('建造'), b.typeId ?? 0); conditionTooltipApi.setBean(b.conditionBean); conditionTooltipApi.show(); };
  const untip = () => conditionTooltipApi.destroy();
  useEffect(() => () => { untip(); DescribeTooltip.hide(); }, []);
  return {
    slots: { produceBtn: <Hover id="produceBtn" onEnter={tip} onLeave={untip} /> },
    vars: { btnEnable, fce: fce ?? {}, imgSrc: b ? ImageManager.getFortBigLogo(b.typeId ?? 0) : null, curAmount: b ? forts?.[FIELD[b.typeId ?? 0]] ?? 0 : '' },
    on: {
      __produceBtn_click: () => { untip(); if (b) showCastleDefProduce(b); },
      ___CastleDefTypeUI_Button2_click: () => { if (b) showCastleDefDemolition(b); },
      ___CastleDefTypeUI_Image1_mouseOver: () => { if (fce) DescribeTooltip.show(fce.name, fce.wikiDesc); },
      ___CastleDefTypeUI_Image1_mouseOut: () => DescribeTooltip.hide(),
    },
  };
};

// ---------- CastleDefProduceUI: one queue entry (the first is being built) ----------
const useCastleDefProduceUI: UseHook = (_api, params) => {
  const p: ProduceBean | null = params?.produceBean ?? null;
  return {
    vars: { bean: p ?? {}, typeName: p ? FortificationEumDefine.getFortificationEumByType(p.type ?? 0)?.name : '', vsSelectIndex: (p?.endTime ?? 0) > 0 ? 0 : 1 },
    on: {
      __cancelBtn_click: () => { if (p) bus.emit(W.EVENT_CANCEL, p); },
      __quickenUpBtn_click: () => { if (p) bus.emit(W.EVENT_SPEEDUP, p); },
    },
  };
};

// ---------- CastleDefProduce: build a defence ----------
export function showCastleDefProduce(fortBean: FortProduceListBean){
  const use: UseHook = (api) => {
    const close = () => api.close?.();
    const forts = useSelect(game, s => curCastle(s)?.fortification);
    const data = useRef<ProduceBuildingResourceData | null>(null);
    const [produceNum, setNum] = useState(0);
    const [, force] = useState(0);
    const fortEum = FortificationEumDefine.getFortificationEumByType(fortBean.typeId ?? 0);
    const conditionTime = fortBean.conditionBean?.time ?? 0;
    // setBean
    const [produceMaxNum] = useState(() => {
      data.current = new ProduceBuildingResourceData(fortBean.conditionBean);
      data.current.reCalcDataArray(0);
      const bySpace = fortProduce(wallLeftSpace, fortBean.typeId ?? 0), byRes = data.current.calcMaxProduce();
      return bySpace > byRes ? byRes : bySpace > 0 ? bySpace : 0;
    });
    const onChange = (n: number) => { setNum(n); data.current!.reCalcDataArray(n); force(x => x + 1); };
    // castleDefProduce
    const ok = () => {
      if (countFortSpace(fortBean.typeId ?? 0, produceNum) > wallLeftSpace) alertWin(msg('城防空间不够'));
      else if (!(data.current!.dataArray.every(x => x.currentAmount >= x.needAmount))) alertWin(msg('资源不够'));
      else bus.emit(W.EVENT_PRODUCE, fortBean.typeId, produceNum);
      close();
    };
    return {
      vars: { fortBean, fortEum: fortEum ?? {}, imgSrc: ImageManager.getFortBigLogo(fortBean.typeId ?? 0), dataAry: data.current?.dataArray ?? [], produceMaxNum,
        curAmount: forts?.[FIELD[fortBean.typeId ?? 0]] ?? 0, produceAllTime: timeToString(conditionTime * produceNum), onChange, produceNum },
      on: { ___CastleDefProduce_Button1_click: ok, ___CastleDefProduce_Button2_click: close },
    };
  };
  popupAt('view.module.wall.CastleDefProduce', use, { w: 440, h: 460, key: 'CastleDefProduce' });
}

// ---------- CastleDefDemolition: demolish defences (30% of their cost comes back) ----------
export function showCastleDefDemolition(fortBean: FortProduceListBean){
  const use: UseHook = (api) => {
    const close = () => api.close?.();
    const forts = useSelect(game, s => curCastle(s)?.fortification);
    const data = useRef<ProduceBuildingResourceData | null>(null);
    if (!data.current){ data.current = new ProduceBuildingResourceData(fortBean.conditionBean); data.current.reCalcDataArrayForDisband(0); }
    const [num, setNum] = useState(0);
    const curAmount = Number(forts?.[FIELD[fortBean.typeId ?? 0]] ?? 0);
    const onChange = (n: number) => { setNum(n); data.current!.reCalcDataArrayForDisband(n); };
    const ok = () => {
      if (num > 0 && num <= curAmount){
        cmd('fortifications.destructWallProtect', { castleId: curCastle()!.id, typeId: fortBean.typeId, num }).then(r => {
          close();
          if (r.ok === OK) bus.emit(W.EVENT_REFRESH); else alertWin(r.errorMsg ?? '');
        });
      } else alertWin(msg('数值不正确'));
    };
    return {
      vars: { dataAry: data.current.dataArray, curAmount, onChange, produceNum: num },
      on: { ___CastleDefDemolition_Button1_click: ok, ___CastleDefDemolition_Button2_click: close },
    };
  };
  popupAt('view.module.wall.CastleDefDemolition', use, { w: 440, h: 297, key: 'CastleDefDemolition' });
}

export function register(){
  viewCode.set('view.module.wall.Wall', useWall);
  viewCode.set('view.module.wall.CastleDefTypeUI', useCastleDefTypeUI);
  viewCode.set('view.module.wall.CastleDefProduceUI', useCastleDefProduceUI);
}
void serverNow;
