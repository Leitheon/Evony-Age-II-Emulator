// Draws one of the Flash client's MXML views from its layout, the way Flex laid it out: Canvas children placed by
// x/y/left/right/top/bottom/horizontalCenter/verticalCenter, HBox/VBox stacking with gaps and padding, percent
// sizes, ViewStacks, DataGrids with item renderers... A window's code (its "use" hook) supplies the variables the
// client's own binding expressions read, handles its events, and can change any component by id, as the AS code did.
import React, { createContext, useContext, useMemo, useRef, useState, useEffect, useLayoutEffect, useCallback, memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useLayout, type Layout, type LNode } from './layouts';
import { evaluate } from './expr';
import { msg } from '../../data/client';
import { resolve, short, hex, INHERIT, type Decl, onStyles } from './skin';
import { Img } from './Img';
import { widgets } from './widgets';
import bases from '../../data/bases.json';
import { hasLayout, fullName } from './layouts';
import { skinInfo, skinCss } from './skinart';
import { SkinFill } from './SkinFill';

// The Flex type a class ultimately is (view.ui.BaseWindow -> mx.containers.Canvas).
// Flex's type selectors apply along the class hierarchy (a Canvas gets "Container"'s styles too): the client's
// classes up to the Flex class they extend, then Flex's own parents.
const MX_PARENT: Record<string, string> = {
  Canvas: 'Container', Box: 'Container', HBox: 'Box', VBox: 'Box', Panel: 'Container', TitleWindow: 'Panel', ViewStack: 'Container',
  TabNavigator: 'ViewStack', Accordion: 'Container', Form: 'Container', FormItem: 'Container', Tile: 'Container', Grid: 'Box', GridRow: 'HBox',
  GridItem: 'HBox', ControlBar: 'Box', ApplicationControlBar: 'ControlBar', Application: 'LayoutContainer', LayoutContainer: 'Container',
  DividedBox: 'Box', HDividedBox: 'DividedBox', VDividedBox: 'DividedBox', LinkButton: 'Button', CheckBox: 'Button', RadioButton: 'Button',
  PopUpButton: 'Button', ButtonBarButton: 'Button', Text: 'Label', TextArea: 'ScrollControlBase', List: 'ListBase', ListBase: 'ScrollControlBase',
  DataGrid: 'DataGridBase', DataGridBase: 'ListBase', TileList: 'TileBase', HorizontalList: 'TileBase', TileBase: 'ListBase', ComboBox: 'ComboBase',
  ButtonBar: 'NavBar', NavBar: 'Box', ToggleButtonBar: 'ButtonBar', TabBar: 'ToggleButtonBar', LinkBar: 'NavBar', Image: 'SWFLoader',
  HSlider: 'Slider', VSlider: 'Slider', HScrollBar: 'ScrollBar', VScrollBar: 'ScrollBar',
};
const chains = new Map<string, string[]>();
export function typeChain(type: string): string[] {
  let c = chains.get(type);
  if (!c){
    c = [];
    let t: string | undefined = type;
    for (let i = 0; i < 20 && t; i++){ c.push(t); if (t.startsWith('mx.') || !(t in bases)) break; t = (bases as Record<string, string>)[t]; }
    let s: string | undefined = MX_PARENT[short(c[c.length - 1])];
    while (s){ c.push(s); s = MX_PARENT[s]; }
    chains.set(type, c);
  }
  return c;
}
export function mxBase(type: string): string {
  let t = type; for (let i = 0; i < 20 && t && !t.startsWith('mx.') && !custom.has(t); i++) t = (bases as Record<string, string>)[t];
  return t || 'mx.containers.Canvas';
}

// ---------- the API a window's code gets ----------
export interface FlexApi {
  get(id: string): Record<string, any>;              // a component's current properties (text, selected, dataProvider...)
  set(id: string, patch: Record<string, any>): void;  // change them (re-renders)
  vars: Record<string, any>;                         // the window's variables for bindings (set with setVars)
  setVars(patch: Record<string, any>): void;
  close?: () => void;
  // a nested view's own events (the AS's dispatchEvent(new Event("onChangeClick"))): the parent's handler for them runs
  dispatch(type: string, e?: Partial<FlexEvent>): void;
}
export interface Ctrl {
  vars?: Record<string, any>;
  on?: Record<string, (e: FlexEvent, api: FlexApi) => void>;   // by the AS handler name ("__buttonBar_itemClick") or "id.event"
  slots?: Record<string, ReactNode>;                           // replace a component by id
  uses?: Record<string, UseHook>;                              // code for nested custom views by id
}
export type UseHook = (api: FlexApi, params: any) => Ctrl | void;
export interface FlexEvent { id?: string; type: string; value?: any; index?: number; item?: any; native?: React.SyntheticEvent }

// Code for views by type (renderers, reusable components); windows pass theirs directly.
export const viewCode = new Map<string, UseHook>();
// Hand-written React components for types that draw themselves in code (base classes, custom controls).
export const custom = new Map<string, (p: CustomProps) => ReactNode>();   // (drawn as <Component/>: hooks are allowed)
export interface CustomProps { node: LNode; ctx: Ctx; style: CSSProperties; props: Record<string, any>; children?: ReactNode; decl: Decl }

interface Ctx {
  api: FlexApi; ctrl: Ctrl; vars: Record<string, any>; comp: Record<string, Record<string, any>>;
  bound: Map<string, Record<string, any>>; arrays: Map<string, any[]>; layout: Layout; chain: string[];
  rootHandlers?: Record<string, any>;
}
const FlexCtx = createContext<Ctx | null>(null);
export const useFlexCtx = () => useContext(FlexCtx);

