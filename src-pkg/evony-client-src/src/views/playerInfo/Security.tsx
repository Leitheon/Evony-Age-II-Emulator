// The Security Code windows (one at a time, MinePopupManager):
//  SetSecurityCode.as: choose a code. SetSecurity.as: which actions it guards (common.setProtectOption bits:
//  1 abandon colonies, 2 abandon cities, 4 dismiss armies, 8 dismiss heroes, 16 tax rate) and changing it.
//  ApplySecurityCode.as: enter the code (common.authSecurityCode), or start removing it (72 hours).
//  CancelSecurityCode.as: abort a removal. UnlockSecurityCode.as: unlock one guarded action, or all, for the session.
//  SecurityCodeNotice.as: the suggestion to set one. AccountProtectionWin.as: security questions (an external page).
import { useEffect } from 'react';
import { bus } from '../../state/store';
import { game } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { playerPopup, closeMine } from '../../shims/playerFlex';
import { playerCtx } from '../../shims/playerUtil';

// Context.bCancelSecurityCode: a removal is under way (the buff bar shows RemovingSecurityCodeBuff)
const cancelling = () => playerCtx.get().bCancelSecurityCode || game.get().buffs.some(b => b.typeId === 'RemovingSecurityCodeBuff');
const isSet = () => !!game.get().player?.isSetSecurityCode;
const text = (api: any, id: string) => String(api.get(id).text ?? '');

// PlayerInfoWin.onSecurityCode
export function showSecurityCode(){
  if (isSet()){
    if (cancelling()) showCancelSecurityCode(0);
    else if (playerCtx.get().bLoginSecurityCode) showSetSecurity();
    else showApplySecurityCode(0);
  } else showSetSecurityCode();
}

export function showSetSecurityCode(){
  playerPopup('view.module.playerInfo.SetSecurityCode', (api) => ({
    vars: { playerInfo: game.get().info ?? {} },
    on: {
      __flagSubmitBtn_click: () => {
        if (text(api, 'pass1') !== text(api, 'pass2') || text(api, 'pass1') === ''){ api.set('notice', { text: 'Passwords do not match.' }); return; }
        cmd('common.setSecurityCode', { code: text(api, 'pass1') }).then(r => {
          if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
          closeMine();
          game.set(s => ({ player: s.player ? { ...s.player, isSetSecurityCode: true } : s.player }));
          showSetSecurity();
        });
      },
      ___SetSecurityCode_Button2_click: () => closeMine(),
    },
  }), { mine: true });
}

