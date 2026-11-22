// Helpers for the "player" windows (shop, items, profile, quests, gifts, friends): the parts of the Flash client's
// Flex behaviour these windows need that the shared FlexView doesn't do (yet). Each works around a gap locally:
//  - playerPopup: a popup sized from its layout (the Flex window's width/height), as PopUpManager showed it.
//  - funcWindow: a function window's title bar and close button (BaseFunctionWindow.initClass adds a WinTitle, and
//    BaseFunctionWindowEx a MyWindow frame, in code, so they're not in the layouts).
//  - selfEvents / nestedEvents: an MXML component's own events (a renderer's click="...") and the events a parent
//    layout puts on a nested client view (<CheckOutButton click="..."/>), which FlexView doesn't wire.
//  - DynBox: a container the AS fills with addChild (the shop's Tile of WareContainers, MyTreasure's GoodContainers).
//  - showTip / hideTip: DescribeTooltip / TreasureTooltip following the mouse.
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { FlexView, custom, viewCode, renderNode, useFlexCtx, type UseHook, type FlexApi, type Ctrl } from '../ui/flex/FlexView';
import { loadLayout, useLayout, type Layout, type LNode } from '../ui/flex/layouts';
import { addPopup, removeByKey } from '../ui/windows/popups';
import { closeAll } from '../ui/windows/allWindows';
import { createStore, useSelect } from '../state/store';
import { msg } from '../data/client';

