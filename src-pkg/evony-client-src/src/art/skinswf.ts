// The Flex styles the Flash client runs with, read at run time from the player's own files:
//  - the defaults compiled into EvonyClient1921.swf (the _ButtonStyle, _globalStyle... classes: Flex's defaults);
//  - Evony's skin, fla/skins/evonySkin.swf (a compiled style module: ".b40", "Button", "MyWindow"... with their
//    pictures as classes embedded in that SWF).
// Compiled Flex CSS is code: for each selector, StyleManager.getStyleDeclaration("sel") then a factory function
// `this.paddingTop = 2; this.upSkin = SomeEmbeddedClass; ...`. The selectors and the values are read from the
// bytecode (data/abc.ts) and handed to the renderer's style sheet (ui/flex/skin.ts).
import { abcBlocks, OP, type Abc } from '../data/abc';
import { Swf } from '../data/swf';
import { defineStyles, dropFallback, stylesChanged, type Decl } from '../ui/flex/skin';
import { setSkinSwf } from '../ui/flex/skinart';
import { getSwf, registerClasses } from './art';

export interface StyleSheet { selectors: Map<string, Decl>; defaults: Map<string, Decl> }

// Read every style declaration a SWF's code sets up. Two compiled forms: a class per selector whose code sets
// `style.factory = function(){ this.x = v }` (`factory` holds the CSS's values, `defaultFactory` a component's
// built-in defaults, which apply first), and a style module whose one long method calls
// `style.mx_internal::setStyle("x", v)` for each value.
export function extractStyles(abcs: Abc[]): StyleSheet {
  const selectors = new Map<string, Decl>(), defaults = new Map<string, Decl>();
  for (const abc of abcs){
    const factories = new Map<number, { sel: string; kind: string }>();
    // only the bodies that call getStyleDeclaration (a quick byte search before decoding)
    const marks = abc.multinames.flatMap((m, i) => (m.name === 'getStyleDeclaration' ? [u30(i)] : []));
    if (!marks.length) continue;
    for (const body of abc.methodBodies.values()){
      if (!marks.some(m => hasCall(body.code, m))) continue;
      run(abc, body, {
        setStyle(sel, name, v){ selectors.set(sel, { ...selectors.get(sel), [name]: v }); },
        factory(sel, kind, fn){ factories.set(fn, { sel, kind }); },
      });
    }
    for (const [m, f] of factories){
      const body = abc.methodBodies.get(m); if (!body) continue;
      const decl = run(abc, body, {});
      const into = f.kind === 'factory' ? selectors : defaults;
      into.set(f.sel, { ...into.get(f.sel), ...decl });
    }
  }
  return { selectors, defaults };
}

const u30 = (v: number) => { const b: number[] = []; do { let x = v & 0x7f; v = Math.floor(v / 128); if (v) x |= 0x80; b.push(x); } while (v); return b; };
function hasCall(code: Uint8Array, idx: number[]){
  outer: for (let i = 0; i < code.length - idx.length; i++){
    if (code[i] !== 0x46 && code[i] !== 0x4f && code[i] !== 0x4c) continue;
    for (let k = 0; k < idx.length; k++) if (code[i + 1 + k] !== idx[k]) continue outer;
    return true;
  }
  return false;
}

