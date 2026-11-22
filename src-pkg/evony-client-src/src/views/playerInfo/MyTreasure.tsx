// MyTreasure.as: My Items. The lord's items by type (one GoodContainer each); clicking one opens UseGoodWin. Its
// listener on shop.useGoods replies shows what an item gave: the Wheel of Fortune for amulets, AwardShowWin for
// chests.
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { net } from '../../net/socket';
import { OK } from '../../net/cmd';
import { windows, switchToFuncWindow, closeAll } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { funcWindow, DynBox, showTip, showItemTip, hideTip, registerPlayerFlex, type DynItem } from '../../shims/playerFlex';
import { gotoPurchasePage } from '../../shims/playerUtil';
import { showUseGoodWin, showAwardShowWin, itemLook } from './UseGoodWin';
import C from '../../data/constants.json';
import type { ItemBean, UseItemResultResponse } from '../../net/protocol';

const CM = (C as any).CommonConstants, EC = (C as any).ErrorCode;
// clickHandler: the tabs' item types
const TYPES = [CM.ITEM_TYPE_TREASURE, CM.ITEM_TYPE_SPEEDUP, CM.ITEM_TYPE_RESOURCE, CM.ITEM_TYPE_PACKET, CM.ITEM_TYPE_MEDAL, CM.ITEM_TYPE_TASK, CM.ITEM_TYPE_MATERIALS, CM.ITEM_TYPE_TRICK];
// GoodContainer.itemVisible: items My Items never shows
const HIDDEN = new Set(['player.box.gambling.food', 'player.box.gambling.gold', 'player.box.gambling.iron', 'player.box.gambling.medal.10', 'player.box.gambling.stone', 'player.box.gambling.wood',
  'consume.key.1', 'consume.key.2', 'consume.key.3', 'player.box.1', 'player.box.2', 'player.box.3', 'player.box.present.3']);
const goodVisible = (b: ItemBean, type: string) => { const e = ItemEumDefine.getItemEum(b.id ?? ''); return !!e && e.itemType === type && !HIDDEN.has(e.id); };

const useMyTreasure: UseHook = () => {
  const items = useSelect(game, s => s.items), info = useSelect(game, s => s.info);
  const shown = useSelect(windows, s => (s.event === 'MyTreasureWin.open' ? s.seq : 0));
  const [type, setType] = useState<string>(CM.ITEM_TYPE_TREASURE);
  useEffect(() => { if (shown) hideTip(); }, [shown]);
  // setTreasure: every item the lord has some of
  const goods: DynItem[] = items.filter(b => (b.count ?? 0) > 0).map((b, i) => ({
    key: 'g' + i + '_' + b.id, type: 'view.module.playerInfo.GoodContainer', visible: goodVisible(b, type), params: { itemBean: b },
    onClick: () => { hideTip(); showUseGoodWin(b.id ?? '', b.count ?? 0); },
  }));
  return {
    vars: { player: { ...game.get().player, playerInfo: info ?? {} } },
    on: {
      __buttonBar_itemClick: e => setType(TYPES[e.index ?? 0] ?? CM.ITEM_TYPE_TREASURE),
      ___MyTreasure_Button1_click: () => gotoPurchasePage(),     // earnCoins (the offers page)
      ___MyTreasure_Button2_click: () => gotoPurchasePage(),     // rechargeHandle
      ___MyTreasure_Button3_click: () => switchToFuncWindow('ShopWin.open'),
    },
    slots: { treasureContainer: <DynBox id="treasureContainer" items={goods} /> },
  };
};

// GoodContainer: one of the lord's items (coins show as the medal).
const useGoodContainer: UseHook = (_api, params) => {
  const b: ItemBean | null = params?.itemBean ?? null;
  const e = b ? ItemEumDefine.getItemEum(b.id ?? '') : undefined;
  return {
    vars: itemLook(b),
    on: {
      __iconFile_mouseOver: () => { if (e) showTip(e.name, e.itemDesc); }, __iconFile_mouseOut: () => hideTip(),
      __butBtn_mouseOver: () => { if (b?.id !== CM.ITEM_MEDAL_ID) showItemTip(e); }, __butBtn_mouseOut: () => hideTip(),
      // the Detail button has no handler of its own: its click reached the container (uesTreasure)
      'butBtn.click': () => { if (b){ hideTip(); showUseGoodWin(b.id ?? '', b.count ?? 0); } },
    },
  };
};

// MyTreasure.useGoodsResponse: every shop.useGoods reply.
function useGoodsResponse(r: UseItemResultResponse){
  if (r.ok === OK){
    if ((r.gamblingItemsBeans ?? []).length > 0){
      closeAll();
      import('../shop/Turntable').then(m => m.turntableShow(r));
      return;
    }
    if ((r.itemBeans ?? []).length > 1) showAwardShowWin(r.itemBeans ?? []);
  } else if (r.ok === EC.NO_CHRISTMAS_KEY_ERROR){
    alertWin('1 Special Chest Key is required. Click Get Key for detail.', yes => { if (yes) gotoPurchasePage(); }, 'Get Key', msg('取消'));
  } else alertWin(r.errorMsg ?? '');
}

let listening = false;
export function register(){
  registerPlayerFlex();
  funcWindow('view.module.playerInfo.MyTreasure', useMyTreasure, hideTip);
  viewCode.set('view.module.playerInfo.GoodContainer', useGoodContainer);
  if (!listening){ listening = true; net.on('shop.useGoods', d => useGoodsResponse(d)); }
}
