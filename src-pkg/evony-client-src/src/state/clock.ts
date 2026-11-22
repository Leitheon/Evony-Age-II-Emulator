// One clock for the whole client. The Flash client gave every countdown its own Timer; here a single
// once-a-second tick updates every visible countdown's text directly, without re-rendering anything.
import { useEffect, useRef, useState } from 'react';
import { serverNow } from './game';
import { msg } from '../data/client';

type Tick = (now: number) => void;
const ticks = new Set<Tick>();
let timer: number | null = null;
function ensure(){
  if (timer != null) return;
  // aligned to the server's second so every countdown changes together
  const run = () => { const now = serverNow(); for (const t of [...ticks]) try { t(now); } catch (e){ console.error(e); } timer = window.setTimeout(run, 1000 - (now % 1000) + 5); };
  timer = window.setTimeout(run, 1000 - (serverNow() % 1000) + 5);
}
export function onTick(fn: Tick){ ticks.add(fn); ensure(); return () => { ticks.delete(fn); }; }

// UIUtil.timeToString: "1时 02分 03秒" in the client's words (English: "1h 2m 03s").
export function timeToString(sec: number){
  sec = Math.max(0, Math.floor(sec));
  let s = '';
  const h = Math.floor(sec / 3600); if (h > 0) s += h + msg('时') + ' ';
  const m = Math.floor(sec / 60) % 60; if (s.length > 0 || m > 0) s += m + msg('分') + ' ';
  const x = sec % 60;
  return s + (x < 10 ? '0' : '') + x + msg('秒');
}
// UIUtil.FormatInt: 1,234,567
export const formatInt = (n: number) => { const v = Math.floor(Number(n) || 0); return (v < 0 ? '-' : '') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
export const two = (n: number) => String(n).padStart(2, '0');

// <Countdown end={ms} /> shows the time left until end (server time), updated once a second without a render.
export function useCountdownRef(end: number | undefined, format: (sec: number) => string = timeToString, onDone?: () => void){
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!end) return;
    let done = false;
    const upd = (now: number) => {
      const left = (end - now) / 1000;
      if (ref.current) ref.current.textContent = format(left);
      if (left <= 0 && !done){ done = true; onDone?.(); }
    };
    upd(serverNow());
    return onTick(upd);
  }, [end]);
  return ref;
}
// For the rare component that really must re-render every second.
export function useSecond(){ const [n, set] = useState(serverNow()); useEffect(() => onTick(set), []); return n; }