const num = (v: any) => { if (v === undefined || v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
const BOOL_PROPS = new Set(['visible', 'enabled', 'selected', 'includeInLayout', 'editable', 'toggle']);

// ---------- one view ----------
export interface FlexViewProps {
  type: string; use?: UseHook; params?: any; vars?: Record<string, any>; style?: CSSProperties; node?: LNode; onClose?: () => void;
  // a nested view: the events its code dispatches (api.dispatch) and the mouse handlers its node has in the parent
  onEvent?: (type: string, e?: Partial<FlexEvent>) => void; handlers?: Record<string, any>;
}

export const FlexView = memo(function FlexView({ type, use, params, vars: outerVars, style, node, onClose, onEvent, handlers }: FlexViewProps){
  const layout = useLayout(type);
  if (layout === undefined) return <div style={{ ...style, position: 'absolute' }} />;
  if (!layout) return <div style={style} data-missing={type} />;
  return <Guard type={type}><View layout={layout} use={use ?? viewCode.get(type)} params={params} outerVars={outerVars} style={style} node={node} onClose={onClose} onEvent={onEvent} handlers={handlers} /></Guard>;
});

// A view whose code fails is left out (and reported once) instead of taking the whole screen down with it.
class Guard extends React.Component<{ type: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(){ return { failed: true }; }
  componentDidCatch(e: unknown){ console.error(`view ${this.props.type} failed:`, e); }
  render(){ return this.state.failed ? null : this.props.children; }
}

function View({ layout, use, params, outerVars, style, node, onClose, onEvent, handlers }: { layout: Layout; use?: UseHook; params?: any; outerVars?: Record<string, any>; style?: CSSProperties; node?: LNode; onClose?: () => void; onEvent?: FlexViewProps['onEvent']; handlers?: Record<string, any> }){
  if (import.meta.env.DEV){ const r = ((window as any).__renders ??= {}); r[layout.name] = (r[layout.name] ?? 0) + 1; }
  const [comp, setComp] = useState<Record<string, Record<string, any>>>({});
  const [vars, setVarsState] = useState<Record<string, any>>({});
  const [, force] = useState(0);
  useEffect(() => onStyles(() => force(x => x + 1)), []);
  const compRef = useRef(comp), varsRef = useRef(vars);
  const api = useMemo<FlexApi>(() => ({
    get: id => compRef.current[id] ?? {},
    // (the new state is readable at once with get/vars, before the re-render, as Flex properties were)
    set: (id, patch) => { const c = compRef.current, n = { ...c, [id]: { ...c[id], ...patch } }; compRef.current = n; setComp(n); },
    get vars(){ return varsRef.current; },
    setVars: patch => { const n = { ...varsRef.current, ...patch }; varsRef.current = n; setVarsState(n); },
    close: onClose,
    dispatch: (type: string, e?: Partial<FlexEvent>) => eventRef.current?.(type, e),
  }), []);
  api.close = onClose;
  const eventRef = useRef(onEvent); eventRef.current = onEvent;
  const ctrl = (use?.(api, params) as Ctrl) || {};
  const allVars = { ...outerVars, ...vars, ...ctrl.vars };
  // components by id, as bindings see them (their layout properties and current state)
  const nodes = useMemo(() => { const m = new Map<string, LNode>(); const walk = (n: LNode | null) => { if (!n) return; if (n.id) m.set(n.id, n); n.children?.forEach(walk); }; walk(layout.root); return m; }, [layout]);
  const ids = (name: string) => { const n = nodes.get(name); return n ? { ...n.styles, ...n.props, ...compRef.current[name] } : undefined; };
  // bindings -> props by id ("this" for the view itself)
  const bound = new Map<string, Record<string, any>>();
  const arrays = new Map<string, any[]>();
  for (const b of layout.bindings){
    const el = /^(\w+)\[(\d+)\]$/.exec(b.to);
    if (el){
      const v = b.lang !== undefined ? msg(b.lang) : evaluate(b.expr!, allVars, allVars, ids);
      let a = arrays.get(el[1]); if (!a) arrays.set(el[1], a = []); a[Number(el[2])] = v; continue;
    }
    const dot = b.to.indexOf('.'); if (dot < 0) continue;
    const id = b.to.slice(0, dot).replace(/^this$/, '#self'), prop = b.to.slice(dot + 1);
    if (prop.includes('.')) continue;
    let v = b.lang !== undefined ? msg(b.lang) : evaluate(b.expr!, allVars, allVars, ids);
    // (Flex coerces a binding into the property's type: an undefined Boolean is false)
    if ((v === undefined || v === null) && BOOL_PROPS.has(prop)) v = false;
    if (v === undefined) continue;
    let m = bound.get(id); if (!m) bound.set(id, m = {}); m[prop] = v;
  }
  const ctx: Ctx = { api, ctrl, vars: allVars, comp, bound, arrays, layout, chain: [layout.name], rootHandlers: handlers };
  const selfProps = { ...layout.self.props, ...(node?.props ?? {}), ...bound.get('#self'), ...comp['#self'] };
  const selfStyles = { ...layout.self.styles, ...(node?.styles ?? {}) };
  // The view's own box: its base type (Canvas, HBox, Label...), unless a hand-written component draws that base
  // (the nearest class in its inheritance with a hand-written component wins: ShopWin -> BaseFunctionWindowEx)
  const lbase = layout.base ?? layout.root?.type ?? 'mx.containers.Canvas';
  const baseType = [...(((layout as any).chain as string[] | undefined) ?? []).slice(1), ...typeChain(lbase)].find(t => custom.has(t)) ?? lbase;
  const root: LNode = { type: custom.has(baseType) ? baseType : mxBase(baseType),
    props: { ...layout.root?.props, ...selfProps }, styles: { ...layout.root?.styles, ...selfStyles }, children: layout.root?.children ?? [],
    // the MXML root's own events (a renderer's click="..."), handled by this view's code
    events: { ...layout.root?.events, ...layout.self.events } };
  // a size the view's own code sets (this.height = 218) replaces the one its parent gave it, unless the parent pins
  // both edges
  const own = { ...bound.get('#self'), ...comp['#self'] }, ow = num(own.width), oh = num(own.height);
  let outer = style;
  if (outer && ow !== undefined && outer.width !== undefined && !(outer.left !== undefined && outer.right !== undefined)) outer = { ...outer, width: ow };
  if (outer && oh !== undefined && outer.height !== undefined && !(outer.top !== undefined && outer.bottom !== undefined)) outer = { ...outer, height: oh };
  return <FlexCtx.Provider value={ctx}>{renderNode(root, 'absolute', ctx, outer, true)}</FlexCtx.Provider>;
}

// ---------- layout ----------
type Kind = 'absolute' | 'hbox' | 'vbox' | 'tile' | 'flow' | 'grid' | 'cell';

const CONTAINERS: Record<string, Kind> = {
  Canvas: 'absolute', Application: 'absolute', Panel: 'vbox', TitleWindow: 'vbox', Box: 'vbox', VBox: 'vbox', HBox: 'hbox', ViewStack: 'absolute',
  Tile: 'tile', Grid: 'grid', GridRow: 'hbox', GridItem: 'hbox', Form: 'vbox', FormItem: 'hbox', ControlBar: 'hbox', ApplicationControlBar: 'hbox', HDividedBox: 'hbox', VDividedBox: 'vbox', UIComponent: 'absolute',
};

// CSS round() (Chrome and Edge 125+, Firefox 118+): centred boxes snap to whole pixels as in Flex
const ROUND_OK = typeof CSS !== 'undefined' && CSS.supports?.('left', 'round(calc(50% + 1px), 1px)');

// Where a child goes in its parent, and its size.
function placement(p: Record<string, any>, kind: Kind): CSSProperties {
  const s: CSSProperties = {};
  const w = num(p.width), h = num(p.height), pw = num(p.percentWidth), ph = num(p.percentHeight);
  // a GridItem in its Grid's cell: the column is as wide as its widest item and the row as tall as its tallest
  // (Grid's own sizing; the items' percentages only fill the cell), spanning colSpan columns and rowSpan rows
  if (kind === 'cell'){
    s.position = 'relative'; s.minWidth = 0;
    if (w !== undefined) s.width = w;
    if (h !== undefined) s.height = h;
    if (num(p.colSpan)! > 1) s.gridColumn = `span ${num(p.colSpan)}`;
    if (num(p.rowSpan)! > 1) s.gridRow = `span ${num(p.rowSpan)}`;
    return s;
  }
  if (kind === 'absolute'){
    s.position = 'absolute';
    const l = num(p.left), r = num(p.right), t = num(p.top), b = num(p.bottom), x = num(p.x), y = num(p.y), hc = num(p.horizontalCenter), vc = num(p.verticalCenter);
    let tx = '', ty = '';
    // (centred: Flex rounds the position to whole pixels, (parent - size) / 2 + offset; a skin drawn at half a pixel
    // shows its 9-slice joins as faint lines, so with a known size we round too)
    const cw = ROUND_OK && w !== undefined && !(l !== undefined && r !== undefined) ? w : undefined, ch = ROUND_OK && h !== undefined && !(t !== undefined && b !== undefined) ? h : undefined;
    if (l !== undefined) s.left = l; else if (hc !== undefined){ if (cw !== undefined) s.left = `round(calc(50% + ${hc - cw / 2}px), 1px)`; else { s.left = `calc(50% + ${hc}px)`; tx = '-50%'; } } else if (r === undefined) s.left = x ?? 0;
    if (r !== undefined) s.right = r;
    if (t !== undefined) s.top = t; else if (vc !== undefined){ if (ch !== undefined) s.top = `round(calc(50% + ${vc - ch / 2}px), 1px)`; else { s.top = `calc(50% + ${vc}px)`; ty = '-50%'; } } else if (b === undefined) s.top = y ?? 0;
    if (b !== undefined) s.bottom = b;
    if (tx || ty) s.transform = `translate(${tx || 0}, ${ty || 0})`;
    // (Flex: left and right together set the width, top and bottom the height; an explicit size gives way)
    // (CanvasLayout: a percentage size is cut back so the child ends at the container's edge)
    const pct = (pc: number, at: number | undefined) => (at ? `min(${pc}%, calc(100% - ${at}px))` : `${pc}%`);
    const atX = l ?? (hc === undefined && r === undefined ? x ?? 0 : undefined), atY = t ?? (vc === undefined && b === undefined ? y ?? 0 : undefined);
    if (l !== undefined && r !== undefined){} else if (w !== undefined) s.width = w; else if (pw !== undefined) s.width = pct(pw, atX);
    if (t !== undefined && b !== undefined){} else if (h !== undefined) s.height = h; else if (ph !== undefined) s.height = pct(ph, atY);
  } else {
    s.position = 'relative'; s.flexShrink = 0;
    const main = kind === 'hbox' ? 'w' : 'h';
    if (w !== undefined) s.width = w; else if (pw !== undefined){ if (main === 'w'){ s.flexGrow = pw; s.flexBasis = 0; s.minWidth = 0; } else s.width = `${pw}%`; }
    if (h !== undefined) s.height = h; else if (ph !== undefined){
      if (main === 'h'){ s.flexGrow = ph; s.flexBasis = 0; s.minHeight = 0; }
      // (all of an HBox's height: as tall as the row, which a CSS percentage of a row sized by its content isn't, so
      // the VRule between a battle report's two sides runs their full height)
      else if (ph >= 100) s.alignSelf = 'stretch';
      else s.height = `${ph}%`;
    }
  }
  if (num(p.minWidth) !== undefined) s.minWidth = num(p.minWidth);
  if (num(p.minHeight) !== undefined) s.minHeight = num(p.minHeight);
  if (num(p.maxWidth) !== undefined) s.maxWidth = num(p.maxWidth);
  if (num(p.maxHeight) !== undefined) s.maxHeight = num(p.maxHeight);
  return s;
}

// A box's children, with what a slot (a display: contents wrapper) holds in its place.
const boxKids = (el: HTMLElement) => Array.from(el.children).flatMap(c => ((c as HTMLElement).dataset.slot !== undefined ? Array.from(c.children) : [c])) as HTMLElement[];
function AutoBox({ v, title, style, handlers, autoW, autoH, children }: { v: string; title?: string; style: CSSProperties; handlers: Record<string, any>; autoW: boolean; autoH: boolean; children: ReactNode }){
  const ref = useRef<HTMLDivElement>(null), growth = useRef<number[]>([]);
  const [size, setSize] = useState<{ w?: number; h?: number }>({});
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => {
      // (a safety stop for a box and a child that keep growing each other: more than 40 growths in two seconds; a
      // box measured often but growing rarely, like a menu badge that shows up minutes into the game, is never cut off)
      const now = performance.now(); growth.current = growth.current.filter(t => now - t < 2000);
      if (growth.current.length > 40) return;
      let w = 0, h = 0;
      for (const c of boxKids(el)){
        if (c.dataset.skin !== undefined || c.style.display === 'none') continue;
        // as CanvasLayout.measureContentArea: a child sized from this box (a percentage, or both edges pinned) counts
        // at its minimum size (a label's is its text), one pinned to the right edge at its size plus that margin
        const st = c.style, px = (v: string) => (v.endsWith('px') ? parseFloat(v) : NaN);
        const minW = c.children.length ? (parseFloat(st.minWidth) || 0) : c.scrollWidth, minH = c.children.length ? (parseFloat(st.minHeight) || 0) : c.scrollHeight;
        const l = px(st.left), r = px(st.right), t = px(st.top), b = px(st.bottom);
        // (a box pinned to both edges counts at what its own content needs: Flex's measuredMinWidth/Height of a VBox
        // is its children's; the experience item picker's list is such a box in a Canvas with no height)
        const pinW = c.children.length ? Math.max(minW, c.scrollWidth) : minW, pinH = c.children.length ? Math.max(minH, c.scrollHeight) : minH;
        if (st.left.startsWith('calc')) w = Math.max(w, c.offsetWidth);
        else if (!isNaN(l) && !isNaN(r)) w = Math.max(w, l + pinW + r);
        else if (st.width.includes('%')) w = Math.max(w, (isNaN(l) ? 0 : l) + minW);
        else if (isNaN(l) && !isNaN(r)) w = Math.max(w, c.offsetWidth + r);
        else w = Math.max(w, c.offsetLeft + c.offsetWidth);
        if (st.top.startsWith('calc')) h = Math.max(h, c.offsetHeight);
        else if (!isNaN(t) && !isNaN(b)) h = Math.max(h, t + pinH + b);
        else if (st.height.includes('%')) h = Math.max(h, (isNaN(t) ? 0 : t) + minH);
        else if (isNaN(t) && !isNaN(b)) h = Math.max(h, c.offsetHeight + b);
        else h = Math.max(h, c.offsetTop + c.offsetHeight);
      }
      // (it only grows: a child sized from this box would otherwise make the two chase each other)
      setSize(s => { if (w <= (s.w ?? 0) && h <= (s.h ?? 0)) return s; growth.current.push(now); return { w: Math.max(w, s.w ?? 0), h: Math.max(h, s.h ?? 0) }; });
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const c of boxKids(el)) ro.observe(c);
    // A child pinned to both edges keeps this box's size, so it never resizes as its own content comes in: watch that
    // content instead (what is added to it, and the size of each part of it).
    const pinned = boxKids(el).filter(c => c.children.length && ((c.style.top !== '' && c.style.bottom !== '') || (c.style.left !== '' && c.style.right !== '')));
    let mo: MutationObserver | null = null;
    if (pinned.length){
      const watch = () => { for (const c of pinned) for (const g of boxKids(c)) { ro.observe(g); for (const gg of boxKids(g)) ro.observe(gg); } };
      watch();
      mo = new MutationObserver(() => { watch(); measure(); });
      for (const c of pinned) mo.observe(c, { childList: true, subtree: true });
    }
    return () => { ro.disconnect(); mo?.disconnect(); };
  });
  return <div ref={ref} data-v={v} title={title} style={{ ...style, ...(autoW && size.w !== undefined ? { width: size.w } : null), ...(autoH && size.h !== undefined ? { height: size.h } : null) }} {...handlers}>{children}</div>;
}

