// Shared helpers for porting the client's small widgets and popups (task "common"), usable by every view:
//   fireOf(node, ctx)       a component's events as the parent's code handles them (the AS dispatchEvent to a listener)
//   fnOf(v, ctx)            a function property: a function, or {$ref: "name"} (MXML onDataChange="{onChange}")
//                           resolved from the parent's vars or handlers
//   nested(type, hook)      draws one of the client's views as a child of another, with its own code, and lets that
//                           code dispatch the events the parent's layout listens to (params.$fire("onChangeClick")),
//                           and handle its own root's mouse events (params.$self.onClick = ...)
//   <Nested type params/>   the same, for code that draws such a view itself (a bar per building, an item per row)
//   openPopup(type, use)    PopUpManager.addPopUp(win, parent, modal) + centerPopUp, sized from the view's layout
//   labelOf(cp, text)       draws a Label subclass (ColorLabel, FieldPositionLabel...) with the text its setter made
//   mouse()                 where the mouse is now (for tooltips that follow it)
import { useRef, useEffect } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { FlexView, custom, viewCode, useFlexCtx, type UseHook, type CustomProps, type FlexEvent, type FlexApi } from '../../ui/flex/FlexView';
import { useLayout, loadLayout, type LNode, type Layout } from '../../ui/flex/layouts';
import { widgets } from '../../ui/flex/widgets';
import { addPopup } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { OK } from '../../net/cmd';

// ---------- events ----------
export type Fire = (type: string, e?: Partial<FlexEvent>) => void;
export function fireOf(node: LNode | undefined, ctx: any): Fire {
  return (type, e = {}) => {
    if (!node || !ctx) return;
    const h = node.events?.[type];
    const fn = (h && ctx.ctrl?.on?.[h]) || (node.id && ctx.ctrl?.on?.[`${node.id}.${type}`]);
    if (fn) fn({ id: node.id, type, ...e }, ctx.api);
  };
}
// DOM handlers for a non-button component's layout events (as FlexView's NodeView makes them)
export function handlersOf(node: LNode | undefined, fire: Fire): Record<string, any> {
  const h: Record<string, any> = {}, ev = node?.events;
  if (!ev) return h;
  if (ev.click) h.onClick = (e: React.MouseEvent) => { e.stopPropagation(); fire('click', { native: e }); };
  if (ev.mouseOver || ev.rollOver) h.onMouseEnter = (e: React.MouseEvent) => { fire('mouseOver', { native: e }); fire('rollOver', { native: e }); };
  if (ev.mouseOut || ev.rollOut) h.onMouseLeave = (e: React.MouseEvent) => { fire('mouseOut', { native: e }); fire('rollOut', { native: e }); };
  if (ev.doubleClick) h.onDoubleClick = (e: React.MouseEvent) => fire('doubleClick', { native: e });
  return h;
}
// A function-valued property: the function itself, or an MXML reference to one of the parent's functions.
export function fnOf(v: any, ctx?: any): ((...a: any[]) => any) | undefined {
  if (typeof v === 'function') return v;
  if (v && typeof v === 'object' && typeof v.$ref === 'string'){
    const name = v.$ref, f = ctx?.vars?.[name] ?? ctx?.ctrl?.vars?.[name] ?? ctx?.ctrl?.on?.[name];
    return typeof f === 'function' ? f : undefined;
  }
  return undefined;
}

// ---------- nested views ----------
// The root's own mouse events (the AS added listeners to `this`): the view's code puts its handlers here.
export interface SelfEvents { onClick?: (e: React.MouseEvent) => void; onMouseEnter?: (e: React.MouseEvent) => void; onMouseLeave?: (e: React.MouseEvent) => void }
export interface NestedParams { $fire?: Fire; $self?: SelfEvents; [k: string]: any }

