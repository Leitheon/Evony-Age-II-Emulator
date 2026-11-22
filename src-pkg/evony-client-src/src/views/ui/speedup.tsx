// SpeedupItemSelector.as: "Please choose" a speed-up (or other) item: one ItemUI per item id, and for buildings,
// building queues, research and gear research an "Instant finish" row (MedalUI) that pays coins. With a callback
// the chosen item goes to it (BuildingInfoWin.onSpeedUpItemSelected...); without one the item is used at once
// (useGoods / useCastleGoods). An item the player lacks is bought with it (the server buys it when it's used).
//
// For other windows:
//   showSpeedupItemSelector(itemIds, onSelected?, { speedType, bean, buildQueueBean, teachBean, onClose })
//   speedUpBuilding(bean)                   BuildingInfoWin.onSpeedUp (free under 5 minutes, else the items)
//   speedUpBuildingQueue(queueBean)         BuildingBar's queue speed-up
//   speedUpResearch(techBean)               TechReseachingUI.onSpeedUp / TechnologyBar
//   speedUpTroops(positionId, produceBean)  SWProduceUI: Barrack's speed-up items (troop.accTroopProduce)
//   speedUpFortifications(produceBean)      CastleDefProduceUI (fortifications.accTroopProduce)
//   SpeedType, ItemManager (the item lists)
import { useEffect } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { curCastle, game } from '../../state/game';
import { useSelect } from '../../state/store';
import { checkItem, checkItemEx } from '../../shims/conditions';
import { ItemEumDefine, BuildingEumDefine, TechEumDefine, type ItemEum } from '../../shims/eum';
import { Dyn, kids, popupAt } from '../../shims/buildingsUi';
import { ItemManager, itemBean } from '../../shims/buildingsData';
import { addFundWin } from '../../shims/buildingsFund';
import C from '../../data/constants.json';
import type { BuildingBean, BuildingQueueBean, AvailableResearchListBean, ProduceBean } from '../../net/protocol';

export { ItemManager };
const CM = (C as any).CommonConstants;
export const SpeedType = { TECH: 'on.coin.tech.speed', BUILD: 'on.coin.build.speed', EQUIP: 'on.coin.equip.speed', BUILD_QUEUE: 'on.coin.build.queue.speed', JM: 'on.coin.jm' } as const;
const COIN_TYPES: string[] = [SpeedType.BUILD, SpeedType.BUILD_QUEUE, SpeedType.TECH, SpeedType.EQUIP];

export interface SpeedupOpts {
  speedType?: string | null; bean?: BuildingBean | null; buildQueueBean?: BuildingQueueBean | null; teachBean?: AvailableResearchListBean | null; teachbean?: AvailableResearchListBean | null; armyBean?: any;
  onClose?: () => void;     // the close button (BuildingInfoWin.setStructingVsTrue)
}
let closeOpen: (() => void) | null = null;
export const closeSpeedupItemSelector = () => { closeOpen?.(); closeOpen = null; };

// SpeedupItemSelector.show(itemIdArray, func)
export function showSpeedupItemSelector(itemIds: string[], func?: ((item: ItemEum) => void) | null, opts: SpeedupOpts = {}){
  const speedType = opts.speedType ?? null;
  let n = Math.min(itemIds.length, 6);
  const coin = !!speedType && COIN_TYPES.includes(speedType);
  let height = coin ? (n + 1) * 65 + 100 : n * 65 + 100;
  if (n === 1) height += 40;
  // (positionId 32 is the walls' old position: the server knows them as -1... the client's own fix-up)
  const bean = opts.bean && opts.bean.positionId === 32 ? { ...opts.bean, positionId: -1 } : opts.bean ?? null;
  closeSpeedupItemSelector();
  const use: UseHook = (api) => {
    const items = useSelect(game, s => s.items);
    const close = () => { closeOpen = null; api.close?.(); };
    useEffect(() => { api.set('#self', { height }); }, []);
    // onSelect: an item the player has (or can buy) goes to the callback, or is used now
    const onSelect = (item: ItemEum) => {
      if (!checkItem(item.id, 1)) return addFundWin();
      if (func){ func(item); close(); }
      else useNow(item, close);
    };
    // onSelectHandler: the coins row ("medal")
    const onMedal = () => {
      const cid = curCastle()!.id;
      const done = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) close(); else alertWin(r.errorMsg ?? ''); };
      if (speedType === SpeedType.TECH) cmd('tech.speedUpResearch', { castleId: cid, itemId: CM.COINS_SPEED_ITEM_ID }).then(done);
      else if (speedType === SpeedType.EQUIP) cmd('equipmenttech.speedUpResearch', { castleId: cid, itemId: CM.COINS_SPEED_ITEM_ID }).then(done);
      else if (speedType === SpeedType.BUILD_QUEUE) cmd('castle.speedupBuildingQueue', { castleId: cid, queueId: opts.buildQueueBean?.id, itemId: CM.COINS_SPEED_ITEM_ID }).then(done);
      else cmd('castle.speedUpBuildCommand', { castleId: cid, positionId: bean?.positionId, itemId: CM.COINS_SPEED_ITEM_ID }).then(done);
    };
    const children = [
      ...(coin ? kids('view.ui.MedalUI', [0], () => ({ coinSpeed: speedType, beans: bean, buildQueueBean: opts.buildQueueBean ?? null, onMedal }), () => 'medalUi') : []),
      ...kids('view.ui.ItemUI', itemIds, id => ({ itemEum: ItemEumDefine.getItemEum(id), bean: items.find(i => i.id === id) ?? null, onSelect })),
    ];
    // (ItemUI and MedalUI are the shared ones in views/ui/components.tsx: onSelect(itemEum), onMedal())
    return {
      slots: { itemHbox: <Dyn id="itemHbox" parent="absolute" children={children} /> },
      on: { ___SpeedupItemSelector_Button1_click: () => { close(); opts.onClose?.(); } },
    };
  };
  closeOpen = popupAt('view.ui.SpeedupItemSelector', use, { w: 610, h: height, centre: true, key: 'SpeedupItemSelector' });
}

