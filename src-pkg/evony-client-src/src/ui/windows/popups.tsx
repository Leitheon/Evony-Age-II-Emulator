// PopUpManager: windows over everything else, modal ones over a dimmed backdrop, centred unless placed.
import React, { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createStore, useSelect } from '../../state/store';

export interface Popup { id: number; key?: string; modal?: boolean; node: (close: () => void) => ReactNode; x?: number; y?: number }
const popups = createStore<{ list: Popup[] }>({ list: [] });
let seq = 0;

// addPopUp: returns a function that removes it. A popup with a key replaces an open one with the same key
// (the Flash client's windows were singletons).
export function addPopup(node: Popup['node'], opts: { modal?: boolean; key?: string; x?: number; y?: number } = {}){
  const id = ++seq;
  popups.set(s => ({ list: [...s.list.filter(p => !opts.key || p.key !== opts.key), { id, node, ...opts }] }));
  return () => removePopup(id);
}
export function removePopup(id: number){ popups.set(s => ({ list: s.list.filter(p => p.id !== id) })); }
export function removeByKey(key: string){ popups.set(s => ({ list: s.list.filter(p => p.key !== key) })); }

export function Popups(){
  const list = useSelect(popups, s => s.list);
  return <>{list.map(p => (
    <div key={p.id} style={{ position: 'fixed', inset: 0, zIndex: 1000 + p.id, pointerEvents: p.modal ? 'auto' : 'none', background: p.modal ? 'rgba(0,0,0,.35)' : undefined, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ pointerEvents: 'auto', position: p.x !== undefined ? 'absolute' : 'relative', left: p.x, top: p.y }}><SafePopup id={p.id}>{p.node(() => removePopup(p.id))}</SafePopup></div>
    </div>
  ))}</>;
}
// A popup (a window, a tooltip) that fails is logged and closed; the rest of the game stays as it was. Without this,
// React takes the whole page down with it and the screen goes black.
class SafePopup extends React.Component<{ id: number; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(){ return { failed: true }; }
  componentDidCatch(e: unknown){ console.error('popup failed and was closed:', e); setTimeout(() => removePopup(this.props.id), 0); }
  render(){ return this.state.failed ? null : this.props.children; }
}

// Esc closes the top popup.
export function useEscClose(){
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape'){ const l = popups.get().list; if (l.length) removePopup(l[l.length - 1].id); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
}
export function useForce(){ const [, f] = useState(0); return () => f(x => x + 1); }

// A view of the client's shown as a popup (the Flash client's PopUpManager.addPopUp(SomeWin), MinePopupManager).
import { FlexView, type UseHook } from '../flex/FlexView';
export function popupView(type: string, use?: UseHook, opts: { modal?: boolean; key?: string; params?: any } = {}){
  return addPopup(close => <FlexView type={type} use={use} params={opts.params} onClose={close} style={{ position: 'relative' }} />, { modal: opts.modal ?? true, key: opts.key ?? type });
}
