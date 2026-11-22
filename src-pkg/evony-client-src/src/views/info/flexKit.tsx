// Helpers the report, info and mail views need from the Flex renderer, written here so as not to touch the
// framework (see the report of the "reports" task):
//  - autoSized(type): a nested view whose layout is a Canvas sizes itself to its content (Flex measured a Canvas
//    from its children; absolutely placed HTML children don't), and gets its own width/height/percentWidth from its
//    layout when the place that uses it doesn't set them.
//  - dynSlot(id, items): the AS's container.removeAllChildren() / addChild(new SomeUi()) — the container from the
//    layout, drawn with the given child views (each a client view type and the values its setters take).
//  - clickSlot(id, onClick): a nested view (CheckOutButton...) whose click event the renderer doesn't wire.
//  - patchSlot(id, map): a part of the layout drawn with some nodes changed (getChildByName(...).htmlText = ...).
//  - labelType(type, text): a Label subclass whose AS sets its own text.
//  - popupSized(type, use): PopUpManager.addPopUp for a window with its own MXML size.
//  - FormItem drawn as the column Flex lays it out.
import type { CSSProperties, ReactNode } from 'react';
import { FlexView, custom, mxBase, renderNode, useFlexCtx, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useLayout, type LNode } from '../../ui/flex/layouts';
import { addPopup } from '../../ui/windows/popups';
import { resolve } from '../../ui/flex/skin';

let cssDone = false;
function injectCss(){
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style');
  // (a slot's box is display: contents, so what it holds is laid out as the slot itself would be)
  s.textContent = '.evr-auto>div{display:grid!important}.evr-auto>div>*:not([data-slot]),.evr-auto>div>[data-slot]>*{grid-area:1/1;position:relative!important}';
  document.head.appendChild(s);
}

const num = (v: any) => (v === undefined || v === null || v === '' ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);
// The placement part of a node's style (the box itself, its background and border, is drawn by the view's root).
const PLACE = ['position', 'left', 'top', 'right', 'bottom', 'transform', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'flexGrow', 'flexShrink', 'flexBasis', 'visibility', 'alignSelf', 'pointerEvents'];

export function AutoView({ type, style, params, node, use }: { type: string; style: CSSProperties; params: any; node?: LNode; use?: UseHook }){
  injectCss();
  const layout = useLayout(type);
  const self = layout?.self?.props ?? {};
  const s: any = {};
  for (const k of PLACE) if ((style as any)[k] !== undefined) s[k] = (style as any)[k];
  if (!s.position) s.position = 'relative';
  if (s.width === undefined && s.flexGrow === undefined && !(s.left !== undefined && s.right !== undefined)){
    if (num(params?.width) === undefined && num(self.width) !== undefined) s.width = num(self.width);
    else if (num(params?.percentWidth) === undefined && num(self.percentWidth) !== undefined) s.width = `${num(self.percentWidth)}%`;
  }
  if (s.height === undefined && !(s.top !== undefined && s.bottom !== undefined) && num(params?.height) === undefined && num(self.height) !== undefined) s.height = num(self.height);
  const canvas = !!layout && mxBase(layout.base ?? layout.root?.type ?? 'mx.containers.Canvas') === 'mx.containers.Canvas';
  const sized = s.height !== undefined || (s.top !== undefined && s.bottom !== undefined);
  const sizedW = s.width !== undefined || s.flexGrow !== undefined || (s.left !== undefined && s.right !== undefined);
  // (a Canvas with a width and a height keeps its children where they are; one without either grows to hold them:
  // DifferentTypeUi, 25 high, is as wide as its icon, name and number)
  return (
    <div className={canvas && !(sized && sizedW) ? 'evr-auto' : undefined} style={s}>
      <FlexView type={type} use={use ?? viewCode.get(type)} node={node} params={params} style={{ position: 'relative', width: '100%', height: sized ? '100%' : undefined }} />
    </div>
  );
}

export function autoSized(...types: string[]){
  for (const t of types) custom.set(t, ({ node, style, props }) => <AutoView type={t} node={node} style={style} params={props} />);
}

// A child added in code: { type, params } (params: what the AS set on it), use: code for it when no other is
// registered for that type.
export interface DynItem { type: string; params: Record<string, any>; use?: UseHook }
const DYN = 'evr.reports.Dyn';
custom.set(DYN, ({ style, props }) => <AutoView type={props.$type} style={style} params={props} use={viewCode.get(props.$type) ?? props.$use} />);

const KIND: Record<string, string> = { Canvas: 'absolute', Application: 'absolute', Panel: 'vbox', TitleWindow: 'vbox', Box: 'vbox', VBox: 'vbox', HBox: 'hbox', ViewStack: 'absolute',
  Tile: 'tile', Grid: 'vbox', GridRow: 'hbox', GridItem: 'hbox', Form: 'vbox', FormItem: 'hbox', ControlBar: 'hbox', ApplicationControlBar: 'hbox', HDividedBox: 'hbox', VDividedBox: 'vbox' };