function rootSize(p: Record<string, any>, outer?: CSSProperties): CSSProperties {
  const s: CSSProperties = {}, o = outer ?? {};
  const w = num(p.width), h = num(p.height), pw = num(p.percentWidth), ph = num(p.percentHeight);
  if (o.width === undefined && !(o.left !== undefined && o.right !== undefined)){ if (w !== undefined) s.width = w; else if (pw !== undefined) s.width = `${pw}%`; }
  if (o.height === undefined && !(o.top !== undefined && o.bottom !== undefined)){ if (h !== undefined) s.height = h; else if (ph !== undefined) s.height = `${ph}%`; }
  for (const k of ['minWidth', 'minHeight', 'maxWidth', 'maxHeight'] as const) if (num(p[k]) !== undefined) (s as any)[k] = num(p[k]);
  return s;
}

// The box itself: background, border, padding, gaps, text styles.
// Flash filters as CSS: a GlowFilter round text is a ring of text shadows (strength makes it denser), on anything else a
// drop-shadow filter; a DropShadowFilter is an offset shadow. Inner glows and knockouts are left out.
export function flashFilters(filters: unknown, text: boolean): CSSProperties {
  if (!Array.isArray(filters) || !filters.length) return {};
  const shadows: string[] = [], drops: string[] = [];
  for (const f of filters as any[]){
    if (!f || f.inner || f.knockout) continue;
    const c = hexColor(Number(f.color ?? 0), Math.max(0, Math.min(1, Number(f.alpha ?? 1))));
    const blur = Math.max(0, (Number(f.blurX ?? 6) + Number(f.blurY ?? 6)) / 4);
    if (f.$type === 'GlowFilter'){
      const n = Math.max(1, Math.min(6, Math.round(Number(f.strength ?? 2))));
      if (text) for (let i = 0; i < n; i++) shadows.push(`0 0 ${blur.toFixed(1)}px ${c}`);
      else for (let i = 0; i < Math.min(n, 3); i++) drops.push(`drop-shadow(0 0 ${blur.toFixed(1)}px ${c})`);
    } else if (f.$type === 'DropShadowFilter'){
      const a = (Number(f.angle ?? 45) * Math.PI) / 180, d = Number(f.distance ?? 4);
      const x = (Math.cos(a) * d).toFixed(1), y = (Math.sin(a) * d).toFixed(1);
      if (text) shadows.push(`${x}px ${y}px ${blur.toFixed(1)}px ${c}`); else drops.push(`drop-shadow(${x}px ${y}px ${blur.toFixed(1)}px ${c})`);
    }
  }
  return { ...(shadows.length ? { textShadow: shadows.join(', ') } : {}), ...(drops.length ? { filter: drops.join(' ') } : {}) };
}
const TEXT_TYPES = new Set(['Label', 'Text', 'LinkButton', 'TextArea', 'TextInput', 'Button', 'CheckBox', 'RadioButton']);
const hexColor = (n: number, a: number) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;

