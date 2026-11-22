// Flex styles: CSS-like declarations by type selector ("Button") and class ("close", from styleName), merged as
// Flex merges them: global < type < class < the component's own styles. The Flash client gets nearly all of them
// from fla/skins/evonySkin.swf (loaded at run time by art/skinswf.ts); until that loads, FALLBACK keeps windows
// readable in Evony's colours.
export type Decl = Record<string, any>;

// Three layers, merged in this order for each selector: Flex's component defaults (from the client SWF), the
// fallback palette (only until Evony's skin has loaded), and the style sheets (the skin).
export type Layer = 'default' | 'fallback' | 'css';
const LAYERS: Layer[] = ['default', 'fallback', 'css'];
const layerTypes: Record<Layer, Map<string, Decl>> = { default: new Map(), fallback: new Map(), css: new Map() };
const layerClasses: Record<Layer, Map<string, Decl>> = { default: new Map(), fallback: new Map(), css: new Map() };
const types = new Map<string, Decl>();
const classes = new Map<string, Decl>();
let version = 0;
const listeners = new Set<() => void>();

// Until the skin is in, Flex's default colours (grey-blue Halo) give way to the fallback palette.
const PALETTE = new Set(['color', 'textRollOverColor', 'textSelectedColor', 'disabledColor', 'themeColor', 'fillColors', 'fillAlphas', 'borderColor', 'backgroundColor',
  'alternatingItemColors', 'headerColors', 'rollOverColor', 'selectionColor', 'iconColor', 'barColor', 'trackColors', 'highlightAlphas', 'fontFamily', 'fontSize']);
let fallbackActive = true;
function remerge(sel: string){
  const cls = sel.startsWith('.'), name = cls ? sel.slice(1) : sel;
  const src = cls ? layerClasses : layerTypes, out: Decl = {};
  let any = false;
  for (const l of LAYERS){
    const d = src[l].get(name); if (!d) continue;
    any = true;
    if (l === 'default' && fallbackActive){ for (const k in d) if (!PALETTE.has(k)) out[k] = d[k]; }
    else Object.assign(out, d);
  }
  (cls ? classes : types)[any ? 'set' : 'delete'](name, out);
}
export function defineStyles(sel: string, decl: Decl, layer: Layer = 'css'){
  const cls = sel.startsWith('.'), name = cls ? sel.slice(1) : sel;
  const m = (cls ? layerClasses : layerTypes)[layer];
  m.set(name, { ...m.get(name), ...decl });
  remerge(sel);
  version++;
}
// Evony's skin is in: the fallback palette goes.
export function dropFallback(){
  fallbackActive = false;
  const t = new Set([...layerTypes.fallback.keys(), ...layerTypes.default.keys()]), c = new Set([...layerClasses.fallback.keys(), ...layerClasses.default.keys()]);
  layerTypes.fallback.clear(); layerClasses.fallback.clear();
  for (const k of t) remerge(k); for (const k of c) remerge('.' + k);
  version++;
}
export const stylesVersion = () => version;
export function stylesChanged(){ version++; for (const f of [...listeners]) f(); }
export function onStyles(f: () => void){ listeners.add(f); return () => { listeners.delete(f); }; }

// The Flex type name used as a selector for a component type ("mx.controls.Button" -> "Button").
export const short = (type: string) => type.slice(type.lastIndexOf('.') + 1);

