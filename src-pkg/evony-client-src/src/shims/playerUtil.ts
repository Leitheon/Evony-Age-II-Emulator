// Small shared pieces of the "player" windows: the Context flags they keep for the session, items in hand, the
// purchase page, and AddFundWin.
import { game, curCastle } from '../state/game';
import { createStore } from '../state/store';
import { viewCode, type UseHook } from '../ui/flex/FlexView';
import { playerPopup } from './playerFlex';
import type { ItemBean } from '../net/protocol';

// Context's session flags these windows set and read.
export const playerCtx = createStore({
  bLoginSecurityCode: false,     // the Security Code was entered this session (ApplySecurityCode)
  bCancelSecurityCode: false,    // a Security Code removal is under way (RemovingSecurityCodeBuff)
  noAccountProtection: true,
});   // (Context.bCostSure and UseGoodWin's turnAmount are in commonState's shared)

export const itemCount = (id: string) => game.get().items.find(i => i.id === id)?.count ?? 0;
// canUseGood / checkItemEx: holds at least one
export const hasItem = (id: string, n = 1) => itemCount(id) >= n;
export const castleId = () => curCastle()?.id ?? 0;
export const playerItems = (): ItemBean[] => game.get().items;

// AddFundWin.gotoPurchasePage: the server's coins page (the debug menu here), as MainWin's Get More Coins button.
export function gotoPurchasePage(){
  const name = game.get().player?.playerInfo?.accountName ?? game.get().info?.accountName ?? '';
  window.open(new URL(`/coins?from=game&user=${encodeURIComponent(name)}`, location.href).toString(), '_blank');
}
// AddFundWin.show(): "not enough coins" with a button to the purchase page (its own code if the common views have it).
const addFundHook: UseHook = (api) => ({
  on: {
    ___AddFundWin_Button1_click: () => { gotoPurchasePage(); api.close?.(); },
    ___AddFundWin_Button2_click: () => api.close?.(),
    ___AddFundWin_Button3_click: () => api.close?.(),
  },
});
export function showAddFund(){ playerPopup('view.ui.AddFundWin', viewCode.get('view.ui.AddFundWin') ?? addFundHook); }

// SHA1 of a password, as the client sends it (SHA1.hash).
export { sha1 } from '../net/socket';
