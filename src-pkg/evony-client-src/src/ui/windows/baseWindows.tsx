// BaseFunctionWindow and BaseFunctionWindowEx: the function windows' shared frame. Their initClass adds, in code (so
// it isn't in any layout), a WinTitle (the title and the close button) on top of the window's children, and for the
// Ex windows a MyWindow frame behind them; the plain one is drawn by its BaseFunctionWindow style (a background
// picture). The close button runs the window's onClose (WindowChangeEvent.ID_CLOSE: AllWindows hides).
import type { CSSProperties, ReactNode } from 'react';
import { custom, viewCode, FlexView, type CustomProps, type UseHook } from '../flex/FlexView';
import { skinInfo } from '../flex/skinart';
import { SkinFill } from '../flex/SkinFill';
import { closeAll } from './allWindows';

// Handlers a window's code may give for its own onClose override (the names the ported windows use).
const CLOSE = ['__baseWindowClose', '__playerWinTitle_close', '__allianceWinTitle_close'];

function BaseFunctionWindow({ ctx, style, props, decl, children, ex }: CustomProps & { ex: boolean }){
  const title = String(ctx.bound.get('#self')?.title ?? ctx.comp['#self']?.title ?? props.title ?? ctx.vars.title ?? '');
  const close = () => {
    const on = ctx.ctrl.on ?? {};
    const f = CLOSE.map(k => on[k]).find(Boolean);
    if (f) f({ type: 'click' }, ctx.api); else if (ctx.api.close) ctx.api.close(); else closeAll();
  };
  const bimg = !ex && decl.backgroundImage ? skinInfo(typeof decl.backgroundImage === 'string' ? { $skin: decl.backgroundImage } : decl.backgroundImage) : null;
  const box: CSSProperties = { position: 'absolute', ...style };
  return (
    <div data-v={props.id ?? (ex ? 'BaseFunctionWindowEx' : 'BaseFunctionWindow')} style={box}>
      {ex && <FlexView type="controls.MyWindow" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />}
      {bimg && <SkinFill img={bimg} />}
      {children}
      <FlexView type="view.ui.WinTitle" use={useWinTitle} params={{ title, onClose: close }} style={{ position: 'absolute', left: 0, top: 0 }} />
    </div>
  );
}

// WinTitle: the title (bound to its `title`) and the close button (onCloseClick: its onClose, else the event)
const useWinTitle: UseHook = (api, params) => ({
  vars: { title: params?.title ?? '' },
  on: { ___WinTitle_Button1_click: () => { if (params?.onClose) params.onClose(); else api.dispatch('onClose'); } },
});

export function registerBaseWindows(){
  custom.set('view.ui.BaseFunctionWindow', (p: CustomProps & { children?: ReactNode }) => <BaseFunctionWindow {...p} ex={false} />);
  custom.set('view.ui.BaseFunctionWindowEx', (p: CustomProps & { children?: ReactNode }) => <BaseFunctionWindow {...p} ex />);
  if (!viewCode.has('view.ui.WinTitle')) viewCode.set('view.ui.WinTitle', useWinTitle);
}
