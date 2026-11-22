// GoldBuyResourceWin.as ("Get More Resources" in the city panel): buy food, lumber, stone and iron with coins, at
// the server's rates (1 coin = N) and up to what's left of today's allowance.
import { useEffect, useRef } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { alertWin } from '../../ui/windows/alert';
import { openPopup } from '../ui/kit';
import { useRegulate } from '../ui/inputs';
import { gotoPurchasePage } from '../../shims/playerUtil';
import type { BuyResourceBean } from '../../net/protocol';

let closeOpen: (() => void) | null = null;
let refreshOpen: (() => void) | null = null;
// show(): open it (or, when open, read the rates again)
export function showGoldBuyResourceWin(){
  if (closeOpen && refreshOpen){ refreshOpen(); return; }
  const close = openPopup('view.castleInfo.GoldBuyResourceWin', useGoldBuyResourceWin, { key: 'GoldBuyResourceWin' });
  closeOpen = () => { close(); closeOpen = null; refreshOpen = null; };
}

type R = 'Food' | 'Wood' | 'Stone' | 'Iron';
const RS: R[] = ['Food', 'Wood', 'Stone', 'Iron'];

const useGoldBuyResourceWin: UseHook = (api) => {
  const info = useSelect(game, s => s.info);
  const v = api.vars;
  const inputs = { Food: useRegulate(api, 'foodInput'), Wood: useRegulate(api, 'woodInput'), Stone: useRegulate(api, 'stoneInput'), Iron: useRegulate(api, 'ironInput') };
  const st = useRef({ goldBuy: { Food: 0, Wood: 0, Stone: 0, Iron: 0 } as Record<R, number>, text: { Food: '0', Wood: '0', Stone: '0', Iron: '0' } as Record<R, string> }).current;
  // reFresh: ask for today's rates and allowance, and start from nothing
  const reFresh = () => {
    cmd('shop.getBuyResourceInfo', { castleId: curCastle()!.id }).then(r => {
      if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
      const b: BuyResourceBean = (r as any).buyResourceBean ?? {};
      api.setVars({ buyResourceBean: b, remainFood: b.foodRemain ?? 0, remainWood: b.woodRemain ?? 0, remainStone: b.stoneRemain ?? 0, remainIron: b.ironRemain ?? 0 });
    });
    api.setVars({ maxMadel: game.get().info?.medal ?? 0, useMadel: 0, buyFood: 0, remainFood: 0, buyWood: 0, remainWood: 0, buyStone: 0, remainStone: 0, buyIron: 0, remainIron: 0 });
    for (const k of RS){ st.goldBuy[k] = 0; st.text[k] = '0'; inputs[k].setMyText('0'); api.set(k.toLowerCase() + 'Input', { myText: '0' }); }
  };
  useEffect(() => { refreshOpen = reFresh; reFresh(); return () => { if (refreshOpen === reFresh) refreshOpen = null; }; }, []);
  // onFoodChange / onWoodChange / onStoneChange / onIronChange: at most what the coins and today's allowance allow
  const onChange = (k: R) => (n: number) => {
    const b: BuyResourceBean = api.vars.buyResourceBean ?? {};
    const rate = Number((b as any)['for' + k] ?? 0), remain = Number((b as any)[k.toLowerCase() + 'Remain'] ?? 0);
    const left = Number(api.vars.maxMadel ?? 0) - Number(api.vars.useMadel ?? 0);
    const max = left * rate > remain ? Math.trunc(Math.floor(remain / rate)) : Math.trunc(left);
    if (n > max){ n = max; inputs[k].setMyText(String(n)); }
    st.goldBuy[k] = n; st.text[k] = inputs[k].myText;
    api.setVars({ useMadel: n, ['buy' + k]: n * rate, ['remain' + k]: remain - n * rate });
  };
  // buyResourceHandle
  const buy = () => {
    if (RS.some(k => (inputs[k].myText || st.text[k]) !== '0')){
      const g = st.goldBuy;
      cmd('shop.buyResource', { castleId: curCastle()!.id, foodUse: g.Food, woodUse: g.Wood, ironUse: g.Iron, stoneUse: g.Stone }).then(r => {
        if (r.ok === OK) reFresh(); else alertWin(r.errorMsg ?? '');
      });
    } else alertWin(msg('您未购买资源'));
  };
  return {
    vars: {
      playerInfo: info ?? {}, buyResourceBean: v.buyResourceBean ?? {}, maxMadel: v.maxMadel ?? 0, useMadel: v.useMadel ?? 0,
      onFoodChange: onChange('Food'), onWoodChange: onChange('Wood'), onStoneChange: onChange('Stone'), onIronChange: onChange('Iron'),
    },
    on: {
      ___GoldBuyResourceWin_Button1_click: buy,
      ___GoldBuyResourceWin_Button2_click: () => gotoPurchasePage(),
      ___GoldBuyResourceWin_Button3_click: () => closeOpen?.(),
    },
  };
};