function look(d: Decl, kind: Kind | null, p: Record<string, any>): CSSProperties {
  const s: CSSProperties = {};
  if (d.color !== undefined) s.color = hex(d.color);
  if (d.fontFamily) s.fontFamily = String(d.fontFamily).includes(',') ? d.fontFamily : `${d.fontFamily}, Tahoma, Arial, sans-serif`;
  if (d.fontSize !== undefined) s.fontSize = Number(d.fontSize);
  if (d.fontWeight) s.fontWeight = d.fontWeight;
  if (d.fontStyle) s.fontStyle = d.fontStyle;
  if (d.textDecoration) s.textDecoration = d.textDecoration;
  if (d.textAlign) s.textAlign = d.textAlign;
  if (d.letterSpacing !== undefined) s.letterSpacing = Number(d.letterSpacing);
  // (only containers draw a background and border here: Flex's labels and images have none, and the controls
  // that do, like TextInput, draw their own)
  if (kind && d.backgroundColor !== undefined && d.backgroundColor !== null && d.backgroundColor !== '') s.backgroundColor = hex(d.backgroundColor, d.backgroundAlpha !== undefined ? Number(d.backgroundAlpha) : 1);
  if (kind && (d.borderStyle === 'solid' || d.borderStyle === 'inset' || d.borderStyle === 'outset')){
    s.border = `${num(d.borderThickness) ?? 1}px solid ${hex(d.borderColor ?? 0xb7babc)}`;
    s.boxSizing = 'border-box';
  }
  if (d.cornerRadius !== undefined) s.borderRadius = Number(d.cornerRadius);
  if (kind){
    const pl = num(d.paddingLeft), pr = num(d.paddingRight), pt = num(d.paddingTop), pb = num(d.paddingBottom);
    if (pl || pr || pt || pb){ s.paddingLeft = pl; s.paddingRight = pr; s.paddingTop = pt; s.paddingBottom = pb; s.boxSizing = 'border-box'; }
  }
  if (p.alpha !== undefined) s.opacity = Number(p.alpha);
  if (d.dropShadowEnabled) s.boxShadow = '2px 2px 4px rgba(0,0,0,.5)';
  return s;
}

