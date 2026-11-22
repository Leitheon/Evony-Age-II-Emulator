// The client's number inputs: NumberInput (a TextInput that takes digits only), NumberRegulate (a number box with
// max / zero buttons), and the troop and resource rows built on it (TroopInput, ResourceInput).
//
// NumberRegulate is drawn inside others' layouts; its parent sets valueMax, isProduce, type, dis, buttonFlag,
// onDataChange / onValueChange (functions, or the MXML {$ref}), and to drive it like the AS did
// (ns.currentValue, ns.refresh(), ns.value = n) passes a handle: api.set('ns', { handle: regulateHandle() }) or
// useRegulate(api, 'ns'), then handle.currentValue, handle.refresh(), handle.setValue(n).
import { useEffect, useRef, useState } from 'react';
import { custom, useFlexCtx, viewCode, type CustomProps, type UseHook, type FlexApi } from '../../ui/flex/FlexView';
import { widgets } from '../../ui/flex/widgets';
import { fireOf, fnOf, nested, mouse } from './kit';
import { showTooltip, hideTooltip } from './tooltip';
import { TroopEumDefine } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';

const int = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? n : 0; };

// ---------- NumberInput ----------
function NumberInput({ cp }: { cp: CustomProps }){
  const W = widgets.TextInput, props = cp.props;
  const restrict = '0-9' + (props.allowNegative ? '\\-' : '') + (props.allowFloat ? '.' : '');
  const fire = fireOf(cp.node, cp.ctx);
  const over = (t: string) => props.maxValue !== undefined && props.maxValue !== null && Number(t) > Number(props.maxValue);
  // onTextInput: a key that would pass maxValue doesn't go in
  const ctx = Object.create(cp.ctx);
  ctx.api = Object.create(cp.ctx.api);
  ctx.api.set = (id: string, patch: Record<string, any>) => { if ('text' in patch && over(String(patch.text))) return; cp.ctx.api.set(id, patch); };
  const fire2 = (type: string, e: any = {}) => {
    if (type === 'change' && over(String(e.value ?? ''))) return;
    fire(type, e);
    if (type === 'change') fnOf(props.onDataChange, cp.ctx)?.(Number(e.value ?? ''), String(e.value ?? ''));   // onChange: onDataChange(Number(text)) (and the text)
  };
  return <W n={cp.node} props={{ ...props, restrict }} decl={cp.decl} style={cp.style} fire={fire2} ctx={ctx} handlers={{}} title={props.toolTip} />;
}

// ---------- NumberRegulate ----------
export interface RegulateHandle { currentValue: number; preValue: number; myText: string; refresh(): void; setValue(v: number): void; setMyText(t: string): void }
export const regulateHandle = (): RegulateHandle => ({ currentValue: 0, preValue: 0, myText: '', refresh(){}, setValue(){}, setMyText(){} });
// A handle for the NumberRegulate with this id in the calling view (set once).
export function useRegulate(api: FlexApi, id: string): RegulateHandle {
  const h = useRef<RegulateHandle | null>(null);
  if (!h.current){ h.current = regulateHandle(); }
  useEffect(() => { api.set(id, { handle: h.current }); }, []);
  return h.current;
}