function NestedBox({ type, use, params, style, fire, node }: { type: string; use?: UseHook; params: any; style?: CSSProperties; fire?: Fire; node?: LNode }){
  const self = useRef<SelfEvents>({}).current;
  const layout = useLayout(type);
  const p = { ...params, $fire: fire ?? params?.$fire, $self: self };
  return (
    <div style={{ display: 'contents' }} onClick={e => self.onClick?.(e)} onMouseEnter={e => self.onMouseEnter?.(e)} onMouseLeave={e => self.onMouseLeave?.(e)}>
      <FlexView type={type} use={use} params={p} node={node} style={ownSize(style, layout, params)} />
    </div>
  );
}
// A view's own width and height (its MXML root's), unless whoever places it sized or stretched it: FlexView sizes a
// nested view only from the parent's layout.
export function ownSize(style: CSSProperties | undefined, layout: Layout | null | undefined, props?: Record<string, any>): CSSProperties {
  const s: CSSProperties = { ...style };
  if (!layout) return s;
  const own = { ...layout.root?.props, ...layout.self.props };
  const abs = s.position === 'absolute';
  const num = (v: any) => (v === undefined || v === null || v === '' ? undefined : Number(v));
  const w = num(props?.width) ?? num(own.width), h = num(props?.height) ?? num(own.height);
  const pw = num(props?.percentWidth) ?? num(own.percentWidth), ph = num(props?.percentHeight) ?? num(own.percentHeight);
  if (s.width === undefined && s.flexGrow === undefined && !(abs && s.left !== undefined && s.right !== undefined)){
    if (w !== undefined) s.width = w; else if (pw !== undefined && abs) s.width = `${pw}%`;
  }
  if (s.height === undefined && !(abs && s.top !== undefined && s.bottom !== undefined) && !(s.flexGrow !== undefined && s.width !== undefined)){
    if (h !== undefined) s.height = h; else if (ph !== undefined && abs) s.height = `${ph}%`;
  }
  return s;
}
// Register a view drawn inside others' layouts: its code gets params.$fire (the parent's listeners) and params.$self.
export function nested(type: string, use: UseHook){
  if (!viewCode.has(type)) viewCode.set(type, use);   // (for <Nested/> and FlexView drawing it directly)
  // (code the parent gives this child by id, ctrl.uses, still wins, as it does for any nested view)
  custom.set(type, (cp: CustomProps) => <NestedBox type={type} use={(cp.node.id && cp.ctx?.ctrl?.uses?.[cp.node.id]) || use} params={cp.props} style={cp.style} node={cp.node} fire={fireOf(cp.node, cp.ctx)} />);
}
// For code that draws one of these views itself: <Nested type="view.ui.BuildingBar" params={{ myBuilding: b }} />.
export function Nested({ type, params, style, onEvent }: { type: string; params?: any; style?: CSSProperties; onEvent?: (type: string, e?: any) => void }){
  return <NestedBox type={type} params={params ?? {}} style={style ?? { position: 'relative' }} fire={onEvent ? (t, e) => onEvent(t, e) : undefined} />;
}

// ---------- popups ----------
// A popup the size its layout gives it (PopUpManager.addPopUp + centerPopUp). offset: the client's
// "x = (app width - width) / 2 - 150, y = ... - 30" placement for windows that sit left of the middle.
function Sized({ type, use, params, onClose, offset }: { type: string; use?: UseHook; params?: any; onClose: () => void; offset?: [number, number] }){
  const l = useLayout(type);
  if (!l) return null;
  const p = { ...l.root?.props, ...l.self.props };
  const w = Number(p.width) || undefined, h = Number(p.height) || undefined;
  const shift = offset && w && window.innerWidth - w > 0 ? `translate(${offset[0]}px, ${offset[1]}px)` : undefined;
  return <FlexView type={type} use={use} params={params} onClose={onClose} style={{ position: 'relative', width: w, height: h, transform: shift }} />;
}
export function openPopup(type: string, use?: UseHook, opts: { params?: any; modal?: boolean; key?: string; offset?: [number, number] } = {}){
  loadLayout(type);
  return addPopup(close => <Sized type={type} use={use} params={opts.params} onClose={close} offset={opts.offset} />, { modal: opts.modal ?? true, key: opts.key ?? type });
}
export const LEFT_OF_MIDDLE: [number, number] = [-150, -30];

// ---------- Label subclasses ----------
// Draw the Label widget with a given text (and the component's own events). styleName: a style class the code
// chose (CastleColorLabel's myStyle), resolved as Flex would.
export function labelOf(cp: CustomProps, text: unknown, extra: Record<string, any> = {}, styleName?: string): ReactNode {
  const W = widgets.Label;
  const fire = fireOf(cp.node, cp.ctx);
  const props = { ...cp.props, text: text == null ? '' : String(text), ...extra };
  let style = cp.style;
  if (styleName){
    const d = resolve([cp.node.type], styleName, cp.node.styles);
    style = { ...style };
    if (d.color !== undefined) style.color = hex(d.color);
    if (d.fontSize !== undefined) style.fontSize = Number(d.fontSize);
    if (d.fontWeight) style.fontWeight = d.fontWeight;
    if (d.textAlign) style.textAlign = d.textAlign;
  }
  return <W n={cp.node} props={props} decl={cp.decl} style={style} title={cp.props.toolTip ? String(cp.props.toolTip) : undefined} handlers={handlersOf(cp.node, fire)} fire={fire} ctx={cp.ctx} />;
}
import { resolve, hex } from '../../ui/flex/skin';
// Draw a Button subclass (CancelBtn, SpeedUpBtn: a Button whose styleName is its styleType) with its events.
export function buttonOf(cp: CustomProps, extra: Record<string, any> = {}, styleName?: string): ReactNode {
  const W = widgets.Button, fire = fireOf(cp.node, cp.ctx);
  const props = { ...cp.props, ...extra, styleName: styleName ?? cp.props.styleName };
  const decl = resolve([cp.node.type, 'mx.controls.Button'], props.styleName, cp.node.styles);
  return <W n={cp.node} props={props} decl={decl} style={cp.style} fire={fire} ctx={cp.ctx} handlers={{}} title={cp.props.toolTip ? String(cp.props.toolTip) : undefined} />;
}

