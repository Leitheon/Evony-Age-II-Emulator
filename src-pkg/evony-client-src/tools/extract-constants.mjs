// Dev tool (not shipped): the decompiled client's static constants (TFConstants.T_PEASANTS = 2, ...) as JSON, so
// the layouts' binding expressions can be evaluated as the Flash client evaluated them.
//   node tools/extract-constants.mjs <decompiled scripts dir> <out.json>
import fs from 'node:fs';
import path from 'node:path';
const [, , SRC = '../decomp/scripts/scripts', OUT = 'src/data/constants.json'] = process.argv;
const out = {};
const walk = dir => { for (const f of fs.readdirSync(dir, { withFileTypes: true })){ const p = path.join(dir, f.name); if (f.isDirectory()){ if (!/^(mx|flash|adobe)$/.test(f.name)) walk(p); } else if (f.name.endsWith('.as')) read(p); } };
function read(file){
  const s = fs.readFileSync(file, 'utf8');
  const cls = /public\s+(?:final\s+)?class\s+(\w+)/.exec(s); if (!cls) return;
  const consts = {};
  for (const m of s.matchAll(/public\s+static\s+(?:const|var)\s+(\w+)\s*:\s*(int|uint|Number|String|Boolean)\s*=\s*([^;]+);/g)){
    const raw = m[3].trim();
    let v;
    if (/^-?(0x[0-9a-f]+|\d+(\.\d+)?(e-?\d+)?)$/i.test(raw)) v = Number(raw);
    else if (/^"([^"\\]|\\.)*"$/.test(raw)) v = JSON.parse(raw);
    else if (raw === 'true' || raw === 'false') v = raw === 'true';
    else continue;
    consts[m[1]] = v;
  }
  if (Object.keys(consts).length){ out[cls[1]] = Object.assign(out[cls[1]] || {}, consts); }
}
walk(SRC);
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(Object.keys(out).length, 'classes,', Object.values(out).reduce((a, o) => a + Object.keys(o).length, 0), 'constants,', fs.statSync(OUT).size, 'bytes');
