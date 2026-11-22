// Battle report links (not in the original). The official site's battle*.evony.com/default.html?logfile/....xml
// opened a Flash page, the official battle report viewer WarReport.swf (a 1200 x 700 Flex application: its own
// version of the report views on a #FACC87 background). The server answers the same address (only the host
// changes) with this client, which draws the report the way WarReport.swf did: its layouts (layouts-warreport),
// and its styles, fonts, texts and pictures read from the player's copy of WarReport.swf at run time (App.tsx). When
// the server has no WarReport.swf, the client's own report view (the game's Reports window) stands in.
// The report's XML comes through the server, which fetches it from the official report host once and keeps it.
//   /default.html?logfile/<date>/<xx>/<xx>/<hash>.xml[&host=battlena62.evony.com]
// and, in live mode, a report the battle capture kept (the server's /battles page links them):
//   /default.html?battle/<key>.xml
import { useEffect, useState } from 'react';
import { FlexView } from './flex/FlexView';
import { appBackground, hex, type Decl } from './flex/skin';
import { decodeXml } from '../views/info/xml';

const PATH = /(logfile\/\d{8}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.xml|battle\/[0-9a-f]{20}\.xml)/i;
const HOST = /^battle[a-z]{0,8}\d{0,4}\.evony\.com$/i;

// The report a page address or a pasted official link names, and its host.
export function reportOf(text: string): { path: string; host: string } | null {
  const m = PATH.exec(text); if (!m) return null;
  const h = /host=([\w.]+)/.exec(text)?.[1] ?? /(battle[a-z]{0,8}\d{0,4}\.evony\.com)/i.exec(text)?.[1] ?? '';
  return { path: m[1], host: HOST.test(h) ? h.toLowerCase() : '' };
}
export const isReportPage = () => /\/default\.html$/i.test(location.pathname) && !!reportOf(location.search);
// This server's page for a report (the in-game report link opens it).
export const localReportUrl = (r: { path: string; host: string }) => `/default.html?${r.path}${r.host ? `&host=${r.host}` : ''}`;

// WarReport.swf's Application style (App.tsx sets it once the viewer is loaded; null: the client stands in).
let warLook: Decl | null = null;
export function setWarReportLook(app: Decl){ warLook = app; }

// The detail's header (title, time, place; the client's report view only) came from the report list in the game;
// here from the XML and the path.
function beanFor(xml: string, path: string){
  const doc: any = decodeXml(xml)?.reportData ?? {};
  const kind = Object.keys(doc).find(k => typeof doc[k] === 'object') ?? '';
  const battle = doc.battleReport ?? doc.scoutReport ?? doc[kind] ?? {};
  const d = /logfile\/(\d{4})(\d{2})(\d{2})/.exec(path);
  const att = battle.attackTroop?.king, def = battle.defendTroop?.king ?? battle.defendTroop?.castlePos;
  return {
    content: xml,
    title: att && def ? `${att} vs ${def}` : kind.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()) || 'Report',
    eventTime: d ? `${d[1]}-${d[2]}-${d[3]}` : '',
    targetPos: battle.defendTroop?.castlePos ?? '', startPos: battle.attackTroop?.castlePos ?? '',
  };
}

