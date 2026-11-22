// Dev tool: print functions of a decompiled AS file, without boilerplate.
//   node tools/asfn.mjs <file.as> [name|/regex/ ...]     (no names: list every function with its size)
import fs from 'node:fs';
const [, , file, ...names] = process.argv;
const s = fs.readFileSync(file, 'utf8');
const fns = [];
for (const m of s.matchAll(/(?:override\s+)?(?:private|public|protected|internal|mx_internal)\s+(?:static\s+)?function\s+(?:(get|set)\s+)?(\w+)\s*\(([^)]*)\)\s*(?::\s*[\w.*]+)?\s*\{/g)){
  const open = m.index + m[0].length - 1;
  let depth = 0, j = open;
  for (; j < s.length; j++){ const c = s[j]; if (c === '"' || c === "'"){ const q = c; for (j++; j < s.length && s[j] !== q; j++) if (s[j] === '\\') j++; continue; } if (c === '{') depth++; else if (c === '}'){ depth--; if (!depth) break; } }
  fns.push({ name: m[2], accessor: m[1] || '', head: m[0].replace(/\s*\{$/, '').trim(), body: s.slice(open, j + 1), lines: s.slice(open, j + 1).split('\n').length });
}
const boring = f => /^(get|set)$/.test(f.accessor) && /_bindingEventDispatcher|PropertyChangeEvent|return this\._\d+/.test(f.body) && f.lines < 14;
if (!names.length){ for (const f of fns) if (!boring(f) && !/^_.*_(i|c)$|bindingsSetup|bindingExprs|watcherSetupUtil/.test(f.name)) console.log(`${f.lines}\t${f.head}`); }
else for (const n of names){
  const re = n.startsWith('/') ? new RegExp(n.slice(1, -1)) : null;
  for (const f of fns) if (re ? re.test(f.name) : f.name === n) console.log(`${f.head}\n${f.body.split('\n').filter(l => l.trim()).map(l => l.replace(/^      /, '')).join('\n')}\n`);
}
