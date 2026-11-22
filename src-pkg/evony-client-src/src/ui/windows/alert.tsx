// AlertWin.show(text, callback, yes, no): the client's message box (view.ui.AlertWin), modal. With a callback it
// shows the second button and calls back with true (first button) or false.
import { FlexView, type UseHook } from '../flex/FlexView';
import { addPopup } from './popups';
import { msg } from '../../data/client';

let closeOpen: (() => void) | null = null;

export function alertWin(text: string, onAnswer?: ((yes: boolean) => void) | null, yes = 'Ok', no: string | null = 'Cancel'){
  closeOpen?.();
  const yesTxt = yes !== 'Ok' && yes !== 'Yes' && yes !== 'Get Key' ? msg('确定') : yes;
  const noTxt = no !== 'Cancel' && no !== 'No' ? msg('取消') : no;
  const use: UseHook = (api) => ({
    vars: { title: text, yesTxt, noTxt, hasNoBtn: !!onAnswer && no != null },
    on: {
      ___AlertWin_Button1_click: () => { api.close?.(); onAnswer?.(true); },
      ___AlertWin_Button2_click: () => { api.close?.(); onAnswer?.(false); },
      ___AlertWin_Button3_click: () => api.close?.(),
    },
  });
  closeOpen = addPopup(close => <FlexView type="view.ui.AlertWin" use={use} onClose={() => { close(); closeOpen = null; }} style={{ position: 'relative', width: 520, height: 300 }} />, { modal: true, key: 'alert' });
}
export const closeAlert = () => { closeOpen?.(); closeOpen = null; };
