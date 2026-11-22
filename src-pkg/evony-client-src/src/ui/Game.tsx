// The game screen: MainWin as the Flash client laid it out.
import React, { type ReactNode } from 'react';
import { FlexView } from './flex/FlexView';
import { Popups, useEscClose } from './windows/popups';
import { registerAll } from './views';
import { appBackground } from './flex/skin';

export function Game(){
  registerAll();
  useEscClose();
  return (
    <div style={{ position: 'fixed', inset: 0, background: appBackground(), overflow: 'hidden' }}>
      <FlexView type="view.MainWin" style={{ position: 'absolute', inset: 0 }} />
      <Safe name="popups"><Popups /></Safe>
    </div>
  );
}

// (if the popup layer itself fails, it is left out for a moment and starts again, rather than blanking the page)
class Safe extends React.Component<{ name: string; children: ReactNode }, { failed: boolean; n: number }> {
  state = { failed: false, n: 0 };
  static getDerivedStateFromError(){ return { failed: true }; }
  componentDidCatch(e: unknown){ console.error(`${this.props.name} failed:`, e); setTimeout(() => this.setState(s => ({ failed: false, n: s.n + 1 })), 500); }
  render(){ return this.state.failed ? null : <React.Fragment key={this.state.n}>{this.props.children}</React.Fragment>; }
}