// A small stack machine over the method's instructions, in order (both sides of a branch run one after the other,
// which is fine for this straight-line generated code): literals, locals, class references, arrays. It returns the
// `this.x = value` assignments (a factory) and reports setStyle calls and factory assignments to `on`.
const THIS = Symbol('this'), UNKNOWN = Symbol('?'), SETSTYLE = Symbol('setStyle');
interface Hooks { setStyle?(sel: string, name: string, v: unknown): void; factory?(sel: string, kind: string, fn: number): void }
function run(abc: Abc, body: { code: Uint8Array; method: number }, on: Hooks): Decl {
  const out: Decl = {}, st: any[] = [], locals: any[] = [], scopes: any[] = [];
  let sel: string | null = null;
  const pop = () => (st.length ? st.pop() : UNKNOWN);
  const popN = (n: number) => st.splice(Math.max(0, st.length - n), n);
  for (const i of abc.instructions(body)){
    switch (i.op){
      case OP.getlocal0: st.push(THIS); break;
      case 0xd1: case 0xd2: case 0xd3: st.push(locals[i.op - 0xd0] ?? UNKNOWN); break;
      case 0x62: st.push(locals[i.args[0]] ?? UNKNOWN); break;               // getlocal
      case 0xd4: case 0xd5: case 0xd6: case 0xd7: locals[i.op - 0xd4] = pop(); break;
      case 0x63: locals[i.args[0]] = pop(); break;                           // setlocal
      case 0x08: locals[i.args[0]] = undefined; break;                       // kill
      case 0x30: scopes.push(pop()); break;                                  // pushscope
      case 0x1d: scopes.pop(); break;                                        // popscope
      case 0x65: st.push(scopes[i.args[0]] ?? UNKNOWN); break;               // getscopeobject
      case 0x57: st.push({ $slots: [] }); break;                             // newactivation
      case 0x6c: { const o = pop(); st.push(o && typeof o === 'object' && o.$slots ? o.$slots[i.args[0]] ?? UNKNOWN : UNKNOWN); break; }   // getslot
      case 0x6d: { const v = pop(), o = pop(); if (o && typeof o === 'object' && o.$slots) o.$slots[i.args[0]] = v; break; }                // setslot
      case OP.pushstring: st.push(abc.strings[i.args[0]]); break;
      case OP.pushbyte: st.push(i.args[0] > 127 ? i.args[0] - 256 : i.args[0]); break;
      case OP.pushshort: st.push(i.args[0] >= 0x8000 && i.args[0] < 0x10000 ? i.args[0] - 0x10000 : i.args[0]); break;
      case OP.pushint: st.push(abc.ints[i.args[0]]); break;
      case OP.pushuint: st.push(abc.uints[i.args[0]]); break;
      case OP.pushdouble: st.push(abc.doubles[i.args[0]]); break;
      case OP.pushtrue: st.push(true); break;
      case OP.pushfalse: st.push(false); break;
      case OP.pushnull: case OP.pushundefined: st.push(null); break;
      case OP.pushnan: st.push(NaN); break;
      case OP.negate: { const v = pop(); st.push(typeof v === 'number' ? -v : UNKNOWN); break; }
      case OP.getlex: st.push({ $ref: abc.qname(i.args[0]) }); break;
      case OP.findpropstrict: case OP.findproperty: st.push({ $scope: abc.qname(i.args[0]) }); break;
      case OP.getproperty: {
        const o = pop(), n = abc.name(i.args[0]);
        st.push(n === 'setStyle' ? SETSTYLE : o && typeof o === 'object' && o.$scope !== undefined ? { $ref: abc.qname(i.args[0]) } : UNKNOWN);
        break;
      }
      case OP.newarray: st.push(popN(i.args[0])); break;
      case OP.newfunction: st.push({ $fn: i.args[0] }); break;
      case OP.convert_d: case OP.coerce_s: case 0x73: case 0x74: case 0x82: case 0x80: break;   // conversions: the value stays
      case OP.setproperty: case OP.initproperty: {
        const v = pop(), target = pop();
        const n = abc.name(i.args[0]);
        if (v && typeof v === 'object' && v.$fn !== undefined && (n === 'factory' || n === 'defaultFactory')){ if (sel) on.factory?.(sel, n, v.$fn); break; }
        // a factory: this.x = v
        if (target === THIS && v !== UNKNOWN && n) out[n] = v;
        break;
      }
      case 0x2a: { const v = pop(); st.push(v, v); break; }                // dup
      case 0x29: pop(); break;                                             // pop
      case 0x2b: { const a = pop(), b = pop(); st.push(a, b); break; }    // swap
      case 0x41: {                                                         // call (function, receiver, args)
        const args = popN(i.args[0]); pop(); const f = pop();
        if (f === SETSTYLE && sel && typeof args[0] === 'string' && args[1] !== UNKNOWN) on.setStyle?.(sel, args[0], args[1]);
        st.push(UNKNOWN);
        break;
      }
      case OP.callproperty: case OP.callpropvoid: case 0x4c: case OP.constructprop: {
        const args = popN(i.args[1]); pop();
        if (abc.name(i.args[0]) === 'getStyleDeclaration' && typeof args[0] === 'string') sel = args[0];
        if (i.op !== OP.callpropvoid) st.push(UNKNOWN);
        break;
      }
      case OP.returnvoid: st.length = 0; break;     // (an early return: the rest of the method still runs here)
      default: break;
    }
  }
  return out;
}

// The battle report viewer's look (ui/ReportPage): WarReport.swf's own style sheet, pictures and fonts (Tahoma and
// Georgia), instead of the client's and Evony's skin.
export async function loadWarReportSkin(swf: Swf){
  const abcs = abcBlocks(swf.tags);
  registerClasses(swf, abcs.flatMap(a => a.classes));
  const s = extractStyles(abcs);
  for (const [sel, d] of s.defaults) defineStyles(sel, d, 'default');
  for (const [sel, d] of s.selectors) defineStyles(sel, d, 'css');
  dropFallback();
  void import('../ui/flex/scrollbars').then(m => m.installScrollbars()).catch(e => console.warn('scroll bars:', e));
  try { const { loadEmbeddedFonts } = await import('./fonts'); await loadEmbeddedFonts(swf); } catch (e){ console.warn('report fonts:', e); }
  stylesChanged();
  return s;
}

// Load the client's own defaults and, when the art cache has it, Evony's skin.
let loaded: Promise<void> | null = null;
export function loadSkin(clientSwf: Swf | null){
  if (!loaded) loaded = (async () => {
    if (clientSwf){
      try {
        const abcs = abcBlocks(clientSwf.tags);
        registerClasses(clientSwf, abcs.flatMap(a => a.classes));
        const s = extractStyles(abcs);
        for (const [sel, d] of s.defaults) defineStyles(sel, d, 'default');
        for (const [sel, d] of s.selectors) defineStyles(sel, d, 'css');
      } catch (e){ console.warn('client styles not read:', e); }
    }
    // (the skin comes in the background: the game can start in the fallback colours and repaint when it's here)
    const path = 'fla/skins/evonySkin.swf';
    void getSwf(path).then(skin => {
    if (skin){
      try {
        const abcs = abcBlocks(skin.tags);
        registerClasses(skin, abcs.flatMap(a => a.classes));
        const s = extractStyles(abcs);
        for (const [sel, d] of s.defaults) defineStyles(sel, d, 'default');
        for (const [sel, d] of s.selectors) defineStyles(sel, d, 'css');
        setSkinSwf(path);
        dropFallback();
        void import('../ui/flex/scrollbars').then(m => m.installScrollbars()).catch(e => console.warn('scroll bars:', e));
        // the skin's fonts (Trajan Pro for titles, DejaVu Sans for text), then a repaint with them
        void import('./fonts').then(m => m.loadEmbeddedFonts(skin)).then(n => { if (n.length){ console.info('fonts: ' + n.join(', ')); stylesChanged(); } });
        console.info(`skin: ${s.selectors.size} style declarations`);
      } catch (e){ console.warn('skin styles not read:', e); }
      stylesChanged();
    }
    });
    stylesChanged();
  })();
  return loaded;
}
