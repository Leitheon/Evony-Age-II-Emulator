// Helpers for the alliance and rank windows (task "alliance"): the Flash client's ResponseDispatcher listeners and
// ActionFactory calls, the window show-event, MinePopupManager, InputTextFilter / InputTextControl, and two
// work-arounds for things the view framework doesn't do yet (see CheckOutButton and GridClicks below).
import React, { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { custom, useFlexCtx, renderNode, FlexView, type CustomProps, type UseHook } from '../ui/flex/FlexView';
import { widgets } from '../ui/flex/widgets';
import { resolve } from '../ui/flex/skin';
import { useLayout, loadLayout, type LNode } from '../ui/flex/layouts';
import { net } from '../net/socket';
import { cmd } from '../net/cmd';
import { msg } from '../data/client';
import { game } from '../state/game';
import { useSelect } from '../state/store';
import { windows, closeAll } from '../ui/windows/allWindows';
import { addPopup, removeByKey } from '../ui/windows/popups';
import C from '../data/constants.json';

export const K = C as any;
export const OK = 1;   // CommandResponse.OK_DEFAULT

// ActionFactory...someCommand(...): sends it. The reply comes back to the promise (the command's callback) and to
// every useNet listener for it (ResponseDispatcher's event), in that order, as in the Flash client. A lost
// connection gives no reply, as it gave none there.
export function send(c: string, data: Record<string, any> = {}): Promise<any> {
  return (cmd as any)(c, data).catch(() => new Promise(() => {}));
}

// ResponseDispatcher.getInstance().addEventListener(cmd, f) for as long as the view is shown.
export function useNet(map: Record<string, (r: any) => void>){
  const ref = useRef(map); ref.current = map;
  const keys = Object.keys(map).join('|');
  useEffect(() => {
    const offs = Object.keys(ref.current).map(k => net.on(k, d => ref.current[k]?.(d)));
    return () => offs.forEach(f => f());
  }, [keys]);
}

// The same listeners for a singleton the Flash client never destroyed (a popup that keeps listening after it closes).
const kept = new Set<string>();
export function keepListening(name: string, map: Record<string, (r: any) => void>){
  if (kept.has(name)) return; kept.add(name);
  for (const [k, f] of Object.entries(map)) net.on(k, f);
}

// BaseWindow.onShowEvent: refresh() each time AllWindows shows the window (and when it's first drawn).
export function useShown(event: string, refresh: () => void){
  const seq = useSelect(windows, s => (s.event === event ? s.seq : -1));
  const ref = useRef(refresh); ref.current = refresh;
  useEffect(() => { if (seq >= 0) ref.current(); }, [seq]);
}

// The view whose item renderer this is (outerDocument / parentDocument): its variables and functions.
export function useOuter(): Record<string, any> { return (useFlexCtx() as any)?.vars ?? {}; }

// PopUpManager.addPopUp(win, parent, modal): a view of the client's as a popup, the size its layout gives it (the
// framework's popupView leaves the window's own box unsized, so its skin had nothing to draw on), centred unless placed.
function Sized({ type, use, params, onClose }: { type: string; use?: UseHook; params?: any; onClose: () => void }){
  const l = useLayout(type);
  if (!l) return null;
  const n = (v: any) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));
  return <FlexView type={type} use={use} params={params} onClose={onClose} style={{ position: 'relative', width: n(l.self.props.width), height: n(l.self.props.height) }} />;
}
export function popup(type: string, use?: UseHook, opts: { modal?: boolean; key?: string; params?: any; x?: number; y?: number } = {}){
  return addPopup(close => <Sized type={type} use={use} params={opts.params} onClose={close} />, { modal: opts.modal ?? true, key: opts.key ?? type, x: opts.x, y: opts.y });
}
// MinePopupManager: one popup at a time (adding one removes the last), removePopup() closes it.
export const MINE = 'MinePopupManager';
export function minePopup(type: string, use?: UseHook, opts: { modal?: boolean; params?: any } = {}){ return popup(type, use, { modal: opts.modal ?? true, key: MINE, params: opts.params }); }
export const removeMinePopup = () => removeByKey(MINE);

