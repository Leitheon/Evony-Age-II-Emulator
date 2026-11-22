// The fonts Evony's skin embeds (DejaVuSans and TrajanPro, normal and bold), turned into web fonts at run time:
// each DefineFont3's glyph outlines, advances and character codes become an OpenType font (opentype.js) that the
// page then uses under the same family names the styles ask for.
import { Font, Glyph, Path } from 'opentype.js';
import { BitReader, type Swf } from '../data/swf';

interface FontDef { name: string; bold: boolean; italic: boolean; glyphs: Array<{ code: number; advance: number; path: Path }>; ascent: number; descent: number }

// DefineFont3 (all units are 1/20 of the 1024 em square: divided by 20 here)
function parseFont3(d: Uint8Array): FontDef | null {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const flags = d[2], nameLen = d[4];
  const name = new TextDecoder().decode(d.subarray(5, 5 + nameLen)).replace(/\0+$/, '').trim();
  let p = 5 + nameLen;
  const n = dv.getUint16(p, true); p += 2;
  const wideOffsets = !!(flags & 0x08), wideCodes = !!(flags & 0x04), hasLayout = !!(flags & 0x80);
  const tableStart = p, offsets: number[] = [];
  for (let i = 0; i < n; i++){ offsets.push(wideOffsets ? dv.getUint32(p, true) : dv.getUint16(p, true)); p += wideOffsets ? 4 : 2; }
  const codeOffset = wideOffsets ? dv.getUint32(p, true) : dv.getUint16(p, true);
  const codeStart = tableStart + codeOffset;
  const codes: number[] = [];
  let q = codeStart;
  for (let i = 0; i < n; i++){ codes.push(wideCodes ? dv.getUint16(q, true) : d[q]); q += wideCodes ? 2 : 1; }
  let ascent = 800, descent = 224;
  const adv: number[] = new Array(n).fill(0);
  if (hasLayout){
    ascent = dv.getUint16(q, true) / 20; descent = dv.getUint16(q + 2, true) / 20; q += 6;
    for (let i = 0; i < n; i++){ adv[i] = dv.getInt16(q, true) / 20; q += 2; }
  }
  const glyphs: FontDef['glyphs'] = [];
  for (let i = 0; i < n; i++){
    const start = tableStart + offsets[i], end = i + 1 < n ? tableStart + offsets[i + 1] : codeStart;
    glyphs.push({ code: codes[i], advance: adv[i], path: glyphPath(d.subarray(start, end)) });
  }
  return { name, bold: !!(flags & 0x01), italic: !!(flags & 0x02), glyphs, ascent, descent };
}

// A glyph's SHAPE: style changes (moves) and edges; y flips (SWF y runs down from the baseline).
function glyphPath(data: Uint8Array): Path {
  const path = new Path();
  if (data.length < 1) return path;
  const r = new BitReader(data, 0);
  let fillBits = r.read(4), lineBits = r.read(4);
  let x = 0, y = 0, open = false;
  const S = 1 / 20, Y = (v: number) => -v * S;
  for (let guard = 0; guard < 100000; guard++){
    const isEdge = r.read(1);
    if (!isEdge){
      const f = r.read(5);
      if (f === 0) break;
      if (f & 0x01){ const nb = r.read(5); x = r.signed(nb); y = r.signed(nb); if (open) path.close(); path.moveTo(x * S, Y(y)); open = true; }
      if (f & 0x02) r.read(fillBits);
      if (f & 0x04) r.read(fillBits);
      if (f & 0x08) r.read(lineBits);
      if (f & 0x10){ fillBits = r.read(4); lineBits = r.read(4); }   // (new styles don't occur in glyphs)
      continue;
    }
    const straight = r.read(1), nb = r.read(4) + 2;
    if (straight){
      const general = r.read(1);
      let dx = 0, dy = 0;
      if (general){ dx = r.signed(nb); dy = r.signed(nb); }
      else if (r.read(1)) dy = r.signed(nb); else dx = r.signed(nb);
      if (!open){ path.moveTo(x * S, Y(y)); open = true; }
      x += dx; y += dy; path.lineTo(x * S, Y(y));
    } else {
      const cx = x + r.signed(nb), cy = y + r.signed(nb), ax = cx + r.signed(nb), ay = cy + r.signed(nb);
      if (!open){ path.moveTo(x * S, Y(y)); open = true; }
      path.quadraticCurveTo(cx * S, Y(cy), ax * S, Y(ay)); x = ax; y = ay;
    }
  }
  if (open) path.close();
  return path;
}

const done = new WeakSet<Swf>();
// The font families the client SWF embeds (Flash drew text in any other font with the system's, a "device font").
export const embeddedFamilies = new Set<string>();
// Every DefineFont3 in a SWF, as a loaded web font. Resolves once they're usable.
export async function loadEmbeddedFonts(swf: Swf): Promise<string[]> {
  if (done.has(swf)) return []; done.add(swf);
  const names: string[] = [];
  for (const t of swf.tags){
    if (t.code !== 75) continue;
    try {
      const f = parseFont3(t.data); if (!f || !f.glyphs.length) continue;
      const glyphs = [new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() })];
      const seen = new Set<number>();
      for (const g of f.glyphs){ if (!g.code || seen.has(g.code)) continue; seen.add(g.code); glyphs.push(new Glyph({ name: 'g' + g.code, unicode: g.code, advanceWidth: Math.round(g.advance), path: g.path })); }
      const font = new Font({ familyName: f.name, styleName: f.bold ? 'Bold' : 'Regular', unitsPerEm: 1024, ascender: Math.round(f.ascent), descender: -Math.round(f.descent), glyphs });
      const face = new FontFace(f.name, font.toArrayBuffer(), { weight: f.bold ? 'bold' : 'normal', style: f.italic ? 'italic' : 'normal' });
      await face.load();
      (document.fonts as any).add(face);
      names.push(`${f.name}${f.bold ? ' bold' : ''}`); embeddedFamilies.add(f.name);
    } catch (e){ console.warn('embedded font not loaded:', e); }
  }
  return names;
}