// ---------- mouse events the renderer doesn't report ----------
// mouseOver / mouseOut on components drawn without them (DataGrid, List, TextInput...): found by their layout id.
export function useHover(handlers: Record<string, { over?: (e: MouseEvent) => void; out?: (e: MouseEvent) => void }>){
  const ref = useRef(handlers); ref.current = handlers;
  useEffect(() => {
    const inside = new Set<string>();
    const find = (t: EventTarget | null, id: string) => (t instanceof Element ? t.closest(`[data-v="${CSS.escape(id)}"]`) : null);
    const over = (e: MouseEvent) => { for (const id of Object.keys(ref.current)){ if (!inside.has(id) && find(e.target, id)){ inside.add(id); ref.current[id].over?.(e); } } };
    const out = (e: MouseEvent) => { for (const id of [...inside]){ const el = find(e.target, id); if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))){ inside.delete(id); ref.current[id]?.out?.(e); } } };
    document.addEventListener('mouseover', over, true); document.addEventListener('mouseout', out, true);
    return () => { document.removeEventListener('mouseover', over, true); document.removeEventListener('mouseout', out, true); for (const id of inside) ref.current[id]?.out?.(new MouseEvent('mouseout')); };
  }, []);
}

// ---------- the mouse ----------
const pos = { x: 0, y: 0 };
if (typeof window !== 'undefined') window.addEventListener('mousemove', e => { pos.x = e.clientX; pos.y = e.clientY; }, { capture: true, passive: true });
export const mouse = () => ({ x: pos.x, y: pos.y });

// ---------- small things the client's code does everywhere ----------
// onCommandResponse: AlertWin.show(errorMsg) when a command fails
export const alertIfFailed = (r: { ok: number; errorMsg?: string }) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); };
// SharedObject.getLocal(name).data.value, kept in localStorage
export function soGet(name: string): any { try { const v = localStorage.getItem('evony.so.' + name); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } }
export function soSet(name: string, v: any){ try { localStorage.setItem('evony.so.' + name, JSON.stringify(v)); } catch {} }
// The parent view's variables (a renderer's parentDocument / outerDocument).
export function useParentVars(): Record<string, any> { return useFlexCtx()?.vars ?? {}; }
// UIUtil's EMail check (RegisterInfoWin.validateEmail / AddEmail.validateEmail)
export const validateEmail = (s: string) => /(\w|[_.\-])+@((\w|-)+\.)+\w{2,4}/.test(s);
// InputTextControl.textChange: cut the text at the first quote or backslash
export function textChange(api: FlexApi, id: string, text: string){
  const i = text.search(/["'\\]/);
  if (i >= 0) api.set(id, { text: text.slice(0, i) });
}
// The bars' secondToString (BuildingBar, TechnologyBar, ArmyMovementBar...): no seconds once there are hours
export function barSecondToString(sec: number){
  let s = '';
  if (sec >= 0){
    const h = Math.trunc(sec / 3600); if (h > 0) s += h + msgT('时') + ' ';
    const m = Math.trunc(sec / 60) % 60; if (s.length > 0 || m > 0) s += m + msgT('分') + ' ';
    if (h === 0){ const x = Math.trunc(sec % 60); if (x < 10) s += '0'; s += x + msgT('秒'); }
  }
  return s;
}
import { msg as msgT } from '../../data/client';

// ---------- other modules' functions ----------
// Call a function another task's view module exports (Turntable.turntableShow, SecurityCodeNotice.show...), found by
// name among the loaded view modules; false when none has it yet.
const viewModules = import.meta.glob('../**/*.tsx') as Record<string, () => Promise<Record<string, unknown>>>;
export async function callExport(name: string, ...args: unknown[]): Promise<boolean> {
  for (const load of Object.values(viewModules)){
    try { const m = await load(); const f = m[name]; if (typeof f === 'function'){ (f as (...a: unknown[]) => unknown)(...args); return true; } } catch {}
  }
  return false;
}

// Context's server clock (serverYear, serverMonth, serverDate, serverHours, serverMinutes): the server's wall time
// at login (PlayerBean.currentDateTime, "2026.10.28 13.52.53") plus the time since.
import { game as gameState, serverNow as nowOnServer } from '../../state/game';
export function serverClock(): Date {
  const p: any = gameState.get().player;
  const m = /^(\d+)\.(\d+)\.(\d+) (\d+)\.(\d+)\.(\d+)/.exec(String(p?.currentDateTime ?? ''));
  if (!m) return new Date(nowOnServer());
  const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).valueOf();
  return new Date(at + nowOnServer() - Number(p.currentTime ?? nowOnServer()));
}

// One of these views on its own in a popup (for checking a widget outside the window that holds it).
export function mountNested(type: string, params: any = {}, size?: { width?: number; height?: number }){
  return addPopup(() => <div style={{ position: 'relative', background: '#2b1d10', padding: 8 }}><Nested type={type} params={params} style={{ position: 'relative', ...size }} /></div>, { modal: false, key: 'mount:' + type });
}
