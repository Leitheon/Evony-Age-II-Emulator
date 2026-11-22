// BuildingInfoWin.as: a building's window: name, level, picture and description; Upgrade (when the server's
// checkOutUpgrade condition is met), Demolish, Speed Up and Cancel while it's being built, the building queue, and
// below them the building's own page (Barrack, Office, Wall...).
// Not in the original (Fox, m3.103): a Next Barracks button beside the barracks arrows, and the arrows go round
// (from the last barracks to the first) instead of stopping.
import { useEffect, useRef } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, createStore } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { windows, closeAll } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { BuildingEumDefine } from '../../shims/eum';
import { isConditionMatch, isResourceConditionMatch, checkItemEx } from '../../shims/conditions';
import { buildingLogos } from '../ui/components';
import C from '../../data/constants.json';
import { loadLayout, type LNode } from '../../ui/flex/layouts';
import type { BuildingBean, ConditionBean } from '../../net/protocol';

const BC = (C as any).BuildingConstants, CM = (C as any).CommonConstants, EC = (C as any).ErrorCode;
export const S = { NORMAL: 0, UPGRADING: 1, DESTRUCTING: 2, WAITING: BC.STATUS_WAITING ?? 3 };

// The building window that's open: other views (Barrack...) read the building from here (onShowEvent(bean)).
export const buildingWin = createStore<{ bean: BuildingBean | null; sub: string }>({ bean: null, sub: '' });

// BuildingInfoWin.init's winMap: a building page's show-event -> its id in viewstack2.
const PAGES: Record<string, string> = {
  'of.onOfficeClickEvent': 'officeVs', 'Wall.show': 'wallVs', 'Barrack.show': 'barrackVs', 'Embassy.show': 'embassyVs', 'Tavern.show': 'tavernVs',
  'Technology.show': 'technologyVs', 'TrainningField.show': 'trainningFieldVs', 'HerosMansion.show': 'herosMansionVs', 'WareHouse.show': 'warehouseVs',
  'Workshop.show': 'workshopVs', 'Market.show': 'marketVs',
};

// BuildingInfoWin.getBuildingMaxLevel: farms, sawmills, quarries and ironmines of a Historic City go past 10.
export function buildingMaxLevel(b: BuildingBean){
  if ((b.typeId ?? 0) >= 4 && (b.typeId ?? 0) <= 7){ const p = curCastle()?.powerlevel; if (p === 0) return 18; if (p === 1) return 16; if (p === 2) return 14; if (p === 3) return 12; }
  return BC.MAX_LEVEL ?? 10;
}
// Context.getBuildingQueueMaxLevel
const queueMaxLevel = (pos: number) => (curCastle()?.buildingQueues ?? []).filter(q => q.positionId === pos && q.queueType === BC.BUILDING_QUEUE_UPGRADING).reduce((m, q) => Math.max(m, q.level ?? -1), -1);
const isQueued = (pos: number) => (curCastle()?.buildingQueues ?? []).some(q => q.positionId === pos);