function boxStyle(kind: Kind, d: Decl, p: Record<string, any>): CSSProperties {
  const s: CSSProperties = {};
  if (kind === 'hbox' || kind === 'vbox'){
    s.display = 'flex'; s.flexDirection = kind === 'hbox' ? 'row' : 'column';
    const gap = kind === 'hbox' ? num(d.horizontalGap ?? p.horizontalGap) ?? 8 : num(d.verticalGap ?? p.verticalGap) ?? 6;
    s.gap = gap;
    const ha = d.horizontalAlign ?? p.horizontalAlign, va = d.verticalAlign ?? p.verticalAlign;
    const ax = (a: string) => (a === 'center' || a === 'middle' ? 'center' : a === 'right' || a === 'bottom' ? 'flex-end' : 'flex-start');
    if (kind === 'hbox'){ s.justifyContent = ax(ha ?? 'left'); s.alignItems = ax(va ?? 'top'); }
    else { s.justifyContent = ax(va ?? 'top'); s.alignItems = ax(ha ?? 'left'); }
  } else if (kind === 'grid'){
    // (a Grid: its GridRows' items in columns; the column count comes from NodeView)
    s.display = 'grid'; s.rowGap = num(d.verticalGap ?? p.verticalGap) ?? 6; s.columnGap = num(d.horizontalGap ?? p.horizontalGap) ?? 8;
    s.alignContent = 'start'; s.justifyContent = 'start';
  } else if (kind === 'tile'){
    s.display = 'flex'; s.flexWrap = 'wrap';
    s.rowGap = num(d.verticalGap ?? p.verticalGap) ?? 6; s.columnGap = num(d.horizontalGap ?? p.horizontalGap) ?? 8;
    s.alignContent = 'flex-start';
  }
  const hs = p.horizontalScrollPolicy, vs = p.verticalScrollPolicy;
  // a policy the layout sets is followed (auto: a scroll bar when the content doesn't fit); with none, a Canvas or Box
  // lets its content show past its edges (ours can come out a pixel or two bigger than Flex's, and a scroll bar
  // for that would be worse than Flex's clipping)
  // (a Tile is a grid of items that scrolls when there are more than fit, as in My Items: it keeps Flex's auto)
  const dflt = (kind === 'absolute' || kind === 'vbox' || kind === 'hbox' || kind === 'grid') ? 'visible' : 'auto';
  const pol = (v: unknown) => v === 'on' ? 'scroll' : v === 'off' ? 'hidden' : v === 'auto' ? 'auto' : undefined;
  // when the layout sets one direction only, the other has Flex's default, auto (a Barracks' training queue scrolls
  // down though it never scrolls sideways); CSS couldn't show content past the edge that way anyway
  const other = (v: unknown) => v ? 'auto' : dflt;
  s.overflowX = pol(hs) ?? other(vs);
  s.overflowY = pol(vs) ?? other(hs);
  return s;
}

