// Helpers for the building windows (task "buildings"): things the Flash client's code did that the view framework
// has no direct equivalent for.
//   Dyn               a layout container filled with children made at run time (queueContainer.addChild(ui))
//   popupAt           PopUpManager.addPopUp + the client's "centre, 150 left and 30 up" placement
//   tooltips          ConditionTooltip, DescribeTooltip, EquipConditionTooltip... (BaseTooltip.moveToMouse)
//   useBuildingPage   a building window's page: its BuildingBean and a counter that changes on every onShowEvent
//   useSelfSizes      a nested view's own width/height (set in its constructor) when the parent layout gives none
import { useEffect, useMemo, useRef } from 'react';
import { FlexView, renderNode, useFlexCtx, custom, type UseHook, type FlexApi, type CustomProps } from '../ui/flex/FlexView';
import { loadLayout, type LNode } from '../ui/flex/layouts';
import { widgets } from '../ui/flex/widgets';
import { resolve } from '../ui/flex/skin';
import { addPopup } from '../ui/windows/popups';
import { useSelect } from '../state/store';
import { buildingWin } from '../views/castle/BuildingInfoWin';

// ---------- run-time children ----------
// The layout node `id` of the current view, drawn with `children` (LNodes: { type, id?, props }) instead of its own.
// A child's props reach a nested view as its params, so { type: 'view.module.wall.CastleDefProduceUI',
// props: { produceBean } } is the AS `ui = new CastleDefProduceUI(); ui.produceBean = bean; box.addChild(ui)`.
export function Dyn({ id, parent = 'absolute', children }: { id: string; parent?: 'absolute' | 'hbox' | 'vbox' | 'tile'; children?: LNode[] }){
  const ctx = useFlexCtx() as any;
  const node = useMemo(() => findNode(ctx?.layout?.root, id), [ctx?.layout, id]);
  if (!ctx || !node) return null;
  return <>{renderNode({ ...node, children: children ?? node.children }, parent as any, { ...ctx, ctrl: { ...ctx.ctrl, slots: undefined } })}</>;
}
// A component that the AS gave mouse listeners in code (not in the layout): drawn as usual, with them.
export function Hover({ id, parent, onEnter, onLeave }: { id: string; parent?: 'absolute' | 'hbox' | 'vbox' | 'tile'; onEnter?: () => void; onLeave?: () => void }){
  return <span style={{ display: 'contents' }} onMouseEnter={onEnter} onMouseLeave={onLeave}><Dyn id={id} parent={parent} /></span>;
}
export function findNode(n: LNode | null | undefined, id: string): LNode | null {
  if (!n) return null;
  if (n.id === id) return n;
  for (const c of n.children ?? []){ const f = findNode(c, id); if (f) return f; }
  return null;
}

// ---------- nested views' own sizes ----------
// A view's constructor size (this.width = 201) lives in its layout's self props; the framework sizes a nested view
// from the parent's layout only. Give each listed child (id -> class) its own size, as Flex measured it.
type Size = { width?: number; height?: number; percentWidth?: number; percentHeight?: number };
const sizes = new Map<string, Size>();
export function selfSize(type: string){ return sizes.get(type); }
export async function loadSelfSize(type: string){
  if (sizes.has(type)) return sizes.get(type)!;
  const l = await loadLayout(type);
  const p = l?.self?.props ?? {}, s: Size = {};
  if (typeof p.width === 'number') s.width = p.width; else if (typeof p.percentWidth === 'number') s.percentWidth = p.percentWidth;
  if (typeof p.height === 'number') s.height = p.height; else if (typeof p.percentHeight === 'number') s.percentHeight = p.percentHeight;
  sizes.set(type, s); return s;
}
export function useSelfSizes(api: FlexApi, children: Record<string, string>){
  useEffect(() => {
    let live = true;
    for (const [id, type] of Object.entries(children)) loadSelfSize(type).then(s => { if (live && Object.keys(s).length) api.set(id, { ...s }); });
    return () => { live = false; };
  }, []);
}
// LNodes for run-time children of one class, sized as the class sizes itself.
export function kids(type: string, list: any[], props: (x: any, i: number) => Record<string, any>, id = (i: number) => `${type.slice(type.lastIndexOf('.') + 1)}_${i}`): LNode[] {
  const s = sizes.get(type) ?? {};
  if (!sizes.has(type)) loadSelfSize(type);
  return list.map((x, i) => ({ type, id: id(i), props: { ...s, ...props(x, i) } }));
}

