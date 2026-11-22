// Helpers for the military views (Barracks, Rally Spot, Feasting Hall, Inn and the map tile windows), for what the
// layout renderer doesn't do by itself and the shared kit (src/views/ui: kit, tooltip, inputs, speedup) doesn't cover:
//  - popups sized from their layout, also with a height set in code, at the client's "left of the middle" place,
//  - a layout component drawn with children made in code (queueContainer.addChild) or with more next to it,
//  - the title and close button BaseFunctionWindow adds in code (WinTitle),
//  - DataGrid columns with a labelFunction,
//  - CheckOutButton when no other window has registered it yet.
import { useEffect } from 'react';
import type { ReactNode, CSSProperties } from 'react';
import { FlexView, useFlexCtx, renderNode, mxBase, custom, type UseHook, type FlexApi, type CustomProps } from '../ui/flex/FlexView';
import { loadLayout, type LNode } from '../ui/flex/layouts';
import { widgets } from '../ui/flex/widgets';
import { short, resolve } from '../ui/flex/skin';
import { addPopup, removeByKey } from '../ui/windows/popups';
import { closeAll } from '../ui/windows/allWindows';
import { Nested } from '../views/ui/kit';
import { msg } from '../data/client';
import { game } from '../state/game';
import C from '../data/constants.json';

const K = C as any;
export const TF = K.TFConstants, HC = K.HeroConstants, OC = K.ObjConstants, FC = K.FieldConstants, BC = K.BuildingConstants, CM = K.CommonConstants;

// ---------- popups ----------
// PopUpManager.addPopUp(win) + centerPopUp, or (offset) the client's help-window place: 150 left and 30 up of the
// centre when the stage is big enough (UIUtil.doCenterPopUp).
export interface PopOpts { modal?: boolean; key?: string; params?: any; width?: number; height?: number; offset?: boolean; style?: CSSProperties }
export function openPopup(type: string, use?: UseHook, opts: PopOpts = {}){
  const key = opts.key ?? type;
  let closed = false, close: () => void = () => { closed = true; };
  loadLayout(type).then(l => {
    if (closed) return;
    const own = { ...l?.root?.props, ...l?.self.props };
    const w = opts.width ?? (Number(own.width) || undefined), h = opts.height ?? (Number(own.height) || undefined);
    let x: number | undefined, y: number | undefined;
    if (opts.offset && w && h){
      const W = window.innerWidth, H = window.innerHeight;
      if (W - w > 0){ x = (W - w) / 2 - 150; y = (H - h) / 2 - 30; if (x < 0 || y < 0){ x = (W - w) / 2; y = (H - h) / 2; } }
    }
    close = addPopup(c => <FlexView type={type} use={use} params={opts.params} onClose={c} style={{ position: 'relative', width: w, height: h, ...opts.style }} />,
      { modal: opts.modal ?? true, key, x, y });
  });
  return () => { closed = true; close(); };
}
export const closePopup = (key: string) => removeByKey(key);

// ---------- slots ----------
const KINDS: Record<string, string> = { Canvas: 'absolute', Application: 'absolute', Panel: 'vbox', TitleWindow: 'vbox', Box: 'vbox', VBox: 'vbox', HBox: 'hbox', ViewStack: 'absolute',
  Tile: 'tile', Grid: 'vbox', GridRow: 'hbox', GridItem: 'hbox', Form: 'vbox', FormItem: 'hbox', ControlBar: 'hbox', ApplicationControlBar: 'hbox', HDividedBox: 'hbox', VDividedBox: 'vbox', UIComponent: 'absolute' };
const kindOf = (type: string) => KINDS[short(custom.has(type) ? type : mxBase(type))] ?? 'absolute';
function find(n: LNode | null | undefined, id: string, parent: LNode | null = null): { node: LNode; parent: LNode | null } | null {
  if (!n) return null;
  if (n.id === id) return { node: n, parent };
  for (const c of n.children ?? []){ const r = find(c, id, n); if (r) return r; }
  return null;
}
type Render = (n: LNode, key?: string | number) => ReactNode;
// Draws the layout's component `id` as its parent would, through make(); the slot itself is left out so the
// component's own bindings, state and events still apply.
function SlotView({ id, make }: { id: string; make: (n: LNode, render: Render) => ReactNode }){
  const ctx: any = useFlexCtx();
  if (!ctx) return null;
  const f = find(ctx.layout.root, id); if (!f) return null;
  const slots = { ...ctx.ctrl.slots }; delete slots[id];
  const ctx2 = { ...ctx, ctrl: { ...ctx.ctrl, slots } };
  const kind = !f.parent || f.parent === ctx.layout.root ? kindOf(ctx.layout.base ?? ctx.layout.root?.type ?? 'mx.containers.Canvas') : kindOf(f.parent.type);
  return <>{make(f.node, (n, key) => renderNode(n, kind as any, ctx2, undefined, false, key ?? n.id))}</>;
}
// The component plus more components next to it (in the same parent).
export const slotWith = (id: string, extra: LNode[]): ReactNode => <SlotView id={id} make={(n, r) => <>{r(n)}{extra.map((e, i) => r(e, `${id}+${i}`))}</>} />;
// The component with children made in code (removeAllChildren + addChild).
export const slotChildren = (id: string, children: LNode[]): ReactNode => <SlotView id={id} make={(n, r) => r({ ...n, children })} />;

