// Dev tool (not shipped): reads the decompiled Flash client's MXML views and writes their layouts as JSON for the
// new client's FlexView renderer. Only structure is kept: component types, ids, positions, sizes, styles, events,
// DataGrid columns and bindings (static Lang.msg keys, or the binding's expression for the window's code to supply).
// Texts are kept as Lang keys; the English comes from the player's own EvonyClient1921.swf at run time.
//
//   node tools/extract-layouts.mjs <decompiled scripts dir> <out dir>
import fs from 'node:fs';
import path from 'node:path';

const [, , SRC = '../decomp/scripts/scripts', OUT = 'src/layouts'] = process.argv;

// ---------- reading AS source ----------
// Index of the closing bracket matching the opener at i, skipping strings and comments.
function matchBracket(s, i){
  const open = s[i], close = { '(': ')', '{': '}', '[': ']' }[open];
  let depth = 0;
  for (let j = i; j < s.length; j++){
    const c = s[j];
    if (c === '"' || c === "'"){ j = skipString(s, j); continue; }
    if (c === '/' && s[j + 1] === '/'){ j = s.indexOf('\n', j); if (j < 0) return -1; continue; }
    if (c === '/' && s[j + 1] === '*'){ j = s.indexOf('*/', j) + 1; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']'){ depth--; if (depth === 0) return c === close ? j : -1; }
  }
  return -1;
}
function skipString(s, i){
  const q = s[i];
  for (let j = i + 1; j < s.length; j++){ if (s[j] === '\\') { j++; continue; } if (s[j] === q) return j; }
  return s.length;
}
// AS3 -> JS: drop type annotations from function signatures and var declarations.
function toJs(src){
  return src
    .replace(/function\s*\(([^)]*)\)\s*:\s*[\w.*<>]+/g, (m, params) => `function(${params.replace(/:\s*[\w.*<>]+/g, '')})`)
    .replace(/\bvar\s+(\w+)\s*:\s*[\w.*<>]+/g, 'var $1')
    .replace(/new\s+UIComponentDescriptor\s*\(/g, '__D(');
}

// A value the extractor can't know (a class, a constant, a call): kept as a reference by name.
const REF = Symbol('ref');
function symbolic(name){
  const f = function(...args){ return symbolic(`${name}(${args.map(show).join(',')})`); };
  return new Proxy(f, {
    get(t, k){
      if (k === REF) return name;
      if (k === Symbol.toPrimitive) return () => `{${name}}`;
      if (k === 'toJSON') return () => ({ $ref: name });
      if (typeof k === 'symbol') return undefined;
      return symbolic(`${name}.${String(k)}`);
    },
    apply(t, self, args){ return symbolic(`${name}(${args.map(show).join(',')})`); },
  });
}
const show = v => (v && v[REF]) ? v[REF] : JSON.stringify(v);