export function showSetSecurity(){
  playerPopup('view.module.playerInfo.SetSecurity', (api) => {
    // getprotectResponse
    useEffect(() => {
      cmd('common.getProtectOption', {}).then(r => {
        if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
        const o = Number(r.option ?? 0);
        [1, 2, 4, 8, 16].forEach((bit, i) => { if (o & bit) api.set('security' + (i + 1), { selected: true }); });
      });
    }, []);
    // OnSetSecurity
    const save = (e: any) => {
      let o = 0; [1, 2, 4, 8, 16].forEach((bit, i) => { const id = 'security' + (i + 1); if (e?.id === id ? !!e.value : api.get(id).selected) o += bit; });
      cmd('common.setProtectOption', { option: o }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
    };
    const checks = Object.fromEntries([1, 2, 3, 4, 5].map(i => [`__security${i}_click`, save]));
    return {
      on: {
        ...checks,
        // changeCode
        __flagSubmitBtn_click: () => {
          if (text(api, 'pass1') !== text(api, 'pass2') || text(api, 'pass1') === ''){ api.set('notice', { text: 'Passwords do not match.' }); return; }
          cmd('common.changeSecurityCode', { curCode: text(api, 'pass'), newCode: text(api, 'pass1') }).then(r => alertWin(r.ok === OK ? 'Changed successfully!' : r.errorMsg ?? ''));
          for (const id of ['pass', 'pass1', 'pass2']) api.set(id, { text: '' });
        },
        ___SetSecurity_Button2_click: () => closeMine(),
      },
    };
  }, { mine: true });
}

// ApplySecurityCode.show(flag): 0 to manage the code, else the guarded action to unlock
export function showApplySecurityCode(flag: number){
  if (cancelling()){ showCancelSecurityCode(0); return; }
  playerPopup('view.module.playerInfo.ApplySecurityCode', (api) => ({
    on: {
      ___ApplySecurityCode_Button2_click: () => cmd('common.authSecurityCode', { code: text(api, 'pass') }).then(r => {
        if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
        playerCtx.set({ bLoginSecurityCode: true });
        if (flag === 0) showSetSecurity(); else showUnlockSecurityCode(flag);
      }),
      // removeHandle
      __flagSubmitBtn_click: () => alertWin('It will have a 72 hours cool down, do you want to continue?', yes => {
        if (yes) cmd('common.removeSecurityCode', {}).then(r => { if (r.ok === OK) closeMine(); else alertWin(r.errorMsg ?? ''); });
      }, 'Ok', 'Cancel'),
      ___ApplySecurityCode_Button3_click: () => closeMine(),
    },
  }), { mine: true });
}

export function showCancelSecurityCode(_flag: number){
  playerPopup('view.module.playerInfo.CancelSecurityCode', () => ({
    on: {
      __flagSubmitBtn_click: () => alertWin('Abort the cancellation process, are you sure to continue?', yes => {
        if (yes) cmd('common.cancelRemovingSecurityCodeProcess', {}).then(r => { if (r.ok === OK) playerCtx.set({ bCancelSecurityCode: false }); else alertWin(r.errorMsg ?? ''); closeMine(); });
      }, 'Ok', 'Cancel'),
      ___CancelSecurityCode_Button2_click: () => closeMine(),
    },
  }), { mine: true });
}

// UnlockSecurityCode.show(optionId): unlock that action (or all, 31) for the session, then the action goes ahead.
// The windows that asked (ColonyInfoWin, GiveupCastle, SWDisband, HeroProperties, AdjustmentCess) belong to other
// views: pass onUnlocked, or listen for bus 'securityCodeUnlocked' (optionId).
export function showUnlockSecurityCode(optionId: number, onUnlocked?: () => void){
  playerPopup('view.module.playerInfo.UnlockSecurityCode', (api) => {
    const unlock = (option: number) => cmd('common.setUnlockOption', { option }).then(r => {
      if (r.ok === OK){ onUnlocked?.(); bus.emit('securityCodeUnlocked', optionId); }
      else alertWin(r.errorMsg ?? '');
      api.close?.();
    });
    return {
      on: {
        __flagSubmitBtn_click: () => unlock(optionId), ___UnlockSecurityCode_Button2_click: () => unlock(31),
        ___UnlockSecurityCode_Button3_click: () => api.close?.(),
      },
    };
  }, { mine: true });
}

export function showSecurityCodeNotice(){
  playerPopup('view.module.playerInfo.SecurityCodeNotice', (api) => ({
    on: {
      __YesSubmitBtn_click: () => { api.close?.(); if (isSet()) showApplySecurityCode(0); else showSetSecurityCode(); },
      __NoSubmitBtn_click: () => api.close?.(), ___SecurityCodeNotice_Button3_click: () => api.close?.(),
    },
  }), { mine: true });
}

// AccountProtectionWin (its button in the profile is disabled in the client): three questions, then an e-mail,
// sent to the account protection page (GameConfig.accountProtectUrl), which this server doesn't have.
export function showAccountProtectionWin(){
  const qs1 = { label: 'What is the name of your pet?', data: 0 }, qs2 = { label: 'What is your first name?', data: 1 }, qs3 = { label: 'What is your favorite hobby?', data: 2 }, qs4 = { label: 'Where is your birthplace?', data: 3 };
  playerPopup('view.module.playerInfo.AccountProtectionWin', (api) => {
    useEffect(() => { api.set('suBtn', { label: 'Next' }); }, []);
    return {
      vars: { Q1Arr: [qs3, qs4], Q2Arr: [qs1, qs3, qs4], Q3Arr: [qs2, qs3, qs4] },
      on: {
        __suBtn_click: () => {
          if (api.get('suBtn').label !== 'Finish'){
            if (text(api, 'Q1Input') && text(api, 'Q2Input') && text(api, 'Q3Input')){ api.set('viewstack1', { selectedIndex: 1 }); api.set('suBtn', { label: 'Finish' }); }
            else alertWin(msg('确保密保资料完整'));
          } else if (text(api, 'mailInput') === '') alertWin(msg('密保资料保存失败'));
          else alertWin(msg('密保资料保存失败网络原因'));
        },
        ___AccountProtectionWin_Button2_click: () => api.close?.(),
      },
    };
  });
}