// InputTextFilter.specialCharFilter: a name with " ' or a space in it.
export const specialCharFilter = (s: string) => /["' ]/.test(s ?? '');
// InputTextControl.textChange: cut the text at the first " ' or \ the player typed.
export function textChange(api: { get(id: string): any; set(id: string, p: any): void }, id: string){
  const t = String(api.get(id).text ?? ''), i = t.search(/["'\\]/);
  if (i >= 0) api.set(id, { text: t.slice(0, i) });
}
// AS int(): a string's leading integer, 0 when there's none.
export const int = (v: any) => { const n = parseInt(String(v ?? ''), 10); return Number.isFinite(n) ? n : 0; };
// Flex's numeric Sort on one field.
export function sortOn<T>(list: T[], field: string, descending: boolean){
  return list.slice().sort((a: any, b: any) => { const x = Number(a?.[field]) || 0, y = Number(b?.[field]) || 0; return descending ? y - x : x - y; });
}

// ---------- the layout's own DataGrid columns, to change one (labelFunction, a renderer class without a layout) ----------
export function findNode(n: LNode | null | undefined, id: string): LNode | null {
  if (!n) return null; if (n.id === id) return n;
  for (const c of n.children ?? []){ const f = findNode(c, id); if (f) return f; }
  return null;
}
export function useLayoutColumns(type: string, gridId: string): any[] {
  const l = useLayout(type);
  return useMemo(() => (findNode(l?.root, gridId)?.props?.columns ?? []) as any[], [l, gridId]);
}

// ---------- framework work-arounds ----------
// view.module.office.CheckOutButton (a Button whose label, enabled state and skin its setters set). The view framework
// draws a component of one of the client's own classes as a nested view without the events the parent's layout gives
// it, so a click on one never reached the parent's handler. Drawn here as the Button it is, with the parent's events.
function CheckOutButton({ node, ctx, style, props, decl }: CustomProps){
  const p: Record<string, any> = { ...props };
  if (p.btnLable !== undefined) p.label = msg(String(p.btnLable));
  if (p.btnEnable !== undefined) p.enabled = String(p.btnEnable) === String(game.get().info?.userName ?? '');
  if (p.colonyBtnEnable !== undefined) p.enabled = Number(p.colonyBtnEnable) !== K.ColonyConstants.COLONY_STATUS_ABANDON;
  // its layout: fontSize 12, height 25, styleName bound to styleType ("b75")
  const d = { ...decl, ...resolve(['mx.controls.Button'], p.styleType ?? 'b75', undefined), ...(node.styles ?? {}) };
  const s: CSSProperties = { fontSize: 12, ...style };
  if (s.height === undefined && !(s.top !== undefined && s.bottom !== undefined)) s.height = 25;
  const c: any = ctx;
  const fire = (type: string, e: Record<string, any> = {}) => {
    const h = node.events?.[type];
    const fn = (h && c.ctrl.on?.[h]) || (node.id && c.ctrl.on?.[`${node.id}.${type}`]);
    if (fn) fn({ id: node.id, type, ...e }, c.api);
  };
  const B = widgets.Button;
  return <B n={node} props={p} decl={d} style={s} fire={fire} ctx={ctx} title={p.toolTip ? String(p.toolTip) : undefined} handlers={{}} />;
}
export function registerCheckOutButton(){ if (!custom.has('view.module.office.CheckOutButton')) custom.set('view.module.office.CheckOutButton', CheckOutButton); }

// An item renderer that *is* a Button (Diplomatic's and InviteMember's "Cancel" cells extend CheckOutButton) is
// drawn as the root of its own view, and the framework gives a view's root none of its own events: its click
// handler never runs. GridClicks draws the DataGrid `id` as usual, inside a box that sees a click on a button in a
// cell first and reports the row and column (use it from the view's hook: slots: { [id]: <GridClicks .../> }).
export function GridClicks({ id, kind = 'absolute', onCell }: { id: string; kind?: string; onCell: (row: number, col: number) => void }){
  const ctx = useFlexCtx() as any;
  const node = useMemo(() => findNode(ctx?.layout?.root, id), [ctx?.layout, id]);
  if (!ctx || !node) return null;
  const { [id]: _self, ...slots } = ctx.ctrl.slots ?? {};
  const sub = { ...ctx, ctrl: { ...ctx.ctrl, slots } };
  const rh = Number(ctx.comp?.[id]?.rowHeight ?? node.props?.rowHeight ?? 24) || 24;
  const onClickCapture = (e: React.MouseEvent) => {
    const btn = (e.target as HTMLElement).closest('[role=button]') as HTMLElement | null;
    const grid = btn?.closest(`[data-v="${id}"]`);
    if (!btn || !grid || btn.style.cursor === 'default') return;   // (a disabled button)
    // grid > body (scrolls) > rows box > row (top = index * rowHeight) > cell > renderer
    let row: HTMLElement | null = btn, cell: HTMLElement | null = null;
    while (row && row.parentElement?.parentElement?.parentElement !== grid){ cell = row; row = row.parentElement; }
    if (!row || !cell) return;
    onCell(Math.round(parseFloat(row.style.top) / rh), Array.prototype.indexOf.call(row.children, cell));
  };
  return <div style={{ display: 'contents' }} onClickCapture={onClickCapture}>{renderNode(node, kind as any, sub)}</div>;
}

// BaseFunctionWindow(Ex).initClass adds a WinTitle (the window's title and its close button) and, for the Ex windows,
// a MyWindow frame behind everything, in code: they're not in the layouts and no shared component draws them yet.
// Added to the window's layout once it loads (unless a BaseWindow component has been registered since); the
// window's code handles WIN_CLOSE (onClose: WindowChangeEvent.ID_CLOSE).
export const WIN_CLOSE = '__allianceWinTitle_close';
export const winClose = { [WIN_CLOSE]: () => closeAll() };
export function funcWindowFrame(type: string){
  loadLayout(type).then(l => {
    if (!l || (l as any).$allianceFrame) return;
    (l as any).$allianceFrame = true;
    if (custom.has('view.ui.BaseWindow') || custom.has('view.ui.BaseFunctionWindow') || custom.has('view.ui.BaseFunctionWindowEx')) return;
    const ex = ((l as any).chain ?? []).includes('view.ui.BaseFunctionWindowEx');
    const tb = l.bindings.find(b => b.to === 'this.title');
    if (!l.root) l.root = { type: 'mx.containers.Canvas', props: {}, children: [] };
    // (as WinTitle's own layout places them)
    const title: LNode = { type: 'mx.containers.HBox', styles: { horizontalCenter: '0', verticalAlign: 'middle', top: '4' }, props: { height: 30 },
      children: [{ type: 'mx.controls.Label', id: '__allianceWinTitle', props: { y: 1, styleName: 'winTitleFont', text: l.self.props.title } }] };
    const close: LNode = { type: 'mx.controls.Button', events: { click: WIN_CLOSE }, styles: { right: '40', top: '0' }, props: { styleName: 'close' } };
    const frame: LNode[] = ex ? [{ type: 'controls.MyWindow', styles: { left: '0', top: '0', right: '0', bottom: '0' } }] : [];
    l.root.children = [...frame, ...(l.root.children ?? []), title, close];
    if (tb) l.bindings.push(tb.lang !== undefined ? { to: '__allianceWinTitle.text', lang: tb.lang } : { to: '__allianceWinTitle.text', expr: tb.expr });
  });
}