// Inheriting text styles (Flex: color, fontFamily, fontSize, fontWeight, textAlign... pass down to children).
export const INHERIT = ['color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'textAlign', 'textDecoration', 'letterSpacing', 'kerning', 'leading', 'disabledColor'];

// A styleName class's own declarations, nothing inherited or global (a selected button's text style).
export function classDecl(name: string | undefined): Decl { return (name && classes.get(name)) || {}; }

// global < inherited from the parent < type < styleName classes < the component's own
export function resolve(typeChain: string[], styleName: string | undefined, own: Decl | undefined, inherit?: Decl): Decl {
  const out: Decl = {};
  Object.assign(out, types.get('global'));
  if (inherit) Object.assign(out, inherit);
  for (let i = typeChain.length - 1; i >= 0; i--) Object.assign(out, types.get(short(typeChain[i])));
  if (styleName) for (const n of String(styleName).split(/\s+/)) Object.assign(out, classes.get(n));
  if (own) Object.assign(out, own);
  return out;
}

// Readable defaults in Evony's palette (dark brown panels, gold text and buttons), used under the real skin.
const FALLBACK: Record<string, Decl> = {
  global: { fontFamily: 'Tahoma, Arial, sans-serif', fontSize: 12, color: 0xf3e3b5 },
  Button: { color: 0x3b1f04, fontWeight: 'bold', fillColors: [0xf6c35a, 0xc9811e], borderColor: 0x7a4a10, cornerRadius: 3, paddingLeft: 10, paddingRight: 10 },
  LinkButton: { color: 0xffd36b, textDecoration: 'underline' },
  CheckBox: { color: 0xf3e3b5, fontWeight: 'normal' }, RadioButton: { color: 0xf3e3b5, fontWeight: 'normal' },
  TextInput: { backgroundColor: 0x1c130b, color: 0xffffff, borderColor: 0x8a6a3a },
  TextArea: { backgroundColor: 0x1c130b, color: 0xffffff, borderColor: 0x8a6a3a },
  ComboBox: { backgroundColor: 0x2a1c10, color: 0xf3e3b5, borderColor: 0x8a6a3a },
  DataGrid: { backgroundColor: 0x1d140c, alternatingItemColors: [0x241910, 0x2c1f14], headerColors: [0x5a3b18, 0x3a250e], color: 0xf3e3b5, rollOverColor: 0x5a4020, selectionColor: 0x7a5a28, borderColor: 0x6b4c22 },
  List: { backgroundColor: 0x1d140c, color: 0xf3e3b5, borderColor: 0x6b4c22 },
  ToggleButtonBar: {},
  ProgressBar: { barColor: 0x6fbf3a, trackColors: [0x222222, 0x333333] },
};
for (const [k, v] of Object.entries(FALLBACK)) defineStyles(k, v, 'fallback');
// Flex 3's own global colours for lists and grids (defaults.css), which the client SWF doesn't carry: a row under the
// mouse turns pale blue, the chosen one light blue
defineStyles('global', { rollOverColor: 0xb2e1ff, selectionColor: 0x7fceff }, 'default');

const fallbackClasses: Record<string, Decl> = {
  BaseFunctionWindow: { backgroundColor: 0x2b1d10, borderStyle: 'solid', borderColor: 0xb8862e, borderThickness: 2, cornerRadius: 6 },
  MyWindow: { backgroundColor: 0x2b1d10, borderStyle: 'solid', borderColor: 0xb8862e, borderThickness: 2, cornerRadius: 6 },
  winTitleFont: { color: 0xffe08a, fontSize: 15, fontWeight: 'bold' },
  close: { $fallbackButton: 'close' },
  greyBackground: { backgroundColor: 0x000000, backgroundAlpha: 0.25 },
  doubleLineBlue: { borderStyle: 'solid', borderColor: 0x4a6a8a, borderThickness: 1 },
};
for (const [k, v] of Object.entries(fallbackClasses)) defineStyles('.' + k, v, 'fallback');

export const hex = (c: unknown, a = 1) => {
  const n = typeof c === 'string' ? (c.startsWith('#') ? parseInt(c.slice(1), 16) : Number(c)) : Number(c);
  if (!Number.isFinite(n)) return undefined;
  if (a >= 1) return '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// The Application's own background (EvonyClient: a gradient from backgroundGradientColors, top to bottom).
export function appBackground(): string {
  // (EvonyClient sets [0x21AECE, 0x173F6F] on itself, which outranks any style sheet)
  const g = [0x21aece, 0x173f6f];
  return `linear-gradient(${hex(g[0])}, ${hex(g[1])})`;
}