const useNumberRegulate: UseHook = (api, p) => {
  const parent = useFlexCtx();
  const st = useRef({ currentValue: 0, preValue: 0, text: '' }).current;
  const P = useRef(p); P.current = p;
  const setText = (t: string) => { st.text = t; api.set('txtInput', { text: t }); };
  const emit = () => {
    const q = P.current;
    fnOf(q.onDataChange, parent)?.call(null, st.currentValue);
    fnOf(q.onValueChange, parent)?.call(null, st.currentValue, q.type, q.dis);
  };
  const onChange = () => {
    const q = P.current, max = int(q.valueMax);
    if (int(st.text) > max && q.isProduce === true){ st.currentValue = max; setText(String(max)); }
    else st.currentValue = int(st.text);
    st.preValue = st.currentValue;
    emit();
  };
  const refresh = () => { setText('0'); st.currentValue = 0; st.preValue = 0; emit(); };
  const setValue = (v: number) => { setText(String(int(v))); if (int(v) !== st.currentValue) onChange(); };
  // the handle the parent reads (ns.currentValue, ns.refresh()...)
  const h: RegulateHandle | undefined = p?.handle;
  if (h){
    Object.defineProperty(h, 'currentValue', { get: () => st.currentValue, configurable: true });
    Object.defineProperty(h, 'preValue', { get: () => st.preValue, configurable: true });
    Object.defineProperty(h, 'myText', { get: () => st.text, configurable: true });
    h.refresh = refresh; h.setValue = setValue; h.setMyText = (t: string) => setText(t);
  }
  // set value / set myText from the parent's properties
  useEffect(() => { if (p?.value !== undefined && p?.value !== null) setValue(p.value); }, [p?.value]);
  useEffect(() => { if (p?.myText !== undefined && p?.myText !== null) setText(String(p.myText)); }, [p?.myText]);
  // tell the parent's TroopInput what preValue is (its valueMax binding reads numInput.preValue)
  useEffect(() => { p?.onPreValue?.(st.preValue); });
  return {
    vars: { buttonFlag: p?.buttonFlag ?? 0, valueMax: p?.valueMax, isProduce: p?.isProduce, currentValue: st.currentValue, preValue: st.preValue },
    on: {
      __txtInput_change: (e) => { st.text = String(e.value ?? ''); onChange(); },
      // onBtnSwitch, on mouseDown as in the client (a disabled Button still gets mouseDown in Flex)
      __maxBtn_mouseDown: () => { const max = int(P.current.valueMax); if (max >= 0){ setText(String(max)); st.currentValue = max; } else { setText('0'); st.currentValue = 0; } st.preValue = st.currentValue; emit(); },
      __minBtn_mouseDown: () => { setText('0'); st.currentValue = 0; st.preValue = 0; emit(); },
    },
  };
};

// ---------- TroopInput (view.module.trainningField.TroopInput) ----------
// params: troopType, limit, maxLimit, fun (onValueChange), distance, buttonFlag; handle.numInput is its NumberRegulate.
const useTroopInput: UseHook = (api, p) => {
  const parent = useFlexCtx();
  const [pre, setPre] = useState(0);
  const numHandle = useRef(regulateHandle()).current;
  if (p?.handle) p.handle.numInput = numHandle;
  useEffect(() => { api.set('numInput', { handle: numHandle, onPreValue: (v: number) => setPre(v) }); }, []);
  const t = Number(p?.troopType ?? 0);
  return {
    vars: {
      troopType: t, limit: p?.limit ?? 0, maxLimit: p?.maxLimit ?? 0, distance: p?.distance, buttonFlag: p?.buttonFlag ?? 0,
      troopEuDef: TroopEumDefine.getTroopEumByType(t), imgSrc: ImageManager.getTroopSmallLogo(t),
      fun: (...a: any[]) => fnOf(p?.fun, parent)?.(...a),
      numInput: { preValue: pre },
    },
    on: {
      // ArmyInfoTooltip.show(troopType) / hide
      ___TroopInput_Image1_mouseOver: () => showTooltip({ type: 'view.module.barrack.ArmyInfoTooltip', vars: { troopEum: TroopEumDefine.getTroopEumByType(t) } }, { key: 'ArmyInfoTooltip' }),
      ___TroopInput_Image1_mouseOut: () => hideTooltip('ArmyInfoTooltip'),
    },
  };
};

// ---------- ResourceInput (view.module.trainningField.ResourceInput) ----------
// params: resourceType ("food"...), limit, leftSource, onDataFun; handle.numInput is its NumberRegulate.
const useResourceInput: UseHook = (api, p) => {
  const parent = useFlexCtx();
  const numHandle = useRef(regulateHandle()).current;
  if (p?.handle) p.handle.numInput = numHandle;
  useEffect(() => { api.set('numInput', { handle: numHandle }); }, []);
  return {
    vars: {
      imgClass: ImageManager.getResourceLogo(p?.resourceType), limit: p?.limit ?? 0, leftSource: p?.leftSource ?? 0,
      onDataFun: (...a: any[]) => fnOf(p?.onDataFun, parent)?.(...a),
    },
  };
};

export function register(){
  custom.set('view.ui.NumberInput', cp => <NumberInput cp={cp} />);
  nested('view.ui.NumberRegulate', useNumberRegulate);
  nested('view.module.trainningField.TroopInput', useTroopInput);
  nested('view.module.trainningField.ResourceInput', useResourceInput);
  viewCode.set('view.ui.NumberRegulate', useNumberRegulate);
  void mouse;
}