const num = (v: any) => { if (v === undefined || v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };

// ---------- layouts patched once they load ----------
const patched = new WeakSet<Layout>();
export function patchLayout(name: string, fn: (l: Layout) => void){
  loadLayout(name).then(l => { if (l && !patched.has(l)){ patched.add(l); fn(l); } });
}
export function walk(n: LNode | null | undefined, f: (n: LNode, parent: LNode | null) => void, parent: LNode | null = null){
  if (!n) return; f(n, parent); for (const c of n.children ?? []) walk(c, f, n);
}
export function findNode(root: LNode | null | undefined, id: string){
  let hit: { node: LNode; parent: LNode | null } | null = null;
  walk(root, (n, p) => { if (!hit && n.id === id) hit = { node: n, parent: p }; });
  return hit as { node: LNode; parent: LNode | null } | null;
}

// A renderer's own events (the MXML root's click="..."): its root is drawn through 'player.SelfEvents', which draws
// the real base type with the events on it.
export function selfEvents(name: string){
  patchLayout(name, l => {
    if (!Object.keys(l.self.events ?? {}).length) return;
    (l as any).$playerBase = l.base ?? l.root?.type ?? 'mx.containers.Canvas';
    l.base = 'player.SelfEvents';
  });
}
// Events on nested client views in a layout (<view.module.office.CheckOutButton click="..."/>).
export function nestedEvents(name: string){
  patchLayout(name, l => walk(l.root, n => {
    if (n.events && n.type.includes('.') && !n.type.startsWith('mx.') && !n.type.startsWith('player.') && !custom.has(n.type)){
      n.props = { ...n.props, $type: n.type }; n.type = 'player.Nested';
    }
  }));
}

// ---------- function windows: WinTitle and the Ex frame ----------
const TITLE_CLOSE = '__playerWinTitle_close';
// Register a function window's code; its layout gets the title and close button BaseFunctionWindow(Ex).initClass
// adds (unless a shared BaseWindow component already draws them). onClose: the AS onClose override, if any.
export function funcWindow(type: string, use: UseHook, onClose?: () => void){
  viewCode.set(type, (api, params) => {
    const c = (use(api, params) as Ctrl) || {};
    return { ...c, on: { [TITLE_CLOSE]: () => { onClose?.(); closeAll(); }, ...c.on } };
  });
  patchLayout(type, l => {
    if (custom.has('view.ui.BaseWindow') || custom.has('view.ui.BaseFunctionWindow') || custom.has('view.ui.BaseFunctionWindowEx')) return;
    const chain: string[] = (l as any).chain ?? [];
    const ex = chain.includes('view.ui.BaseFunctionWindowEx');
    const tb = l.bindings.find(b => b.to === 'this.title');
    if (!l.root) l.root = { type: 'mx.containers.Canvas', props: {}, children: [] };
    const kids = l.root.children ?? [];
    const title: LNode = { type: 'mx.containers.HBox', styles: { horizontalCenter: '0', verticalAlign: 'middle', top: '4' }, props: { height: 30 },
      children: [{ type: 'mx.controls.Label', id: '__playerWinTitle', props: { y: 1, styleName: 'winTitleFont', text: l.self.props.title } }] };
    const close: LNode = { type: 'mx.controls.Button', events: { click: TITLE_CLOSE }, styles: { right: '40', top: '0' }, props: { styleName: 'close' } };
    l.root.children = [...(ex ? [{ type: 'controls.MyWindow', styles: { left: '0', top: '0', right: '0', bottom: '0' } } as LNode] : []), ...kids, title, close];
    if (tb) l.bindings.push(tb.lang !== undefined ? { to: '__playerWinTitle.text', lang: tb.lang } : { to: '__playerWinTitle.text', expr: tb.expr });
  });
}

// ---------- popups ----------
function Sized({ type, use, params, onClose, width, height }: { type: string; use?: UseHook; params?: any; onClose: () => void; width?: number; height?: number }){
  const l = useLayout(type);
  if (!l) return null;
  const w = width ?? num(l.self.props.width), h = height ?? num(l.self.props.height);
  return <FlexView type={type} use={use} params={params} onClose={onClose} style={{ position: 'relative', width: w, height: h }} />;
}
// PopUpManager.addPopUp(win, parent, modal) for a view of the client's, sized as its layout says; returns close().
// mine: MinePopupManager.addPopup, which shows one window at a time (a new one replaces the last).
export function playerPopup(type: string, use?: UseHook, opts: { modal?: boolean; key?: string; params?: any; width?: number; height?: number; x?: number; y?: number; mine?: boolean } = {}){
  return addPopup(close => <Sized type={type} use={use} params={opts.params} onClose={close} width={opts.width} height={opts.height} />,
    { modal: opts.modal ?? true, key: opts.mine ? MINE : opts.key ?? type, x: opts.x, y: opts.y });
}
const MINE = 'player-mine';
// MinePopupManager.removePopup()
export const closeMine = () => removeByKey(MINE);
export const closePopup = (key: string) => removeByKey(key);

// ---------- nested views drawn by code ----------
export interface DynItem { key: string; type: string; params?: any; use?: UseHook; visible?: boolean; onClick?: (e: React.MouseEvent) => void;
  onMouseOver?: (e: React.MouseEvent) => void; onMouseOut?: (e: React.MouseEvent) => void; onMouseMove?: (e: React.MouseEvent) => void }
const KIND: Record<string, string> = { Canvas: 'absolute', ViewStack: 'absolute', HBox: 'hbox', VBox: 'vbox', Tile: 'tile', Box: 'vbox', Panel: 'vbox' };
// A container the AS fills with addChild: put it in the window's slots ({ slots: { treasureContainer: <DynBox .../> } }).
export function DynBox({ id, items }: { id: string; items: DynItem[] }){
  const ctx = useFlexCtx() as any;
  if (!ctx) return null;
  const hit = findNode(ctx.layout.root, id);
  if (!hit) return null;
  const pt = hit.parent ? hit.parent.type.slice(hit.parent.type.lastIndexOf('.') + 1) : 'Canvas';
  const inStack = pt === 'ViewStack';
  const node: LNode = {
    ...hit.node, id: id + '$dyn',
    props: { ...hit.node.props, ...ctx.bound?.get(id), ...ctx.comp?.[id], ...(inStack ? { x: undefined, y: undefined, left: 0, top: 0, right: 0, bottom: 0, percentWidth: undefined, percentHeight: undefined } : {}) },
    styles: inStack ? { ...hit.node.styles, left: '0', top: '0', right: '0', bottom: '0' } : hit.node.styles,
    children: items.map(it => ({ type: 'player.Nested', id: it.key, props: { $type: it.type, $use: it.use, $params: it.params, $onClick: it.onClick, $over: it.onMouseOver, $out: it.onMouseOut, $move: it.onMouseMove,
      ...(it.visible === false ? { visible: false, includeInLayout: false } : {}) } })),
  };
  return <>{renderNode(node, (KIND[pt] ?? 'absolute') as any, ctx)}</>;
}

function NestedView({ node, ctx, style, props }: { node: LNode; ctx: any; style: CSSProperties; props: Record<string, any> }){
  const real: string = props.$type;
  const l = useLayout(real);
  const fire = (type: string) => { const h = node.events?.[type]; const fn = h && ctx.ctrl.on?.[h]; if (fn){ fn({ id: node.id, type }, ctx.api); return true; } return false; };
  const w = num(l?.self.props.width), h = num(l?.self.props.height);
  const fixed = w !== undefined && h !== undefined;
  const { $type, $use, $params, $onClick, $over, $out, $move, ...rest } = props;
  const box: CSSProperties = { ...(fixed ? { width: w, height: h } : { display: 'inline-block' }), ...style };
  const click = $onClick ?? (node.events?.click ? () => fire('click') : undefined);
  return (
    <div data-v={node.id} style={box}
      onClick={click ? e => { e.stopPropagation(); click(e); } : undefined}
      onMouseEnter={$over ?? (node.events?.mouseOver ? () => fire('mouseOver') : undefined)}
      onMouseLeave={$out ?? (node.events?.mouseOut ? () => fire('mouseOut') : undefined)}
      onMouseMove={$move}>
      <FlexView type={real} use={$use ?? (node.id ? ctx.ctrl.uses?.[node.id] : undefined)} params={$params ?? rest} node={{ ...node, type: real, props: rest }}
        style={fixed ? { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' } : { position: 'relative' }} />
    </div>
  );
}

// ---------- tooltips (DescribeTooltip.show / TreasureTooltip) ----------
// Drawn by the shared tooltip layer (views/ui/tooltip.tsx), which follows the mouse and sizes the view to what it shows
// at the width the client gave it (DescribeTooltip 400, TreasureTooltip 300).
const TIP = 'player-tip';
function tipOf(type: string, vars: Record<string, any>, width: number){
  void import('../views/ui/tooltip').then(m => m.showTooltip({ type, vars, use: () => ({ vars }) }, { key: TIP, width }));
}
// DescribeTooltip.show(title, desc)
export function showTip(title: string, desc: string){ tipOf('view.ui.DescribeTooltip', { title, desc, value: 0, isFlag: false }, 400); }
// TreasureTooltip (itemEum): an item's name, price and description.
export function showItemTip(itemEum: { name?: string; desc?: string; price?: number } | null | undefined){
  if (!itemEum) return;
  const coin = itemEum.price ? itemEum.price + ' ' + msg('铜') : '';
  tipOf('view.module.shop.TreasureTooltip', { _itemEum: itemEum, itemEum, coinSystemStr: coin }, 300);
}
export function hideTip(){ void import('../views/ui/tooltip').then(m => m.hideTooltip(TIP)); }

// ---------- registration ----------
let done = false;
export function registerPlayerFlex(){
  if (done) return; done = true;
  custom.set('player.SelfEvents', ({ node, ctx, style }) => {
    const c = ctx as any;
    const base: string = c.layout?.$playerBase ?? 'mx.containers.Canvas';
    return <>{renderNode({ ...node, type: base, events: { ...c.layout?.self?.events, ...node.events } }, 'absolute', c, style, true)}</>;
  });
  custom.set('player.Nested', p => <NestedView node={p.node} ctx={p.ctx} style={p.style} props={p.props} />);
}

export type { FlexApi, UseHook, ReactNode };
