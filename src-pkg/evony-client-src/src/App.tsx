// The new client: load the player's EvonyClient1921.swf (texts, data, embedded art), then the login panel, then the
// game. ?view=<layout> shows one of the client's views on its own (for checking a layout without logging in).
// /default.html?logfile/... (a battle report link, ReportPage) shows that report instead of the login.
import { useEffect, useState } from 'react';
import { loadClient, loadWarReport } from './data/client';
import { FlexView } from './ui/flex/FlexView';
import { Login } from './ui/Login';
import { Game } from './ui/Game';
import { listen } from './state/game';
import { bus } from './state/store';
import { ArtTest } from './dev/ArtTest';
import { loadViews, registerAll } from './ui/views';
import { loadSkin, loadWarReportSkin } from './art/skinswf';
import { useWarReportLayouts } from './ui/flex/layouts';
import { useWarReportImages } from './shims/factory';
import { clientSwf } from './data/client';
import { ReportPage, isReportPage, setWarReportLook } from './ui/ReportPage';

type Phase = { k: 'loading'; done: number; total: number } | { k: 'error'; msg: string } | { k: 'login' } | { k: 'game' };

export function App(){
  const [phase, setPhase] = useState<Phase>({ k: 'loading', done: 0, total: 0 });
  const q = new URLSearchParams(location.search), viewOnly = q.get('view'), art = q.get('art');
  useEffect(() => {
    const progress = (done: number, total: number) => setPhase({ k: 'loading', done, total });
    const client = () => loadClient(progress).then(() => Promise.all([loadViews(), loadSkin(clientSwf())]));
    // a battle report link: the official viewer (WarReport.swf) when the server has it, else the client's report view
    const start = isReportPage()
      ? loadWarReport(progress).then(ok => {
        if (!ok) return client();
        useWarReportLayouts(); useWarReportImages();
        return Promise.all([loadViews(), loadWarReportSkin(clientSwf()).then(s => setWarReportLook(s.selectors.get('Application') ?? {}))]);
      })
      : client();
    start.then(() => { registerAll(); listen(); setPhase({ k: 'login' }); })
      .catch(e => setPhase({ k: 'error', msg: e.message }));
    return bus.on('login', () => setPhase({ k: 'game' }));
  }, []);
  if (phase.k === 'loading') return (
    <div className="loading">
      <div>Loading your Evony client…</div>
      <div className="bar"><div style={{ width: phase.total ? `${Math.round(phase.done / phase.total * 100)}%` : '5%' }} /></div>
    </div>
  );
  if (phase.k === 'error') return <div className="loading"><div className="error">{phase.msg}</div></div>;
  if (art) return <ArtTest path={art} sym={q.get('sym')} frame={Number(q.get('frame') || 0)} />;
  if (viewOnly) return <div style={{ position: 'fixed', inset: 0, background: '#000' }}><FlexView type={viewOnly} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} /></div>;
  if (isReportPage()) return <ReportPage />;
  if (phase.k === 'login') return <Login />;
  return <Game />;
}
