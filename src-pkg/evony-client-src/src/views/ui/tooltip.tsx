// Tooltips (view.ui.BaseTooltip and the client's PopUpManager-near-the-mouse popups), for every view to reuse.
//
//   showTooltip(content, opts?)   shows content near the mouse: a ReactNode, or {type, vars, use, params} for one of
//                                 the client's tooltip views (DescribeTooltip...), drawn from its layout. Shown again
//                                 with the same key, it just changes what's shown.
//   hideTooltip(key?)             removes it (only if it's the one with that key, when a key is given)
//   moveTooltip()                 nothing to do: the tooltip follows the mouse by itself (BaseTooltip.moveToMouse:
//                                 10 px right and 20 px below the pointer, kept inside the window, flipped to the
//                                 pointer's left when it would hit the bottom right corner)
//   useTooltipOn(...)             the usual trio for a layout component: {mouseOver: show, mouseOut: hide}
//
// A tooltip view whose layout gives no size (a BaseTooltip Canvas around a VBox pinned by top/left/right/bottom,
// which Flex measured) is measured here: drawn once out of sight, then sized to what it shows.
import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { FlexView, type UseHook } from '../../ui/flex/FlexView';
import { useLayout } from '../../ui/flex/layouts';
import { addPopup, removeByKey } from '../../ui/windows/popups';
import { createStore, useSelect } from '../../state/store';
import { mouse } from './kit';

export interface TipView { type: string; vars?: Record<string, any>; use?: UseHook; params?: any }
interface Tip { key: string; content: ReactNode | TipView; seq: number; width?: number; height?: number }
const tips = createStore<{ tip: Tip | null }>({ tip: null });
let seq = 0, shown = false;

const isView = (c: any): c is TipView => !!c && typeof c === 'object' && typeof c.type === 'string' && !('$$typeof' in c);

export function showTooltip(content: ReactNode | TipView, opts: { key?: string; width?: number; height?: number } = {}){
  const key = opts.key ?? (isView(content) ? content.type : 'tooltip');
  tips.set({ tip: { key, content, seq: ++seq, width: opts.width, height: opts.height } });
  if (!shown){ shown = true; addPopup(() => <TooltipLayer />, { modal: false, key: '$tooltip' }); }
}
export function hideTooltip(key?: string){
  const t = tips.get().tip;
  if (key && t && t.key !== key) return;
  tips.set({ tip: null });
  if (shown){ shown = false; removeByKey('$tooltip'); }
}
export const moveTooltip = (_e?: unknown) => {};
export const isTooltipShown = (key: string) => tips.get().tip?.key === key;
// {mouseOver, mouseOut} handlers that show and hide a tooltip (for a view's `on`).
export function tooltipHandlers(content: () => ReactNode | TipView, key?: string){
  return { show: () => showTooltip(content(), { key }), hide: () => hideTooltip(key) };
}

function TooltipLayer(){
  const tip = useSelect(tips, s => s.tip);
  if (!tip) return null;
  return <Placed key={tip.key} tip={tip} />;
}

// BaseTooltip.moveToMouse
function place(w: number, h: number){
  const m = mouse(), W = window.innerWidth, H = window.innerHeight;
  let x = m.x + 10, y = m.y + 20;
  if (x + w > W) x = W - w;
  if (y + h > H) y = H - h;
  if (x === W - w && y === H - h) x = m.x - w - 10;
  return { x: Math.max(0, x), y: Math.max(0, y) };
}

function Placed({ tip }: { tip: Tip }){
  const box = useRef<HTMLDivElement>(null);
  const view = isView(tip.content) ? tip.content : null;
  const layout = useLayout(view?.type ?? '');
  const lp = layout ? { ...layout.root?.props, ...layout.self.props } : {};
  // (a tooltip given a width grows when what it shows needs more, as a Flex popup sized to its content does: an item
  // whose long name and price don't fit 300)
  const [grow, setGrow] = useState<{ seq: number; w: number } | null>(null);
  const setW = tip.width ?? (Number(lp.width) || undefined);
  const fixedW = setW !== undefined && grow?.seq === tip.seq ? Math.max(setW, grow.w) : setW, fixedH = tip.height ?? (Number(lp.height) || undefined);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [at, setAt] = useState(() => place(fixedW ?? 0, fixedH ?? 0));
  // follow the mouse
  useEffect(() => {
    const f = () => { const el = box.current; setAt(place(el?.offsetWidth ?? 0, el?.offsetHeight ?? 0)); };
    window.addEventListener('mousemove', f, { passive: true });
    return () => window.removeEventListener('mousemove', f);
  }, []);
  // measure what it shows (again when it changes or an image arrives)
  const [probe, setProbe] = useState(0);
  useLayoutEffect(() => { setSize(null); }, [tip.seq, fixedW, fixedH, !!layout]);
  useLayoutEffect(() => {
    if (size || !box.current || (view && !layout)) return;
    if (!view && fixedW === undefined && fixedH === undefined){ const el = box.current; setSize({ w: el.offsetWidth, h: el.offsetHeight }); return; }
    const m = measure(box.current);
    if (fixedW !== undefined && grow?.seq !== tip.seq && m.r > fixedW + 1){ setGrow({ seq: tip.seq, w: Math.ceil(m.r + Math.min(Math.max(m.l, 0), 20)) }); return; }
    // the width: what it shows plus the same margin on both sides (content may sit at the top left or in the middle);
    // the height: what Flex measured, the boxes' content stacked up (a list sized by percentage counts at its
    // content's height, not at the room it was given while being measured)
    const root = box.current.firstElementChild as HTMLElement | null;
    const nat = root ? naturalHeight(root, true) : 0;
    setSize({ w: fixedW ?? Math.ceil(m.r - m.l + 2 * Math.min(m.l, 20)), h: fixedH ?? Math.ceil(nat > 0 ? nat : m.b - m.t + 2 * Math.min(m.t, 20)) });
  });
  useLayoutEffect(() => { if (size && box.current) setAt(place(box.current.offsetWidth, box.current.offsetHeight)); }, [size]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const f = () => { setSize(null); setProbe(x => x + 1); };
    el.addEventListener('load', f, true);
    return () => el.removeEventListener('load', f, true);
  }, []);
  void probe;
  const measuring = !size;
  const w = size?.w ?? fixedW ?? 1000, h = size?.h ?? fixedH ?? 1000;
  const content = view
    ? <FlexView type={view.type} use={view.use} vars={view.vars} params={view.params} style={{ position: 'relative', width: w, height: h }} />
    : tip.content as ReactNode;
  return (
    <div ref={box} style={{ position: 'fixed', left: measuring ? -5000 : at.x, top: measuring ? -5000 : at.y, zIndex: 100000, pointerEvents: 'none', opacity: measuring ? 0 : 1, width: view ? w : undefined, height: view ? h : undefined }}>
      {content}
    </div>
  );
}