// The tools around the report (not in either original): copy the official link, open another report, and a
// bookmark that sends an official report page here.
function Tools({ r, onError, dark }: { r: { path: string; host: string }; onError: (e: string) => void; dark: boolean }){
  const [paste, setPaste] = useState(''), [copied, setCopied] = useState(false);
  const official = `http://${r.host || 'battlena62.evony.com'}/default.html?${r.path}`, kept = r.path.startsWith('battle/');
  const open = () => { const o = reportOf(paste.trim()); if (o) location.href = localReportUrl(o); else onError('That is not a battle report link.'); };
  const bookmarklet = `javascript:(()=>{const m=/(logfile\\/\\d{8}\\/[0-9a-f]{2}\\/[0-9a-f]{2}\\/[0-9a-f]{32}\\.xml)/i.exec(location.href);`
    + `if(m)location.href='${location.origin}/default.html?'+m[1]+'&host='+location.hostname;else alert('This page is not an Evony battle report.');})()`;
  const btn: React.CSSProperties = dark
    ? { background: 'linear-gradient(#f6c75a, #c98a1c)', border: '1px solid #7a4d0c', borderRadius: 3, color: '#3a1d00', font: 'bold 12px DejaVuSans, sans-serif', padding: '4px 10px', cursor: 'pointer' }
    : { background: 'linear-gradient(#fde3b4, #f0b964)', border: '1px solid #d39e4c', borderRadius: 3, color: '#6f3b12', font: 'bold 12px Tahoma, Arial, sans-serif', padding: '3px 10px', cursor: 'pointer' };
  return (
    <>
      {kept ? <a href="/battles" style={{ color: dark ? '#9fd3ff' : '#8a4b10' }}>All captured battles</a> : <button style={btn} title={official} onClick={() => navigator.clipboard?.writeText(official).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? 'Copied' : 'Copy official link'}</button>}
      <span style={{ marginLeft: dark ? 'auto' : 16 }}>Another report:</span>
      <input value={paste} onChange={e => setPaste(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') open(); }} placeholder="paste a battlena…evony.com/default.html?logfile/… link"
        style={{ width: 330, font: '12px Tahoma, Arial, sans-serif', padding: '3px 6px' }} />
      <button style={btn} onClick={open}>Show</button>
      <a href={bookmarklet} title="Drag this to your bookmarks bar. On an official report page that needs Flash, click it to see the report here."
        style={{ color: dark ? '#9fd3ff' : '#8a4b10', textDecoration: 'underline', cursor: 'grab', marginLeft: dark ? 0 : 8 }} onClick={e => e.preventDefault()}>Evony report ⇢ here</a>
    </>
  );
}

export function ReportPage(){
  const r = reportOf(location.search)!;
  const [xml, setXml] = useState<string | null>(null), [err, setErr] = useState(''), [tries, setTries] = useState(0);
  const [h, setH] = useState(window.innerHeight);
  useEffect(() => { const f = () => setH(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => {
    setErr('');
    fetch(`/${r.path}${r.host ? `?host=${r.host}` : ''}`).then(async res => {
      const t = await res.text();
      if (!res.ok) throw new Error(t || `HTTP ${res.status}`);
      if (!decodeXml(t)?.reportData) throw new Error("This report isn't in a form the viewer can draw.");
      setXml(t);
    }).catch(e => setErr(e.message));
  }, [tries]);
  const again = (dark: boolean) => <><br /><br /><button onClick={() => setTries(n => n + 1)} style={{ font: `bold 12px ${dark ? 'DejaVuSans' : 'Tahoma, Arial'}, sans-serif`, padding: '3px 12px', cursor: 'pointer' }}>Try again</button></>;
  const official = r.path.startsWith('battle/') ? `${location.origin}/battles` : `http://${r.host || 'battlena62.evony.com'}/default.html?${r.path}`;
  const note = (color: string, top: number) => (text: React.ReactNode) => <div style={{ position: 'absolute', top, left: 0, right: 0, textAlign: 'center', color, font: '14px Tahoma, Arial, sans-serif' }}>{text}</div>;

  if (warLook){
    // As the official page: the viewer at the top left, 1200 x 700, its report 25 from the top and 48 from the bottom.
    const g = Array.isArray(warLook.backgroundGradientColors) ? warLook.backgroundGradientColors : null;
    const bg = g ? `linear-gradient(${hex(g[0])}, ${hex(g[1] ?? g[0])})` : hex(warLook.backgroundColor ?? 0xc28a56);
    const say = note('#6f3b12', 60);
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#fff', overflow: 'auto' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1200, height: 700, background: bg }}>
          {xml ? <FlexView type="view.module.info.PublicReportDetail" params={{ reportBean: beanFor(xml, r.path) }} style={{ position: 'absolute', left: 0, top: 25, width: 1200, height: 627 }} /> : null}
          {err ? say(<>{err}<br /><br /><a style={{ color: '#8a4b10' }} href={official}>{official}</a>{again(false)}</>) : !xml ? say('Getting the report…') : null}
        </div>
        <div style={{ position: 'absolute', left: 0, top: 708, width: 1200, display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', boxSizing: 'border-box', color: '#6f3b12', font: '12px Tahoma, Arial, sans-serif' }}>
          <Tools r={r} onError={setErr} dark={false} />
        </div>
      </div>
    );
  }

  // No WarReport.swf on the server: the client's own report view, as in the game's Reports window.
  const say = note('#ffd977', 70);
  return (
    <div style={{ position: 'fixed', inset: 0, background: appBackground(), overflow: 'auto' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 44, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px',
        background: 'linear-gradient(#0e3a63, #072746)', borderBottom: '1px solid #c9a24a', color: '#f3e3b0', font: '13px DejaVuSans, sans-serif', boxSizing: 'border-box' }}>
        <b style={{ color: '#ffd977' }}>Battle report</b>
        <Tools r={r} onError={setErr} dark />
      </div>
      {err ? say(<>{err}<br /><br /><a style={{ color: '#9fd3ff' }} href={official}>{official}</a>{again(true)}</>) : null}
      {xml ? <FlexView type="view.module.info.PublicReportDetail" params={{ reportBean: beanFor(xml, r.path) }}
        style={{ position: 'absolute', top: 56, left: '50%', marginLeft: -378, width: 755, height: Math.max(376, h - 70) }} /> : null}
      {!xml && !err ? say('Getting the report…') : null}
    </div>
  );
}
