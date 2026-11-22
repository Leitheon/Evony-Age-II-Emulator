// AddFundWin.show(): "not enough coins" with Yes, please (the purchase page: here the server's coins page, as
// MainWin's Get More Coins button) and No, thanks. Uses another window's code for view.ui.AddFundWin when one is
// registered.
import { viewCode, type UseHook } from '../ui/flex/FlexView';
import { game } from '../state/game';
import { popupAt } from './buildingsUi';

export function addFundWin(){
  if (viewCode.has('view.ui.AddFundWin')) return popupAt('view.ui.AddFundWin', undefined, { w: 520, h: 300 });
  const use: UseHook = (api) => {
    const close = () => api.close?.();
    const buy = () => { close(); window.open(new URL(`/coins?from=game&user=${encodeURIComponent(game.get().info?.accountName ?? '')}`, location.href).toString(), '_blank'); };
    return { on: { ___AddFundWin_Button1_click: buy, ___AddFundWin_Button2_click: close, ___AddFundWin_Button3_click: close } };
  };
  return popupAt('view.ui.AddFundWin', use, { w: 520, h: 300, key: 'AddFundWin' });
}

// A command the Security Code guards answers -200: UnlockSecurityCode.show(bit) (another window's code, when there is
// one), else the server's message.
export function securityCodeWin(bit: number, errorMsg?: string){
  const t = 'view.module.playerInfo.UnlockSecurityCode';
  if (viewCode.has(t)) return popupAt(t, undefined, { params: { optionId: bit }, centre: true });
  import('../ui/windows/alert').then(m => m.alertWin(errorMsg ?? ''));
}