// The height a box needs for what it holds, as Flex's measure() worked it out: a VBox stacks its children (with its
// gap and padding), an HBox takes its tallest, a Canvas reaches to its lowest child (one pinned at the bottom adds
// that margin); a child with a size of its own keeps it, one sized from its parent (a percentage, both edges pinned)
// counts at what it holds. Skin pictures don't count.
export function naturalHeight(el: HTMLElement, root = false): number {
  const cs = getComputedStyle(el);
  if (cs.display === 'none') return 0;
  const st = el.style;
  if (!root && st.height.endsWith('px') && !st.height.includes('%')) return el.offsetHeight;
  const kids = (Array.from(el.children) as HTMLElement[]).filter(c => c.dataset?.skin === undefined && getComputedStyle(c).display !== 'none' && getComputedStyle(c).position !== 'fixed');
  if (!kids.length) return root ? 0 : el.offsetHeight;
  const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const flex = cs.display.includes('flex');
  if (flex && cs.flexDirection.startsWith('column')){
    const gap = parseFloat(cs.rowGap) || 0;
    return kids.reduce((a, c) => a + naturalHeight(c), 0) + gap * Math.max(0, kids.length - 1) + pad;
  }
  if (flex) return Math.max(...kids.map(c => naturalHeight(c))) + pad;
  const o = el.getBoundingClientRect();
  let h = 0;
  for (const c of kids){
    const cst = c.style, px = (v: string) => (v.endsWith('px') ? parseFloat(v) : NaN);
    const t = px(cst.top), bt = px(cst.bottom), ch = naturalHeight(c);
    if (cst.top.startsWith('calc')) h = Math.max(h, ch);                       // centred
    else if (!isNaN(t)) h = Math.max(h, t + ch + (isNaN(bt) ? 0 : bt));          // from the top (and pinned at the bottom)
    else if (!isNaN(bt)) h = Math.max(h, ch + bt);                               // from the bottom
    else h = Math.max(h, c.getBoundingClientRect().top - o.top + ch);
  }
  return h + pad;
}

// The extent of what a view shows: its texts (the runs of text, not their boxes), pictures and inputs.
function measure(root: HTMLElement){
  const o = root.getBoundingClientRect();
  let l = Infinity, t = Infinity, r = 0, b = 0;
  const add = (x: DOMRect) => { if (x.width <= 0 && x.height <= 0) return; l = Math.min(l, x.left - o.left); t = Math.min(t, x.top - o.top); r = Math.max(r, x.right - o.left); b = Math.max(b, x.bottom - o.top); };
  const walk = (el: Element) => {
    // (a box's skin picture fills the box whatever its size: it isn't content, and counted it would keep the tooltip
    // at the size it was measured at)
    if ((el as HTMLElement).dataset?.skin !== undefined) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const tag = el.tagName;
    if (tag === 'IMG' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS' || el.getAttribute('role') === 'button'){ add(el.getBoundingClientRect()); return; }
    let kids = 0;
    for (const n of Array.from(el.childNodes)){
      if (n.nodeType === 3 && n.textContent && n.textContent.trim()){ const rg = document.createRange(); rg.selectNodeContents(n); add(rg.getBoundingClientRect()); }
      else if (n.nodeType === 1){ kids++; walk(n as Element); }
    }
    // a leaf with a size of its own and something to show (a background, a border)
    if (!kids && (cs.backgroundImage !== 'none' || (cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0))){ const x = el.getBoundingClientRect(); if (x.width < o.width * 0.9) add(x); }
  };
  for (const c of Array.from(root.children)) walk(c);
  if (l === Infinity) return { l: 0, t: 0, r: 10, b: 10 };
  return { l, t, r, b };
}

export function register(){}