// useNow: Vote of Confidence and Population items are used on the city; the rest on the player
function useNow(item: ItemEum, close: () => void){
  const cid = curCastle()!.id;
  const done = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) close(); else alertWin(r.errorMsg ?? ''); };
  if (item.id === 'player.heart.1.a' || item.id === 'player.pop.1.a') cmd('shop.useCastleGoods', { castleId: cid, itemId: item.id }).then(done);
  else cmd('shop.useGoods', { castleId: cid, itemId: item.id, num: 1 }).then(done);
}

// ---------- the speed-ups other windows start ----------
// BuildingInfoWin.onSpeedUp: a building whose level takes 5 minutes or less is finished free; otherwise (and for
// demolitions) the speed-up items.
export function speedUpBuilding(b: BuildingBean, onClose?: () => void){
  const cid = curCastle()!.id;
  const pos = b.positionId === 32 ? -1 : b.positionId;
  const answer = (r: { ok: number; errorMsg?: string }, free = false) => {
    if (r.ok !== OK) alertWin(r.errorMsg ?? '');
    else if (free) alertWin(msg('生产时间低于5分钟免费加速'));
  };
  if (b.status !== (C as any).BuildingConstants.STATUS_DESTRUCTING && !(BuildingEumDefine.getTime(b) > CM.FREE_SPEED_TIME_LIMIT)){
    cmd('castle.speedUpBuildCommand', { castleId: cid, positionId: pos, itemId: CM.FREE_SPEED_ITEM_ID }).then(r => answer(r, true));
    return;
  }
  showSpeedupItemSelector(ItemManager.speedItemArray, item => cmd('castle.speedUpBuildCommand', { castleId: curCastle()!.id, positionId: pos, itemId: item.id }).then(r => answer(r)),
    { speedType: SpeedType.BUILD, bean: b, onClose });
}
// BuildingBar.onBuildingSpeedUp for a queued building
export function speedUpBuildingQueue(q: BuildingQueueBean){
  showSpeedupItemSelector(ItemManager.speedItemArray, item => cmd('castle.speedupBuildingQueue', { castleId: curCastle()!.id, queueId: q.id, itemId: item.id }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }),
    { speedType: SpeedType.BUILD_QUEUE, buildQueueBean: q });
}
// TechReseachingUI.onSpeedUp: research of 5 minutes or less is finished free (after asking)
export function speedUpResearch(t: AvailableResearchListBean, buildBean?: BuildingBean | null){
  const done = (r: { ok: number; errorMsg?: string }) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); };
  if (TechEumDefine.getTime(t) > CM.FREE_SPEED_TIME_LIMIT){
    showSpeedupItemSelector(ItemManager.speedItemArray, item => cmd('tech.speedUpResearch', { castleId: curCastle()!.id, itemId: item.id }).then(done),
      { speedType: SpeedType.TECH, bean: buildBean ?? null, teachBean: t });
  } else alertWin(msg('生产时间低于5分钟免费加速'), yes => { if (yes) cmd('tech.speedUpResearch', { castleId: curCastle()!.id, itemId: CM.FREE_SPEED_ITEM_ID }).then(done); });
}
// SWProduceUI.speedup -> Barrack's EVENT_SPEEDUP: troop.accTroopProduce(castleId, positionId, queueId, itemId)
export function speedUpTroops(positionId: number, p: ProduceBean, onDone?: (r: { ok: number; errorMsg?: string }) => void){
  showSpeedupItemSelector(ItemManager.speedArmyArray, item => cmd('troop.accTroopProduce', { castleId: curCastle()!.id, positionId, queueId: p.queueId, itemId: item.id }).then(r => { if (onDone) onDone(r); else if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }));
}
// CastleDefProduceUI.speedup -> Wall's EVENT_SPEEDUP: fortifications.accTroopProduce(castleId, queueId, itemId)
export function speedUpFortifications(p: ProduceBean, onDone?: (r: { ok: number; errorMsg?: string }) => void){
  showSpeedupItemSelector(ItemManager.speedDefenceArray, item => cmd('fortifications.accTroopProduce', { castleId: curCastle()!.id, queueId: p.queueId, itemId: item.id }).then(r => { if (onDone) onDone(r); else if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }));
}
export { checkItemEx, itemBean };

// the AS names: SpeedupItemSelector.show(items, func)
export const show = showSpeedupItemSelector;
export const SpeedupItemSelector = { show: showSpeedupItemSelector, destroy: closeSpeedupItemSelector, ON_COIN_TECH_SPEED: SpeedType.TECH, ON_COIN_BUILD_SPEED: SpeedType.BUILD, ON_COIN_EQUIP_SPEED: SpeedType.EQUIP, ON_COIN_BUILD_QUEUE_SPEED: SpeedType.BUILD_QUEUE, ON_JM_APPLY: SpeedType.JM };

export function register(){}