// The inherited text styles a container passes to its children.
function inherited(d: Decl){ const o: Decl = {}; for (const k of INHERIT) if (d[k] !== undefined) o[k] = d[k]; return o; }
const InheritCtx = createContext<Decl>({});

// ---------- one node ----------
export function renderNode(n: LNode, parent: Kind, ctx: Ctx, extraStyle?: CSSProperties, isRoot = false, key?: React.Key): ReactNode {
  return <NodeView key={key ?? n.id} n={n} parent={parent} ctx={ctx} extraStyle={extraStyle} isRoot={isRoot} />;
}

function NodeView({ n: n0, parent, ctx, extraStyle, isRoot }: { n: LNode; parent: Kind; ctx: Ctx; extraStyle?: CSSProperties; isRoot: boolean }): ReactNode {
  const inh = useContext(InheritCtx);
  const n = n0.type.includes('.') || !hasLayout(fullName(n0.type)) ? n0 : { ...n0, type: fullName(n0.type) };
  const id = n.id;
  // (a slot is drawn by the view's own code, so it takes the mouse even inside a container that lets clicks through:
  // pointer-events is inherited, and a display: contents box passes it on without a box of its own)
  if (id && ctx.ctrl.slots && id in ctx.ctrl.slots) return <div data-slot="" style={{ display: 'contents', pointerEvents: 'auto' }}>{ctx.ctrl.slots[id]}</div>;
  const props: Record<string, any> = { ...n.styles, ...n.props, ...(id ? ctx.bound.get(id) : undefined), ...(id ? ctx.comp[id] : undefined) };
  // a static list from the layout ("_MailWin_Array1"), filled in by its bindings
  const dp = props.dataProvider;
  if (dp && typeof dp === 'object' && !Array.isArray(dp) && dp.$array){
    const a = dp.$array.slice(), b = dp.$id ? ctx.arrays.get(dp.$id) : undefined;
    if (b) b.forEach((v, i) => { a[i] = v; });
    props.dataProvider = a.map((x: any) => (x && typeof x === 'object' && x.$lang !== undefined ? msg(x.$lang) : x));
  }
  if (props.visible === false && props.includeInLayout === false) return null;
  if (props.visible === false && parent === 'absolute') return null;
  const t = short(n.type);
  const decl = resolve(typeChain(n.type), props.styleName, { ...n.styles, ...pickStyles(props) }, inh);
  // a GridRow lays nothing out itself: its items go straight into the Grid's columns
  if (t === 'GridRow' && parent === 'grid') return <InheritCtx.Provider value={{ ...inh, ...inherited(decl) }}>{kids(n, 'cell', ctx)}</InheritCtx.Provider>;
  // a view's root gets its own size (from its MXML) where the parent's placement doesn't give one
  const place = isRoot ? rootSize(props, extraStyle) : placement(props, parent);
  // Label.measure: a Label's measured minimum width is its whole text, so in a row a percentage-wide Label is never
  // narrower than its text (Flex.flexChildrenProportionally shares out only what is left): the item tooltip's name at
  // 50% next to its price at 100% shows whole
  if (parent === 'hbox' && num(props.percentWidth) !== undefined && num(props.minWidth) === undefined && (t === 'Label' || short(mxBase(n.type)) === 'Label')) place.minWidth = 'max-content';
  const fire = (type: string, e: Partial<FlexEvent> = {}) => {
    const h = n.events?.[type];
    const fn = (h && ctx.ctrl.on?.[h]) || (id && ctx.ctrl.on?.[`${id}.${type}`]);
    if (fn) fn({ id, type, ...e }, ctx.api);
    return !!fn;
  };
  // (a background and border only for Flex containers: a plain UIComponent like EvonyImage draws neither)
  const isBox = typeChain(n.type).some(x => short(x) === 'Container');
  const base: CSSProperties = { ...place, ...look(decl, isBox ? CONTAINERS[t] ?? CONTAINERS[short(mxBase(n.type))] ?? 'absolute' : null, props), ...extraStyle };
  // the component's filters (a GlowFilter round a label's letters...)
  if (props.filters) Object.assign(base, flashFilters(props.filters, TEXT_TYPES.has(t)));
  if (props.visible === false) base.visibility = 'hidden';
  // Flash only hits what's drawn: controls and pictures take the mouse, an empty part of a container (no background,
  // border or scroll bars) lets it through to what's under it (the city behind MainWin's full-screen canvases)
  base.pointerEvents = props.mouseEnabled === false && props.mouseChildren === false ? 'none' : 'auto';
  const title = props.toolTip ? String(props.toolTip) : undefined;
  const handlers: Record<string, any> = {};
  if (n.events){
    // (a click nobody handles goes on up to the parent, as in Flash: a city logo's row hears it)
    if (n.events.click && !['Button', 'LinkButton', 'CheckBox', 'RadioButton'].includes(t)) handlers.onClick = (e: React.MouseEvent) => { if (fire('click', { native: e })) e.stopPropagation(); };
    if (n.events.mouseOver) handlers.onMouseEnter = (e: React.MouseEvent) => fire('mouseOver', { native: e });
    if (n.events.mouseOut) handlers.onMouseLeave = (e: React.MouseEvent) => fire('mouseOut', { native: e });
    if (n.events.doubleClick) handlers.onDoubleClick = (e: React.MouseEvent) => fire('doubleClick', { native: e });
    if (n.events.mouseDown) handlers.onMouseDown = (e: React.MouseEvent) => fire('mouseDown', { native: e });
    if (n.events.mouseUp) handlers.onMouseUp = (e: React.MouseEvent) => fire('mouseUp', { native: e });
    if (n.events.rollOver && !handlers.onMouseEnter) handlers.onMouseEnter = (e: React.MouseEvent) => fire('rollOver', { native: e });
    if (n.events.rollOut && !handlers.onMouseLeave) handlers.onMouseLeave = (e: React.MouseEvent) => fire('rollOut', { native: e });
  }
  if (isRoot && ctx.rootHandlers) for (const [k, f] of Object.entries(ctx.rootHandlers)){ const mine = handlers[k]; handlers[k] = mine ? (e: any) => { mine(e); f(e); } : f; }

  // a type with its own React component (base classes, custom controls)
  const C = custom.get(n.type);
  if (C) return <InheritCtx.Provider value={{ ...inh, ...inherited(decl) }}><C node={{ ...n, props }} ctx={ctx} style={base} props={props} decl={decl}>{kids(n, CONTAINERS[t] ?? 'absolute', ctx)}</C></InheritCtx.Provider>;

  // a container
  const kind = CONTAINERS[t];
  if (kind){
    let children: ReactNode;
    if (t === 'ViewStack'){
      const sel = num(props.selectedIndex) ?? 0, selChild = props.selectedChild;
      const list = n.children ?? [];
      const i = selChild ? Math.max(0, list.findIndex(c => c.id === selChild)) : sel;
      // (ViewStack.updateDisplayList: the child fills the stack, but no wider or taller than its own explicit size)
      const cp = list[i]?.props ?? {}, ew = num(cp.width) !== undefined && num(cp.percentWidth) === undefined, eh = num(cp.height) !== undefined && num(cp.percentHeight) === undefined;
      children = list[i] ? renderNode({ ...list[i], props: { ...cp, x: undefined, y: undefined, left: 0, top: 0, right: ew ? undefined : 0, bottom: eh ? undefined : 0, percentWidth: undefined, percentHeight: undefined } }, 'absolute', ctx, ew || eh ? { maxWidth: '100%', maxHeight: '100%' } : undefined, false, i) : null;
    } else if (t === 'FormItem'){
      const dir: Kind = props.direction === 'horizontal' ? 'hbox' : 'vbox';
      children = <>
        {props.label !== undefined && <div style={{ flex: 'none', textAlign: decl.labelAlign ?? 'right', paddingRight: num(decl.indicatorGap) ?? 14, minWidth: num(decl.labelWidth), fontWeight: decl.labelStyleName ? undefined : 'bold' }}>{String(props.label)}</div>}
        <div style={{ display: 'flex', flexDirection: dir === 'hbox' ? 'row' : 'column', gap: num(dir === 'hbox' ? decl.horizontalGap : decl.verticalGap) ?? 6, flex: '1 1 auto', minWidth: 0 }}>{kids(n, dir, ctx)}</div>
      </>;
    } else children = kids(n, kind, ctx);
    const panel = t === 'Panel' || t === 'TitleWindow';
    // the container's skin: its border skin (9-slice) and background picture, drawn under the children
    const bskin = skinInfo(decl.borderSkin), bimg = decl.backgroundImage ? skinInfo(typeof decl.backgroundImage === 'string' ? { $skin: decl.backgroundImage } : decl.backgroundImage) : null;
    const boxSt = hitStyle({ ...base, ...boxStyle(kind, decl, props) }, decl);
    if (kind === 'grid'){
      const cols = Math.max(1, ...(n.children ?? []).map(r => (r.children ?? []).reduce((a, c) => a + Math.max(1, num(c.props?.colSpan) ?? 1), 0)));
      boxSt.gridTemplateColumns = `repeat(${cols}, auto)`;
    }
    if ((bskin || bimg) && !boxSt.position) boxSt.position = 'relative';
    // a Canvas with no size of its own grows to hold its children, as Flex measured it
    const autoW = kind === 'absolute' && boxSt.width === undefined && !(boxSt.left !== undefined && boxSt.right !== undefined) && boxSt.flexGrow === undefined;
    const autoH = kind === 'absolute' && boxSt.height === undefined && !(boxSt.top !== undefined && boxSt.bottom !== undefined) && boxSt.flexGrow === undefined;
    const inner = <>
      {bskin && <SkinFill img={bskin} />}
      {bimg && (bimg.grid ? <SkinFill img={bimg} /> : <div data-skin="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...skinCss(bimg, decl.backgroundSize === '100%'), ...bgPlace(decl) }} />)}
      {panel && props.title !== undefined && <div style={{ fontWeight: 'bold', padding: '4px 8px' }}>{String(props.title)}</div>}
      {children}
    </>;
    return (
      <InheritCtx.Provider value={{ ...inh, ...inherited(decl) }}>
        {autoW || autoH
          ? <AutoBox v={id || t} title={title} style={boxSt} handlers={handlers} autoW={autoW} autoH={autoH}>{inner}</AutoBox>
          : <div data-v={id || t} title={title} style={boxSt} {...handlers}>{inner}</div>}
      </InheritCtx.Provider>
    );
  }
  // a control
  const W = widgets[t];
  if (W) return <InheritCtx.Provider value={{ ...inh, ...inherited(decl) }}><W n={n} props={props} decl={decl} style={base} fire={fire} ctx={ctx} title={title} handlers={handlers} /></InheritCtx.Provider>;
  // a class with no layout of its own: drawn as the Flex type it extends
  if (n.type.includes('.') && !n.type.startsWith('mx.') && !hasLayout(n.type)){
    const b = mxBase(n.type);
    if (b !== n.type) return <NodeView n={{ ...n, type: b }} parent={parent} ctx={ctx} extraStyle={extraStyle} isRoot={isRoot} />;
  }
  // another of the client's views: drawn from its own layout, with its own code
  if (n.type.includes('.') && !n.type.startsWith('mx.') && !n.type.startsWith('flash.')){
    const sub = id ? ctx.ctrl.uses?.[id] : undefined;
    return (
      <InheritCtx.Provider value={{ ...inh, ...inherited(decl) }}>
        <FlexView type={n.type} use={sub} node={{ ...n, props }} style={base} params={props} onEvent={fire} handlers={handlers} />
      </InheritCtx.Provider>
    );
  }
  return <div data-v={id || t} data-unknown={n.type} title={title} style={{ ...base, pointerEvents: 'none' }} {...handlers} />;
}
// Where a container's background picture goes: Flex's own border (HaloBorder) centres it once (or stretches it with
// backgroundSize 100%); Degrafa's CSSSkin, which the skin uses for some boxes (the city list's empty slots), follows
// backgroundRepeat and backgroundPosition as CSS does.
function bgPlace(d: Decl): CSSProperties {
  const degrafa = String(d.borderSkin?.$ref ?? d.borderSkin ?? '').includes('degrafa');
  if (!degrafa) return { backgroundPosition: 'center' };
  const pos = String(d.backgroundPosition ?? 'top left');
  return { backgroundRepeat: String(d.backgroundRepeat ?? 'repeat'), backgroundPosition: pos === 'top' ? 'top center' : pos === 'bottom' ? 'bottom center' : pos };
}
function hitStyle(st: CSSProperties, d: Decl): CSSProperties {
  if (st.pointerEvents === 'none') return st;
  // (Flex's own HaloBorder draws nothing without a background or border style)
  const skin = d.borderSkin && !String(d.borderSkin?.$ref ?? d.borderSkin).startsWith('mx.');
  const drawn = st.backgroundColor !== undefined || st.border !== undefined || d.backgroundImage || skin
    || st.overflowX === 'auto' || st.overflowX === 'scroll' || st.overflowY === 'auto' || st.overflowY === 'scroll';
  return drawn ? st : { ...st, pointerEvents: 'none' };
}

function kids(n: LNode, kind: Kind, ctx: Ctx): ReactNode {
  return (n.children ?? []).map((c, i) => renderNode(c, kind, ctx, undefined, false, c.id ?? i));
}

// Props that are really styles in MXML (set as attributes: fontSize="12" color="0xffffff").
const STYLE_KEYS = new Set(['color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'textAlign', 'textDecoration', 'backgroundColor', 'backgroundAlpha', 'borderStyle', 'borderColor', 'borderThickness', 'cornerRadius',
  'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom', 'horizontalGap', 'verticalGap', 'horizontalAlign', 'verticalAlign', 'letterSpacing', 'disabledColor', 'rollOverColor', 'selectionColor', 'themeColor', 'fillColors', 'dropShadowEnabled', 'leading']);
function pickStyles(p: Record<string, any>){ const o: Decl = {}; for (const k in p) if (STYLE_KEYS.has(k)) o[k] = p[k]; return o; }

export { Img };
