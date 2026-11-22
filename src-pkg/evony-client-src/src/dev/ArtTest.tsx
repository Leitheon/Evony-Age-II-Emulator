// Dev page: ?art=<swf path or "client">&sym=<class name or character id>&frame=N draws a symbol with art/vector.ts;
// without sym it lists the SWF's symbols and draws the first few.
import { useEffect, useRef, useState } from 'react';
import { getSwf } from '../art/art';
import { clientSwf } from '../data/client';
import { Library } from '../art/vector';

export function ArtTest({ path, sym, frame }: { path: string; sym: string | null; frame: number }){
  const box = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState('loading…');
  useEffect(() => { (async () => {
    const swf = path === 'client' ? clientSwf() : await getSwf(path);
    if (!swf){ setInfo('no such SWF'); return; }
    const lib = new Library(swf);
    const ids = sym ? [isNaN(Number(sym)) ? swf.idOf(sym)! : Number(sym)] : [...swf.chars.entries()].filter(([, t]) => [2, 22, 32, 83, 39].includes(t.code)).map(([id]) => id).slice(0, 80);
    const names = new Map([...swf.classes.entries()].map(([n, id]) => [id, n]));
    const lines: string[] = [];
    for (const id of ids){
      await lib.prepare(id);
      const r = lib.render(id, frame, 1);
      const d = document.createElement('div'); d.style.cssText = 'display:inline-block;margin:6px;border:1px solid #444;vertical-align:top;background:#556';
      const cap = document.createElement('div'); cap.textContent = `${id} ${names.get(id) ?? ''} ${lib.frameCount(id)}f`; cap.style.cssText = 'font-size:10px;color:#fff';
      d.appendChild(cap); if (r) d.appendChild(r.canvas);
      box.current?.appendChild(d);
      lines.push(`${id}:${r ? r.canvas.width + 'x' + r.canvas.height : 'none'}`);
    }
    setInfo(`${swf.chars.size} characters, ${swf.classes.size} classes. ${lines.join(' ')}`);
  })().catch(e => setInfo(String(e))); }, []);
  return <div style={{ position: 'fixed', inset: 0, overflow: 'auto', background: '#223', color: '#fff' }}><div id="info" style={{ fontSize: 11 }}>{info}</div><div ref={box} /></div>;
}