// ---------- popups ----------
// AdjustmentCess.show and friends: x = (stage width - w) / 2 - 150, y = (stage height - h) / 2 - 30, or centred
// when the stage is narrower than the window.
export function popupAt(type: string, use: UseHook | undefined, opts: { params?: any; w?: number; h?: number; modal?: boolean; key?: string; centre?: boolean } = {}){
  const W = window.innerWidth, H = window.innerHeight, w = opts.w ?? 440, h = opts.h ?? 300;
  const placed = !opts.centre && W - w > 0;
  const x = placed ? Math.max(0, (W - w) / 2 - 150) : undefined, y = placed ? Math.max(0, (H - h) / 2 - 30) : undefined;
  // (a view's root isn't sized from its own layout: the popup gives it the window's size)
  return addPopup(close => <FlexView type={type} use={use} params={opts.params} onClose={close} style={{ position: 'relative', width: w, height: h }} />, { modal: opts.modal ?? true, key: opts.key ?? type, x, y });
}

// ---------- the building window's page ----------
// BaseBuildingWindow.onShowEvent(bean) -> refresh(): `shown` changes each time BuildingInfoWin shows the page.
export function useBuildingPage(){
  const st = useSelect(buildingWin, s => s);
  const n = useRef(0), last = useRef<any>(null);
  if (last.current !== st){ last.current = st; n.current++; }
  return { bean: st.bean, sub: st.sub, shown: n.current };
}

// ---------- the mouse, and a popup sized to what it shows ----------
// (Tooltips: the shared ones in views/ui/tooltips.tsx and views/ui/tooltip.tsx.)
let mouse = { x: 0, y: 0 };
if (typeof window !== 'undefined') window.addEventListener('mousemove', e => { mouse = { x: e.clientX, y: e.clientY }; }, true);
export const mousePos = () => mouse;
// A view's root has no size of its own when nothing places it (Flex measured it): size it to what it holds.
export function fitRoot(holder: HTMLElement | null, size?: { width?: number; height?: number }){
  const r = holder?.firstElementChild as HTMLElement | null; if (!r) return;
  const o = r.getBoundingClientRect(); let w = 0, h = 0;
  r.querySelectorAll('*').forEach(e => { const b = (e as HTMLElement).getBoundingClientRect(); if (b.width || b.height){ w = Math.max(w, b.right - o.left); h = Math.max(h, b.bottom - o.top); } });
  r.style.width = (size?.width ?? Math.ceil(w + 4)) + 'px'; r.style.height = (size?.height ?? Math.ceil(h + 4)) + 'px';
}

// ---------- a Button subclass drawn as a Button, with its click going to the parent's handler ----------
// (A nested view's own root gets no events in the framework, so Button subclasses register as custom controls.)
export function buttonLike(fix: (p: Record<string, any>, node: LNode) => Record<string, any>, styleName?: string){
  return function ButtonLike({ node, ctx, style, props, decl }: CustomProps){
    const p = fix({ ...props }, node);
    const d = p.styleName ? (p.styleName === props.styleName ? decl : resolve([node.type, 'mx.controls.Button'], p.styleName, node.styles)) : resolve([node.type, 'mx.controls.Button'], styleName, node.styles);
    const fire = (type: string, e: any = {}) => {
      const h = node.events?.[type];
      const fn = (h && (ctx as any).ctrl.on?.[h]) || (node.id && (ctx as any).ctrl.on?.[`${node.id}.${type}`]);
      if (fn) fn({ id: node.id, type, item: p.data, ...e }, (ctx as any).api);
    };
    const B = widgets.Button;
    return <B n={node} props={p} decl={d} style={style} fire={fire} ctx={ctx} title={p.toolTip ? String(p.toolTip) : undefined} handlers={{}} />;
  };
}
export { custom };
