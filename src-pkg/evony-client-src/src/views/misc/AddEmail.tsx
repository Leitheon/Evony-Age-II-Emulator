// AddEmail (the address incoming-attack warnings go to), doubleBuilding (the new lord's "two buildings at once"
// notice, shown once), PromotionWin (the coins promotion) and OffSale (the old sale / mobile notice).
import { openPopup, validateEmail, soGet, soSet, serverClock } from '../ui/kit';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { game } from '../../state/game';
import { removeByKey } from '../../ui/windows/popups';

// ---------- AddEmail ----------
export function showAddEmail(){
  openPopup('view.AddEmail', (api) => ({
    vars: { Context: { getInstance: () => ({ getPlayerBean: () => ({ emailAddress: (game.get().player as any)?.emailAddress ?? '' }) }) } },
    on: {
      // update
      ___AddEmail_Button1_click: () => {
        const t = String(api.get('message').text ?? '');
        if (t === '' || !validateEmail(t)) return alertWin(msg('邮箱格式不正确'), null);
        cmd('common.setEvonyMemberEMail', { email: t }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
        api.close?.();
      },
      ___AddEmail_Button2_click: () => api.close?.(), ___AddEmail_Button3_click: () => api.close?.(),
    },
  }));
}

// ---------- doubleBuilding ----------
export function showDoubleBuilding(){
  if (soGet('doubleBuilding') != null) return;
  soSet('doubleBuilding', 'First');
  openPopup('view.doubleBuilding', (api) => ({ on: { ___doubleBuilding_Button1_click: () => api.close?.() } }));
}

// ---------- PromotionWin ----------
export function showPromotion(){
  openPopup('view.PromotionWin', (api) => ({
    on: {
      ___PromotionWin_Button3_click: () => api.close?.(), __YesSubmitBtn_click: () => api.close?.(),
      // btnHandle: the coins page, with its "huge savings"
      __NoSubmitBtn_click: () => window.open(new URL(`/coins?from=game&hugeSavings=1&user=${encodeURIComponent((game.get().info as any)?.accountName ?? '')}`, location.href).toString(), '_blank'),
    },
  }));
}

// ---------- OffSale ----------
// show(): a second later, delayshow. From 2021 on (by the server's clock) it only hides MainWin's "add money"
// picture; before that it showed the mobile game's notice once a day.
export let offSaleOpen = false;
export function showOffSale(onHideAddMoneyPic?: () => void){
  window.setTimeout(() => {
    if (serverClock().getFullYear() >= 2021){ onHideAddMoneyPic?.(); return; }
    if (soGet('offSale20191218') == null){ soSet('offSale20191218', true); return; }
    const day = 'd3' + new Date().getDay();
    if (soGet(day) == null){
      soSet(day, true);
      import('../ui/dialogs').then(m => m.alertWinEx('   Hello Evonians,we’re excited to share that after months of testing, Evony is coming to mobile! Come join us in the highly anticipated Evony: The King’s Return. <a href="event:here"><font color="#ff0000">CLICK HERE</font></a> m.evony.com!', null));
    }
  }, 1000);
}
// The OffSale window itself (its buttons: buy coins, no thanks).
export function openOffSaleWin(){
  offSaleOpen = true;
  openPopup('view.OffSale', (api) => ({
    on: {
      ___OffSale_Button3_click: () => { offSaleOpen = false; api.close?.(); }, __NoSubmitBtn_click: () => { offSaleOpen = false; api.close?.(); },
      __YesSubmitBtn_click: () => import('../ui/dialogs').then(m => m.gotoPurchasePage()),
    },
  }));
}
export const closeOffSale = () => { offSaleOpen = false; removeByKey('view.OffSale'); };

export function register(){}