const kindOf = (type?: string) => (type ? KIND[type.slice(type.lastIndexOf('.') + 1)] ?? 'absolute' : 'absolute');

function find(root: LNode | null | undefined, id: string, parent: LNode | null = null): { node: LNode; parent: LNode | null } | null {
  if (!root) return null;
  if (root.id === id) return { node: root, parent };
  for (const c of root.children ?? []){ const r = find(c, id, root); if (r) return r; }
  return null;
}
// The node by id, with its bindings and set properties, and without its id (so it isn't slotted again).
function useNode(id: string){
  const ctx = useFlexCtx();
  if (!ctx) return null;
  const f = find(ctx.layout.root, id);
  if (!f) return null;
  const props = { ...f.node.props, ...(ctx as any).bound.get(id), ...(ctx as any).comp[id] };
  return { ctx, node: { ...f.node, id: undefined, props } as LNode, parentKind: kindOf(f.parent?.type) };
}

function Dyn({ id, items }: { id: string; items: DynItem[] }){
  const n = useNode(id); if (!n) return null;
  const kids: LNode[] = items.map((it, i) => ({ type: DYN, id: `${id}$${i}`, props: { ...it.params, $type: it.type, $use: it.use } }));
  return <>{renderNode({ ...n.node, children: kids }, n.parentKind as any, n.ctx as any, undefined, false, id)}</>;
}
export const dynSlot = (id: string, items: DynItem[]): ReactNode => <Dyn key={id} id={id} items={items} />;

function Click({ id, onClick }: { id: string; onClick: () => void }){
  const n = useNode(id); if (!n) return null;
  const enabled = n.node.props?.enabled !== false;
  return <div style={{ display: 'contents' }} onClickCapture={() => { if (enabled) onClick(); }}>{renderNode(n.node, n.parentKind as any, n.ctx as any, undefined, false, id)}</div>;
}
export const clickSlot = (id: string, onClick: () => void): ReactNode => <Click key={id} id={id} onClick={onClick} />;

// A Label subclass whose AS works out its text (ArmyMissionLabel...): drawn as a Label with that text.
export function labelType(type: string, text: (props: Record<string, any>) => string){
  custom.set(type, ({ node, ctx, style, props }) => {
    const n: LNode = { ...node, type: 'mx.controls.Label', id: undefined, props: { ...props, text: text(props) } };
    return renderNode(n, 'absolute', ctx as any, { ...style }, true);
  });
}

// Flex's FormItem lays its children out in a column (direction="vertical" is its default); the renderer draws it as
// a row. Only the report pages use FormItem, so it's drawn here as the VBox (or HBox) it is.
// It keeps FormItem's own spacing (Evony's skin gives VBox no gap; a FormItem has 6 between its children).
custom.set('mx.containers.FormItem', ({ node, ctx, style }) => {
  const horiz = node.props?.direction === 'horizontal', type = horiz ? 'mx.containers.HBox' : 'mx.containers.VBox';
  const own = resolve(['mx.containers.FormItem'], node.props?.styleName, undefined), gap = horiz ? 'horizontalGap' : 'verticalGap';
  const props = node.props?.[gap] === undefined && (node as any).styles?.[gap] === undefined && own[gap] !== undefined ? { ...node.props, [gap]: own[gap] } : node.props;
  return renderNode({ ...node, type, props, id: undefined }, 'absolute', ctx as any, { ...style }, true, node.id);
});

// A part of the layout drawn with some of its nodes changed (the AS's getChildByName("label1").htmlText = ...):
// map gets every node under the one with this id and returns it as it should be drawn.
function Patched({ id, map }: { id: string; map: (n: LNode) => LNode }){
  const n = useNode(id); if (!n) return null;
  const walk = (x: LNode): LNode => { const y = map(x); return { ...y, children: (y.children ?? []).map(walk) }; };
  return <>{renderNode({ ...walk(n.node), id: undefined }, n.parentKind as any, n.ctx as any, undefined, false, id)}</>;
}
export const patchSlot = (id: string, map: (n: LNode) => LNode): ReactNode => <Patched key={id} id={id} map={map} />;

// PopUpManager.addPopUp(win) for a window whose size is its own (width/height in its MXML): the popup gets that
// size (popupView leaves the box to the window's children, which collapses windows laid out with left/right).
function SizedPopup({ type, use, close, params }: { type: string; use?: UseHook; close: () => void; params?: any }){
  const l = useLayout(type);
  const p = l?.self?.props ?? {};
  return <FlexView type={type} use={use} params={params} onClose={close} style={{ position: 'relative', width: num(p.width), height: num(p.height) }} />;
}
export function popupSized(type: string, use?: UseHook, opts: { modal?: boolean; key?: string; params?: any } = {}){
  return addPopup(close => <SizedPopup type={type} use={use} close={close} params={opts.params} />, { modal: opts.modal ?? true, key: opts.key ?? type });
}