const useBuildingInfoWin: UseHook = (api) => {
  const data = useSelect(windows, s => (s.event === 'BuildingInfoWin.open' ? s.data : null));
  const castles = useSelect(game, s => s.castles), castleId = useSelect(game, s => s.curCastleId);
  const pick = useRef<BuildingBean | null>(null);
  // the building as the server last described it (pushes keep it fresh); a queued new building isn't in the list yet
  const fromEvent: BuildingBean | null = pick.current ?? data?.bean ?? null;
  const live = fromEvent ? (castles.find(c => c.id === castleId)?.buildings ?? []).find(b => b.positionId === fromEvent.positionId) : null;
  const bean: BuildingBean | null = live ?? fromEvent;
  const sub: string = data?.sub ?? '';
  const v = api.vars;

  // refresh(): the page below, the description, Demolish for all but the Town Hall and Walls
  useEffect(() => {
    pick.current = null;
    if (!data?.bean) return;
    const b: BuildingBean = data.bean;
    const page = PAGES[sub];
    const showPage = !!page && (b.level ?? 0) > 0;
    api.set('viewstack2', { selectedChild: page, visible: showPage });
    api.set('#self', { height: showPage ? 555 : 218 });
    // (a barracks still being built has no training page to show)
    const barracks = (curCastle()?.buildings ?? []).filter(x => x.typeId === BC.TYPE_BARRACK && (x.level ?? 0) > 0);
    const others = barracks.filter(x => x.positionId !== b.positionId);
    api.set('swapContainer', { visible: b.typeId === BC.TYPE_BARRACK && (b.level ?? 0) > 0 });
    api.set(NEXT_BARRACKS, { visible: b.typeId === BC.TYPE_BARRACK && (b.level ?? 0) > 0 && others.length > 0 });
    api.setVars({ barrackAry: [b, ...others], currentPage: 1, totalPage: others.length + 1,
      buildingName: BuildingEumDefine.getName(b.typeId ?? 0), buildingDesc: BuildingEumDefine.getDesc(b.typeId ?? 0),
      btnDestructVisible: b.typeId !== BC.TYPE_TOWN_HALL && b.typeId !== BC.TYPE_WALL });
    buildingWin.set({ bean: b, sub });
  }, [data]);
  useEffect(() => { if (bean) buildingWin.set({ bean, sub }); }, [bean]);
  // the picture: BuildingLogoMovieClip.GetImg (one per three levels)
  useEffect(() => { api.set('img_buildingLogo', { source: buildingLogos(bean) }); }, [bean?.typeId, bean?.level]);

  // refreshBuildingInfo(): level, and either the commands (upgrade) or the "under construction" page
  const status = bean?.status ?? 0, level = bean?.level ?? 0;
  useEffect(() => {
    if (!bean) return;
    api.setVars({ buildingLevel: msg('等级（简）') + level });
    if (status === S.NORMAL){
      api.set('viewstack1', { selectedChild: 'commandVs' });
      api.setVars({ buildingStatus: '', btnUpgradeEnable: false, conditionBean: null, btnUpgradeVisible: level < buildingMaxLevel(bean) });
      // sendCheckRequest(): the server says what the next level needs
      let live = true;
      cmd('castle.checkOutUpgrade', { castleId: curCastle()!.id, positionId: bean.positionId }).then(r => { if (live) api.setVars({ conditionBean: r.conditionBean ?? null, decconditionBean: (r as any).desConditionBean ?? null }); });
      return () => { live = false; };
    }
    api.set('viewstack1', { selectedChild: 'structingVs' }); api.set('structingVs', { enabled: true });
    api.setVars({ buildingStatus: status === S.DESTRUCTING ? msg('拆除中') : msg('升级中') });
  }, [bean?.positionId, status, level]);

  // onConditionTime(): Upgrade lights up once the conditions and the resources are there (checked every second)
  const cond: ConditionBean | null = v.conditionBean ?? null;
  useEffect(() => {
    if (!cond) return;
    const check = () => { const ok = isConditionMatch(cond), res = isResourceConditionMatch(cond); if (ok && res){ api.setVars({ btnUpgradeEnable: true }); return true; } return res; };
    if (check()) return;
    const t = setInterval(() => { if (check()) clearInterval(t); }, 1000);
    return () => clearInterval(t);
  }, [cond]);

  const castle = () => curCastle()!;
  const answer = (r: { ok: number; errorMsg?: string }) => {
    if (r.ok === EC?.TOWNHALL_LEVEL_UNSUPPORT || r.ok === EC?.NO_DEPEND_BUILDING) return alertWin(msg(checkItemEx('player.queue.building') ? '需要排队' : '需要排队及道具'), yes => { if (yes) queueIt(); });
    if (r.ok !== OK) alertWin(r.errorMsg ?? '');
  };
  const upgrade = () => cmd('castle.upgradeBuilding', { castleId: castle().id, positionId: bean!.positionId }).then(answer);
  const queueIt = () => {
    if (!bean) return;
    let lv = queueMaxLevel(bean.positionId ?? 0);
    lv = lv < 0 ? (bean.status === S.NORMAL ? level + 1 : level + 2) : lv + 1;
    if (lv > buildingMaxLevel(bean)) return alertWin(msg('无法继续排队'));
    cmd('castle.newBuildingQueue', { castleId: castle().id, type: bean.typeId, level: lv, positionId: bean.positionId }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
  };
  return {
    vars: { bean: bean ?? {} },
    on: {
      // Upgrade (onUpgradeClick): a warning before Town Hall 5 (the end of beginner's protection) and level 10
      __btnUpgrade_click: () => {
        if (!bean) return;
        const th5 = bean.positionId === BC.POSITION_TOWN_HALL && level === 4;
        if (th5 && !(game.get().castles.some(c => (c.buildings ?? []).some(b => b.typeId === BC.TYPE_TOWN_HALL && (b.level ?? 0) > 4)))) return alertWin(msg('大于五级的提示'), yes => { if (yes) upgrade(); });
        if (level === 9) return alertWin(msg('消耗建筑图纸的提示'), yes => { if (yes) upgrade(); });
        upgrade();
      },
      ___BuildingInfoWin_Button4_click: () => {},   // "upgrade with help" (Facebook)
      __btnDesctruct_click: () => { if (bean) openDestruct(bean); },
      __btnSpeedUp_click: () => {
        if (!bean) return;
        const end = Number(bean.endTime ?? 0), free = end - (Date.now() - game.get().timeDiff) < (CM.FREE_SPEED_TIME_LIMIT ?? 300000);
        if (bean.status !== S.DESTRUCTING && free) cmd('castle.speedUpBuildCommand', { castleId: castle().id, positionId: bean.positionId, itemId: CM.FREE_SPEED_ITEM_ID }).then(answer);
        else import('../ui/speedup').then(m => m.speedUpBuilding(bean)).catch(e => alertWin(String(e)));
      },
      __btnQueueUpgrade2_click: () => alertWin(msg(checkItemEx('player.queue.building') ? '需要排队' : '需要排队及道具'), yes => { if (yes) queueIt(); }),
      __btnCancelSpeedUp_click: () => {
        if (!bean) return;
        alertWin(msg(isQueued(bean.positionId ?? 0) ? '确定取消排队' : '确定取消'), yes => {
          if (!yes) return;
          for (const q of castle().buildingQueues ?? []) if (q.positionId === bean.positionId) cmd('castle.cancelBuildingQueue' as any, { castleId: castle().id, queueId: q.id } as any).then(answer);
          if (bean.status !== S.WAITING) cmd('castle.cancleBuildCommand', { castleId: castle().id, positionId: bean.positionId }).then(answer);
        });
      },
      ___BuildingInfoWin_Button1_click: () => closeAll(),
      __toLeftBtn_click: () => page(-1), __toRightBtn_click: () => page(1), [`__${NEXT_BARRACKS}_click`]: () => page(1),
    },
  };
  // onChagePage: step through the city's barracks, round and round
  function page(d: number){
    const list: BuildingBean[] = v.barrackAry ?? [], n = list.length; if (n < 2) return;
    const p = ((v.currentPage ?? 1) - 1 + d + n) % n + 1;
    pick.current = list[p - 1]; api.setVars({ currentPage: p }); buildingWin.set({ bean: list[p - 1], sub });
  }
};

// Next Barracks: beside the barracks arrows (swapContainer: 125 wide at x 350, 20 from the bottom), not inside them,
// where it would shift the 1/2 between the arrows.
const NEXT_BARRACKS = 'nextBarracksBtn';
function addNextBarracks(){
  loadLayout('view.castle.BuildingInfoWin').then(l => {
    const holder = (n: LNode | null | undefined): LNode | undefined => (n?.children ?? []).some(x => x.id === 'swapContainer') ? n! : (n?.children ?? []).map(holder).find(Boolean);
    const box = holder(l?.root);
    if (box && !box.children?.some(x => x.id === NEXT_BARRACKS)) (box.children ??= []).push({ type: 'mx.controls.Button', id: NEXT_BARRACKS,
      styles: { bottom: '18' }, props: { x: 490, styleName: 'b95', label: 'Next Barracks', visible: false, toolTip: "Show the city's next Barracks" }, events: { click: `__${NEXT_BARRACKS}_click` } });
  });
}

// DestrctChoiceWin.show(bean): demolish one level or the whole building.
function openDestruct(bean: BuildingBean){
  import('./DestrctChoiceWin').then(m => m.showDestructChoice(bean));
}

export function register(){
  addNextBarracks();
  viewCode.set('view.castle.BuildingInfoWin', useBuildingInfoWin);
}