// BaseFunctionWindow.initClass: a WinTitle on top of the window (its `title` and the close button: onClose, the
// window closes). Registered for the view's type, so AllWindows draws the view with it.
// (AllWindows' layout names some of them by their short class name, "NewArmyWin": registered under both.)
export function functionWindow(type: string, title: () => string, onClose: () => void = () => closeAll()){
  const draw = ({ style }: CustomProps) => (
    <div style={{ ...style, overflow: 'visible' }}>
      <FlexView type={type} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />
      <Nested type="view.ui.WinTitle" params={{ title: title(), onClose }} style={{ position: 'absolute', left: 0, top: 0 }} />
    </div>
  );
  custom.set(type, draw);
  custom.set(type.slice(type.lastIndexOf('.') + 1), draw);
}

// ---------- DataGrid labelFunction ----------
// The grid's columns from its layout, with the columns named in fns showing fns[col](row) (DataGridColumn.labelFunction);
// the rows carry the values: labelRows(rows, fns).
export function useLabelColumns(api: FlexApi, layout: string, gridId: string, fns: Record<string, (row: any) => string>){
  useEffect(() => {
    let live = true;
    loadLayout(layout).then(l => {
      const f = find(l?.root, gridId); if (!live || !f) return;
      const cols = (f.node.props?.columns ?? []).map((c: any) => (c.$id && fns[c.$id] ? { ...c, dataField: `__lf_${c.$id}`, itemRenderer: undefined } : c));
      api.set(gridId, { columns: cols });
    });
    return () => { live = false; };
  }, []);
}
export const labelRows = (rows: any[] | null | undefined, fns: Record<string, (row: any) => string>) =>
  (rows ?? []).map(r => { const o = { ...r }; for (const [k, f] of Object.entries(fns)) o[`__lf_${k}`] = f(r); return o; });

// ---------- heroes ----------
// HeroLabel.office: a hero's status in words
export function heroStatusText(s: number){
  switch (s){
    case HC.HERO_FREE_STATU: return msg('空闲');
    case HC.HERO_CHIEF_STATU: return msg('城守');
    case HC.HERO_GUARD_STATU: return msg('驻守');
    case HC.HERO_SEND_STATU: return msg('出征');
    case 8: return 'Farming';
    case HC.HERO_SEIZED_STATU: return msg('俘虏');
    case HC.HERO_BACK_STATU: return msg('军队返回');
  }
  return '';
}

// ---------- view.ui windows these views open ----------
// view.module.office.CheckOutButton (the Feasting Hall's and Inn's row buttons): a Button whose label, enabled state
// and skin its setters set, with the parent layout's click. The Office window registers it; until it has, this one.
function CheckOutButton({ node, ctx, style, props, decl }: CustomProps){
  const p: Record<string, any> = { ...props };
  if (p.btnLable !== undefined) p.label = msg(String(p.btnLable));
  if (p.btnEnable !== undefined) p.enabled = String(p.btnEnable) === String(game.get().info?.userName ?? '');
  if (p.colonyBtnEnable !== undefined) p.enabled = Number(p.colonyBtnEnable) !== K.ColonyConstants.COLONY_STATUS_ABANDON;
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
export function ensureCheckOutButton(){ if (!custom.has('view.module.office.CheckOutButton')) custom.set('view.module.office.CheckOutButton', CheckOutButton); }

export const ItemManager = {
  speedArmyArray: ['player.troop.1.b'],
  heroExpItemArray: ['player.experience.1.a', 'player.experience.1.b', 'player.experience.1.c'],
  heroStrItemArray: ['hero.item.Tea', 'hero.item.Lugui_Wine', 'hero.item.Panax_ginseng', 'hero.item.Essential_Oil'],
  jewelryItemArray: ['hero.loyalty.1', 'hero.loyalty.2', 'hero.loyalty.3', 'hero.loyalty.4', 'hero.loyalty.5', 'hero.loyalty.6', 'hero.loyalty.7', 'hero.loyalty.8', 'hero.loyalty.9'],
  trickMineCastleArray: ['player.trick.cmjb', 'player.trick.kcj', 'player.trick.pzyy', 'player.trick.jbqy', 'player.trick.adcc'],
  trickCastleItemArray: ['player.trick.yyhz', 'player.trick.tblj', 'player.trick.smmf', 'player.trick.bxez', 'player.trick.chdj', 'player.trick.zsmj', 'player.trick.wwjz', 'player.trick.fslc', 'player.trick.mrj', 'player.trick.lywh'],
};

// The troop counts by type (TroopBean's field for each TFConstants type).
export const TROOP_FIELD: Record<number, string> = {
  [TF.T_PEASANTS]: 'peasants', [TF.T_MILITIA]: 'militia', [TF.T_SCOUTER]: 'scouter', [TF.T_PIKEMAN]: 'pikemen', [TF.T_SWORDSMEN]: 'swordsmen', [TF.T_ARCHER]: 'archer',
  [TF.T_LIGHTCAVALRY]: 'lightCavalry', [TF.T_HEAVYCAVALRY]: 'heavyCavalry', [TF.T_CARRIAGE]: 'carriage', [TF.T_BALLISTA]: 'ballista', [TF.T_BATTERINGRAM]: 'batteringRam', [TF.T_CATAPULT]: 'catapult',
};
