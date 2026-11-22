// StopWar.as: Dream Truce (player.truce.dream): a daily truce from a time of day, with the account password.
// TruceChangeWin.as: change or call off the Dream Truce (opened from the buff bar's Dream Truce icon).
import { useEffect } from 'react';
import { game } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { playerPopup, closePopup } from '../../shims/playerFlex';
import { sha1 } from '../../shims/playerUtil';

const KEY = 'view.module.playerInfo.StopWar';
const int = (v: any) => Math.trunc(Number(v)) || 0;

// StopWar.show(itemId)
export function showStopWar(itemId: string){
  closePopup(KEY);
  playerPopup(KEY, (api) => {
    // refresh() / checkBuff(): with a Dream Truce running, only the password is asked
    const buffFlag = game.get().buffs.some(b => b.typeId === 'DreamTruceBuff');
    useEffect(() => {
      api.set('inputH1', { text: '', editable: !buffFlag }); api.set('inputM1', { text: '', editable: !buffFlag }); api.set('inputS1', { editable: !buffFlag });
      api.set('statePassword', { text: '' });
    }, []);
    // changeZone
    const submit = () => {
      const pw = String(api.get('statePassword').text ?? '');
      if (pw === ''){ alertWin(msg('请输入密码')); return; }
      const h = String(api.get('inputH1').text ?? ''), m = String(api.get('inputM1').text ?? ''), s = api.get('inputS1').text ?? '0';
      if (!((h !== '' && m !== '') || buffFlag)){ alertWin(msg('请输入时间')); return; }
      cmd('truce.setDreamTruce', { hour: int(h), minute: int(m), second: int(s), password: sha1(pw) }).then(r => alertWin(r.ok === OK ? msg('休战时间设置成功') : r.errorMsg ?? ''));
      api.close?.();
    };
    return {
      vars: { itemEum: ItemEumDefine.getItemEum(itemId) ?? {} },
      on: { ___StopWar_Button2_click: submit, __statePassword_enter: submit, ___StopWar_Button1_click: () => api.close?.(), ___StopWar_Button3_click: () => api.close?.() },
    };
  }, { modal: false });
}

// TruceChangeWin.show()
export function showTruceChangeWin(){
  const choiseArr = [{ label: msg('正常'), data: 0 }, { label: msg('休战选项'), data: 1 }];
  playerPopup('view.module.playerInfo.TruceChangeWin', (api) => {
    // onStageChangeChoose
    const choose = (i: number) => {
      api.set('txtStatusDes', { text: msg(i === 0 ? '正常状态描述' : '时间段休战描述') });
      for (const id of ['inputH1', 'inputM1', 'inputS1']) api.set(id, { enabled: i !== 0 });
    };
    useEffect(() => { api.set('statePassword', { text: '' }); api.set('inputH1', { text: '' }); api.set('inputM1', { text: '' }); choose(0); }, []);
    const submit = () => {
      const pw = String(api.get('statePassword').text ?? '');
      if (pw === ''){ alertWin(msg('请输入密码')); return; }
      const sel = choiseArr[Number(api.get('stateChoise').selectedIndex ?? 0)] ?? choiseArr[0];
      if (sel.data !== 0){
        const h = String(api.get('inputH1').text ?? ''), m = String(api.get('inputM1').text ?? '');
        if (h === '' || m === ''){ alertWin(msg('请输入时间')); return; }
        cmd('truce.changeDreamTruceTime', { hour: int(h), minute: int(m), second: int(api.get('inputS1').text ?? '0'), password: sha1(pw) })
          .then(r => alertWin(r.ok === OK ? msg('时间段休战修改成功') : r.errorMsg ?? ''));
      } else cmd('truce.cancelDreamTruce', { password: sha1(pw) }).then(r => alertWin(r.ok === OK ? msg('时间段休战取消成功') : r.errorMsg ?? ''));
    };
    return {
      vars: { choiseArr },
      on: { __stateSubmitBtn_click: submit, __statePassword_enter: submit, __stateChoise_change: e => choose(e.index ?? 0), ___TruceChangeWin_Button2_click: () => api.close?.() },
    };
  });
}