function evaluate(expr, extra = {}){
  const scope = new Proxy({ ...extra }, {
    has(t, k){ return typeof k === 'string' && !['undefined', 'NaN', 'Infinity', 'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'parseInt', 'parseFloat', 'JSON', 'isNaN'].includes(k); },
    get(t, k){ if (typeof k !== 'string') return undefined; if (k in t) return t[k]; return symbolic(k); },
  });
  return new Function('scope', `with (scope) { return (${expr}); }`)(scope);
}

// ---------- one view ----------
function readView(file){
  const s = fs.readFileSync(file, 'utf8');
  const pkg = (/^package\s+([\w.]*)/m.exec(s) || [])[1] || '';
  const cls = /public\s+class\s+(\w+)(?:\s+extends\s+([\w.]+))?/.exec(s);
  if (!cls) return null;
  const imports = {};
  for (const m of s.matchAll(/^\s*import\s+([\w.]+)\.(\w+);/gm)) imports[m[2]] = `${m[1]}.${m[2]}`;
  const owner = `${pkg ? pkg + '.' : ''}${cls[1]}`;
  // (an embedded asset "_embed_mxml_images_x_png_123" is the class "<owner>__embed_mxml_images_x_png_123")
  const full = n => n.startsWith('_embed_') ? `${owner}_${n}` : imports[n] || (fs.existsSync(path.join(path.dirname(file), n + '.as')) ? `${pkg ? pkg + '.' : ''}${n}` : n);
  // Methods of the class by name: body text (for DataGrid columns and item renderer factories).
  const methods = {};
  for (const m of s.matchAll(/(?:private|public|protected|internal)\s+function\s+(\w+)\s*\([^)]*\)\s*:\s*[\w.*]+\s*\{/g)){
    const open = m.index + m[0].length - 1, close = matchBracket(s, open);
    if (close > 0) methods[m[1]] = s.slice(open + 1, close);
  }
  const atM = /_documentDescriptor_(?:\s*:\s*UIComponentDescriptor)?\s*=\s*new UIComponentDescriptor\(/.exec(s);
  let root = null, error = null;
  if (atM){
    const open = atM.index + atM[0].length - 1, close = matchBracket(s, open);
    try {
      const D = d => d;
      const raw = evaluate(toJs(s.slice(open + 1, close)), { __D: D, Lang: { msg: (k, ...r) => ({ $lang: k, ...(r.length ? { args: r.map(show) } : {}) }) } });
      root = node(raw, full, methods, file);
    } catch (e){ error = e.message; }
  }
  // The constructor's own settings for the view itself: "this.width = 300;", "this.setStyle("k", v);".
  const self = { props: {}, styles: {}, events: {} };
  const ctor = methods[cls[1]] ?? (() => { const m = new RegExp(`public\\s+function\\s+${cls[1]}\\s*\\([^)]*\\)\\s*\\{`).exec(s); if (!m) return ''; const o = m.index + m[0].length - 1; return s.slice(o + 1, matchBracket(s, o)); })();
  // (without the descriptor itself, whose style factories also say "this.x = ...")
  let ctorBody = ctor;
  const dd = /_documentDescriptor_\s*=\s*new UIComponentDescriptor\(/.exec(ctorBody);
  if (dd){ const o = dd.index + dd[0].length - 1, c = matchBracket(ctorBody, o); if (c > 0) ctorBody = ctorBody.slice(0, dd.index) + ctorBody.slice(c + 1); }
  for (const m of ctorBody.matchAll(/^\s*this\.(\w+)\s*=\s*([^;]+);/gm)){
    if (/^_|^_document$/.test(m[1])) continue;
    try { self.props[m[1]] = JSON.parse(JSON.stringify(plain(evaluate(toJs(m[2]), { Lang: { msg: k => ({ $lang: k }) } }), full, methods))); } catch (e){ self.props[m[1]] = { $expr: m[2].trim() }; }
  }
  for (const m of ctorBody.matchAll(/this\.setStyle\("(\w+)",\s*([^;]+)\);/g)){
    try { self.styles[m[1]] = JSON.parse(JSON.stringify(plain(evaluate(toJs(m[2])), full, methods))); } catch (e){ self.styles[m[1]] = { $expr: m[2].trim() }; }
  }
  for (const m of ctorBody.matchAll(/this\.addEventListener\("(\w+)",\s*(\w+)\)/g)) self.events[m[1]] = m[2];
  return { name: `${pkg ? pkg + '.' : ''}${cls[1]}`, base: cls[2] ? full(cls[2]) : null, self, root, bindings: bindings(s), error };
}

// A DataGrid column or other "_X_SomethingN_i()" factory: its "_loc1_.prop = value;" statements.
function factory(body, full, methods){
  const out = {};
  if (!body) return out;
  // a literal list: "var _loc1_:Array = [null, null];" (filled by bindings) or "[{label: ...}]"
  const arr = /var\s+_loc1_\s*:\s*(?:Array|ArrayCollection)\s*=\s*(?:new ArrayCollection\()?(\[[\s\S]*?\])\)?;/.exec(body);
  if (arr){
    try { out.$array = JSON.parse(JSON.stringify(evaluate(toJs(arr[1]), { Lang: { msg: k => ({ $lang: k }) } }))); } catch (e){ out.$array = []; }
    return out;
  }
  const type = /var\s+_loc1_\s*:\s*(\w+)\s*=\s*new\s+(\w+)/.exec(body);
  if (type) out.$type = full(type[2]);
  for (const m of body.matchAll(/_loc1_\.(\w+)\s*=\s*([^;]+);/g)){
    const [, k, v] = m;
    const call = /^(?:this\.)?(_\w+_c|_\w+_i)\(\)$/.exec(v.trim());
    if (call){ out[k] = { ...factory(methods[call[1]], full, methods), ...(call[1].endsWith('_i') ? { $id: call[1].slice(0, -2) } : {}) }; continue; }
    try { out[k] = JSON.parse(JSON.stringify(evaluate(toJs(v), { Lang: { msg: (key) => ({ $lang: key }) } }))); }
    catch (e){ out[k] = { $expr: v.trim() }; }
  }
  // ClassFactory: generator = SomeClass
  const gen = /_loc1_\.generator\s*=\s*([\w.]+)/.exec(body);
  if (gen) out.$renderer = full(gen[1]);
  return out;
}

function node(d, full, methods, file){
  if (!d || typeof d !== 'object') return d;
  const out = { type: d.type && d.type[REF] ? full(d.type[REF]) : String(d.type) };
  if (d.id) out.id = d.id;
  if (d.events) out.events = { ...d.events };
  if (d.stylesFactory){ const st = {}; d.stylesFactory.call(st); out.styles = plain(st, full, methods); }
  if (d.effects) out.effects = d.effects;
  if (d.propertiesFactory){
    const p = d.propertiesFactory();
    const kids = p.childDescriptors; delete p.childDescriptors;
    out.props = plain(p, full, methods);
    if (kids) out.children = kids.map(k => node(k, full, methods, file));
  }
  return out;
}
// Props and styles: plain JSON, with class references and factory calls resolved where possible.
function plain(v, full, methods){
  if (v == null || typeof v !== 'object' && typeof v !== 'function') return v;
  if (v[REF]){
    const name = v[REF];
    const call = /^(_\w+_[ci])\(\)$/.exec(name);
    if (call && methods[call[1]]) return { ...factory(methods[call[1]], full, methods), ...(call[1].endsWith('_i') ? { $id: call[1].slice(0, -2) } : {}) };
    return { $ref: /^[A-Za-z_]\w*$/.test(name) ? full(name) : name };
  }
  if (Array.isArray(v)) return v.map(x => plain(x, full, methods));
  if (v.$lang) return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = plain(x, full, methods);
  return o;
}

// The binding list: each binding's destination ("_Barrack_Label1.text") and source, as a Lang key when it is
// exactly Lang.msg("key"), else the source expression.
function bindings(s){
  const out = [];
  const re = /new Binding\(this,function\(\)\s*:\s*[\w.*]+\s*\{/g;
  let m;
  while ((m = re.exec(s))){
    const open = m.index + m[0].length - 1, close = matchBracket(s, open);
    if (close < 0) break;
    const body = s.slice(open + 1, close);
    const rest = s.slice(close, close + 600);
    const dest = /,"([^"]+)"\)/.exec(rest);
    let src = /var _loc1_:\*\s*=\s*([\s\S]*?);\s*return _loc1_/.exec(body)?.[1] ?? /return\s+([\s\S]*?);\s*$/.exec(body.trim())?.[1] ?? body.trim();
    src = src.trim();
    const lang = /^Lang\.msg\("([^"]*)"\)$/.exec(src);
    if (dest) out.push(lang ? { to: dest[1], lang: lang[1] } : { to: dest[1], expr: src });
    re.lastIndex = close;
  }
  return out;
}

// ---------- all views ----------
const files = [];
const walk = dir => { for (const f of fs.readdirSync(dir, { withFileTypes: true })){ const p = path.join(dir, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.as') && !/WatcherSetupUtil/.test(f.name)) files.push(p); } };
for (const d of ['view', 'controls', 'com/evony/util']) if (fs.existsSync(path.join(SRC, d))) walk(path.join(SRC, d));
fs.mkdirSync(OUT, { recursive: true });
let ok = 0, bad = 0, none = 0;
const index = {};
const bases = {};
for (const f of files){
  const v = readView(f);
  if (!v) continue;
  if (v.base) bases[v.name] = v.base;
  if (!v.root && !v.bindings.length){ none++; continue; }
  if (v.error){ bad++; console.error(`${path.relative(SRC, f)}: ${v.error}`); }
  else ok++;
  fs.writeFileSync(path.join(OUT, v.name + '.json'), JSON.stringify(v));
  index[v.name] = { base: v.base, hasLayout: !!v.root };
}
fs.writeFileSync(path.join(OUT, '_index.json'), JSON.stringify(index, null, 1));
// every class's base class, so the renderer can find the Flex type under a view with no layout of its own
fs.writeFileSync(path.join(OUT, '..', 'data', 'bases.json'), JSON.stringify(bases));
console.log(`${ok} views, ${bad} with errors, ${none} without a layout`);
