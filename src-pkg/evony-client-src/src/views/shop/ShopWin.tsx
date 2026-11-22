// ShopWin.as: the Shop. Tabs of items for sale (Special, Hot Sale and the item types), nine to a page, each a
// WareContainer with its price, how many the lord holds and a Buy button (BuyWin). FillGift (gift code) and Rules
// (the Wheel of Fortune billboard's rules) are here too.
import { useEffect, useMemo, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { windows, switchToFuncWindow, winGrow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine, type ItemEum } from '../../shims/eum';
import { checkItem } from '../../shims/conditions';
import { funcWindow, playerPopup, closePopup, DynBox, showTip, showItemTip, hideTip, registerPlayerFlex, type DynItem } from '../../shims/playerFlex';
import { showAddFund, gotoPurchasePage } from '../../shims/playerUtil';
import C from '../../data/constants.json';
import type { PlayerBean } from '../../net/protocol';

const CM = (C as any).CommonConstants;
// (nine to a page, three rows; a page holds the rows the window has grown by too: GROW in allWindows)
let PAGE = 9;
type Sell = 'onSell' | 'hotSell' | 'normalSell';
interface Ware { key: string; itemEum: ItemEum; status: Sell; special: boolean }

// ShopWin.releaseArr: "a#b#c", with the client's swap of three ids
function releaseArr(s: string | undefined){
  return (s ? String(s).split('#') : []).map(id => id === 'player.experience.1.a' ? 'player.experience.1.c' : id === 'player.experience.1.c' ? 'player.queue.building' : id === 'player.queue.building' ? 'player.experience.1.a' : id);
}
// ShopWin.checkBaoxiangArr: chests the Chest tab leaves out
const NOT_CHESTS = new Set(['player.box.gambling.medal.300', 'consume.key.1', 'consume.key.2', 'consume.key.3', 'player.box.1', 'player.box.2', 'player.box.3', 'player.box.present.3',
  'player.box.gambling.1', 'player.box.gambling.2', 'player.box.gambling.4', 'player.box.gambling.5', 'player.box.gambling.6', 'player.box.gambling.7', 'player.box.gambling.8', 'player.box.gambling.9',
  'player.box.gambling.10', 'player.box.gambling.11', 'player.box.gambling.12']);

// ShopWin.init: the lists from the player bean and one WareContainer per item (special ones first)
function buildShop(p: PlayerBean | null){
  const tejia: string[] = [], remai: string[] = [];
  for (const s of p?.saleItemBeans ?? []){ if (s.saleType === 0) tejia.push(String(s.items)); if (s.saleType === 1) remai.push(String(s.items)); }
  const cat = { baowu: [] as string[], jiasu: [] as string[], shengchan: [] as string[], baoxiang: [] as string[], jimou: [] as string[], cailiao: [] as string[] };
  for (const t of p?.saleTypeBeans ?? []){
    switch (t.typeName){
      case '宝物': cat.baowu = releaseArr(t.items); break;
      case '加速': cat.jiasu = releaseArr(t.items); break;
      case '生产': cat.shengchan = releaseArr(t.items); break;
      case '宝箱': cat.baoxiang = releaseArr(t.items).filter(id => !NOT_CHESTS.has(id)); break;
      case '计谋': cat.jimou = releaseArr(t.items); break;
      case '材料': cat.cailiao = releaseArr(t.items); break;
    }
  }
  const wares: Ware[] = [];
  const add = (id: string, status: Sell, special: boolean) => { const e = ItemEumDefine.getItemEum(id); if (e) wares.push({ key: 'w' + wares.length, itemEum: e, status, special }); };
  for (const id of tejia) add(id, 'onSell', true);
  for (const id of remai) add(id, 'hotSell', true);
  // addGoodContaier: normal, unless also on sale (onSell) or hot (hotSell)
  for (const list of [cat.baowu, cat.jiasu, cat.shengchan, cat.baoxiang, cat.jimou, cat.cailiao])
    for (const id of list) add(id, tejia.includes(id) ? 'onSell' : remai.includes(id) ? 'hotSell' : 'normalSell', false);
  return { tejia, remai, ...cat, wares };
}
// setItemVisible(tab): which list, which status, which item type
function tabOf(shop: ReturnType<typeof buildShop>, i: number): { status: Sell; list: string[]; type: string } {
  switch (i){
    case 0: return { status: 'onSell', list: shop.tejia, type: '' };
    case 1: return { status: 'hotSell', list: shop.remai, type: '' };
    case 2: return { status: 'normalSell', list: shop.baowu, type: CM.ITEM_TYPE_TREASURE };
    case 3: return { status: 'normalSell', list: shop.jiasu, type: CM.ITEM_TYPE_SPEEDUP };
    case 4: return { status: 'normalSell', list: shop.shengchan, type: CM.ITEM_TYPE_RESOURCE };
    case 5: return { status: 'normalSell', list: shop.baoxiang, type: CM.ITEM_TYPE_PACKET };
    case 6: return { status: 'normalSell', list: shop.cailiao, type: CM.ITEM_TYPE_MATERIALS };
    default: return { status: 'normalSell', list: shop.jimou, type: CM.ITEM_TYPE_TRICK };
  }
}
// WareContainer.setItemVisible(status, list, page, itemType)
function wareVisible(w: Ware, status: Sell, list: string[], page: number, type: string){
  const slice = list.slice((page - 1) * PAGE, Math.min(page * PAGE, list.length));
  switch (status){
    case 'hotSell': return w.special && w.status === 'hotSell' && slice.includes(w.itemEum.id);
    case 'onSell': return w.special && w.status === 'onSell' && slice.includes(w.itemEum.id);
    default: return w.itemEum.itemType === type && !w.special && slice.includes(w.itemEum.id);
  }
}

const useShopWin: UseHook = (api) => {
  const player = useSelect(game, s => s.player), info = useSelect(game, s => s.info), items = useSelect(game, s => s.items);
  const shown = useSelect(windows, s => (s.event === 'ShopWin.open' ? s.seq : 0));
  const grown = useSelect(winGrow, s => s.applied), open = useSelect(windows, s => s.event === 'ShopWin.open');
  PAGE = 3 * (3 + (open ? Math.floor(grown / 120) : 0));
  useEffect(() => { setCurPage(1); }, [PAGE]);
  const shop = useMemo(() => buildShop(player), [player]);
  const [tab, setTab] = useState(0);
  const [curPage, setCurPage] = useState(1);
  useEffect(() => { if (shown) hideTip(); }, [shown]);
  useEffect(() => () => closePopup('view.module.shop.FillGift'), []);   // destroy(): FillGift goes with the window
  // setCurArr
  const t = tabOf(shop, tab);
  const totalPage = t.list.length > 0 ? Math.ceil(t.list.length / PAGE) : 0;
  const page = t.list.length > 0 ? curPage : 0;
  const counts = new Map(items.map(i => [i.id, i]));
  const wares: DynItem[] = shop.wares.map(w => ({
    key: w.key, type: 'view.module.shop.WareContainer', visible: wareVisible(w, t.status, t.list, page, t.type),
    params: { itemEum: w.itemEum, itemSellStatus: w.status, specialWindow: w.special, itembean: counts.get(w.itemEum.id) ?? null },
    onClick: () => showBuyWin(w.itemEum),
  }));
  return {
    vars: { curPage: page, totalPage, playerInfo: info ?? {} },
    on: {
      __buttonBar_itemClick: e => { setTab(e.index ?? 0); setCurPage(1); },
      __toLeftBtn_click: () => { const p = page - 1; if (p > 0 && p <= totalPage) setCurPage(p); },
      __toRightBtn_click: () => { const p = page + 1; if (p > 0 && p <= totalPage) setCurPage(p); },
      ___ShopWin_Button3_click: () => gotoPurchasePage(),     // goCentsPage (the server's coins page)
      __goldIncrease_click: () => gotoPurchasePage(),         // rechargeHandle
      __myTreasure_click: () => switchToFuncWindow('MyTreasureWin.open'),
    },
    slots: { treasureContainer: <DynBox id="treasureContainer" items={wares} /> },
  };
};

// WareContainer: one item for sale. Clicking it or Buy opens BuyWin; the icon shows the item's description.
const useWareContainer: UseHook = (_api, params) => {
  const e: ItemEum | undefined = params?.itemEum;
  const status: Sell = params?.itemSellStatus ?? 'normalSell';
  return {
    vars: {
      itemEum: e ?? {}, _itembean: params?.itembean ?? null,
      sellStatus: status === 'hotSell' ? { $ref: 'view.module.shop.ShopWin_hotSellPath' } : status === 'onSell' ? { $ref: 'view.module.shop.ShopWin_onSellPath' } : null,
    },
    on: {
      __butBtn_click: () => { if (e) showBuyWin(e); },
      __iconFile_mouseOver: () => { if (e) showTip(e.name, e.itemDesc); }, __iconFile_mouseOut: () => hideTip(),
      __samllIconFile_mouseOver: () => { if (e) showTip(e.name, e.itemDesc); }, __samllIconFile_mouseOut: () => hideTip(),
      __butBtn_mouseOver: () => showItemTip(e), __butBtn_mouseOut: () => hideTip(),
    },
  };
};

// BuyWin.show(itemEum): how many to buy and what it costs.
const SILVER_KEY_DESC = 'You can use this key to open ANY chest in your Items inventory. The Silver Key is very fragile, and can only be used to open one chest before it breaks, so choose wisely!                                      (Time-Limited Offer)';
export function showBuyWin(e: ItemEum){
  hideTip();
  playerPopup('view.module.shop.BuyWin', (api) => {
    useEffect(() => { api.set('num', { text: '' }); if (e.id === 'player.key.silver') api.set('desc', { text: SILVER_KEY_DESC }); }, []);
    const close = () => { hideTip(); api.close?.(); };
    const submit = () => {
      const n = String(api.get('num').text ?? '');
      if (n === ''){ alertWin(msg('请填入购买数量')); return; }
      if (!checkItem(e.id, 1)){ showAddFund(); return; }
      cmd('shop.buy', { itemId: e.id, amount: Math.trunc(Number(n)) || 0 }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); close(); });
    };
    return {
      vars: { _ItemEum: e },
      on: {
        __submit_click: submit, __num_enter: submit, ___BuyWin_Button2_click: close,
        __iconFile_mouseOver: () => showTip(e.name, e.itemDesc), __iconFile_mouseOut: () => hideTip(),
      },
    };
  }, { mine: true });
}

// FillGift: the gift code box (its OK only closes it, as in the client).
export function showFillGift(){
  playerPopup('view.module.shop.FillGift', (api) => {
    useEffect(() => { api.set('giftNumber', { text: '' }); }, []);
    return { on: { __submit_click: () => api.close?.(), ___FillGift_Button2_click: () => api.close?.() } };
  });
}
// Rules: the Wheel of Fortune billboard's rewarding rules.
export function showRules(){ playerPopup('view.module.shop.Rules', api => ({ on: { ___Rules_Button1_click: () => api.close?.() } })); }

export function register(){
  registerPlayerFlex();
  funcWindow('view.module.shop.ShopWin', useShopWin, hideTip);
  viewCode.set('view.module.shop.WareContainer', useWareContainer);
}
