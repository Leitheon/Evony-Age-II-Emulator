// A small Flash renderer for art: draws SWF shapes (solid, gradient and bitmap fills, lines) and sprite timelines
// (the PlaceObject/RemoveObject display list, frame by frame) into canvases. Enough for Evony's art libraries:
// buildings, the city floor tiles, map art and skin pieces. No ActionScript; nested sprites run on the parent's
// frame count. Named children ("pos0"...) are reported so the views can find the positions the art marks.
import { Swf, BitReader, canvas } from '../data/swf';

export type Matrix = [number, number, number, number, number, number];   // a b c d tx ty (pixels)
export type CX = [number, number, number, number, number, number, number, number];   // rm gm bm am ra ga ba aa
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const NO_CX: CX = [1, 1, 1, 1, 0, 0, 0, 0];

export const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const mulCx = (a: CX, b: CX): CX => [a[0] * b[0], a[1] * b[1], a[2] * b[2], a[3] * b[3], a[4] * b[0] + b[4], a[5] * b[1] + b[5], a[6] * b[2] + b[6], a[7] * b[3] + b[7]];

// ---------- records ----------
class R extends BitReader {
  constructor(private u: Uint8Array, p: number){ super(u, p); }
  u8(){ this.align(); const v = this.u[this.offset]; this.skip(1); return v; }
  u16(){ this.align(); const o = this.offset; const v = this.u[o] | this.u[o + 1] << 8; this.skip(2); return v; }
  u32(){ this.align(); const o = this.offset; const v = (this.u[o] | this.u[o + 1] << 8 | this.u[o + 2] << 16 | this.u[o + 3] << 24) >>> 0; this.skip(4); return v; }
  skip(n: number){ (this as any).pos += n; }
  str(){ this.align(); let o = this.offset, e = o; while (this.u[e] !== 0 && e < this.u.length) e++; const s = new TextDecoder().decode(this.u.subarray(o, e)); (this as any).pos = e + 1; return s; }
  rect(){ this.align(); const n = this.read(5); const r = { xmin: this.signed(n) / 20, xmax: this.signed(n) / 20, ymin: this.signed(n) / 20, ymax: this.signed(n) / 20 }; this.align(); return r; }
  matrix(): Matrix {
    this.align();
    let a = 1, b = 0, c = 0, d = 1;
    if (this.read(1)){ const n = this.read(5); a = this.fixed(n); d = this.fixed(n); }
    if (this.read(1)){ const n = this.read(5); b = this.fixed(n); c = this.fixed(n); }
    const n = this.read(5); const tx = this.signed(n) / 20, ty = this.signed(n) / 20;
    this.align();
    return [a, b, c, d, tx, ty];
  }
  rgb(alpha: boolean){ const r = this.u8(), g = this.u8(), b = this.u8(); const a = alpha ? this.u8() : 255; return [r, g, b, a] as [number, number, number, number]; }
  cxform(alpha: boolean): CX {
    this.align();
    const hasAdd = this.read(1), hasMul = this.read(1), n = this.read(4);
    const m = [1, 1, 1, 1], a = [0, 0, 0, 0];
    if (hasMul){ m[0] = this.signed(n) / 256; m[1] = this.signed(n) / 256; m[2] = this.signed(n) / 256; if (alpha) m[3] = this.signed(n) / 256; }
    if (hasAdd){ a[0] = this.signed(n); a[1] = this.signed(n); a[2] = this.signed(n); if (alpha) a[3] = this.signed(n); }
    this.align();
    return [m[0], m[1], m[2], m[3], a[0], a[1], a[2], a[3]];
  }
}

interface Fill { type: number; color?: [number, number, number, number]; matrix?: Matrix; stops?: Array<[number, [number, number, number, number]]>; spread?: number; focal?: number; bitmap?: number }
interface Line { width: number; color: [number, number, number, number]; fill?: Fill }
type Seg = { x0: number; y0: number; x1: number; y1: number; cx?: number; cy?: number };
interface Group { fills: Fill[]; lines: Line[]; fillSegs: Map<number, Seg[]>; lineSegs: Map<number, Seg[][]> }
export interface ShapeDef { kind: 'shape'; id: number; bounds: { xmin: number; xmax: number; ymin: number; ymax: number }; groups: Group[] }
export interface Placement { depth: number; char: number; matrix: Matrix; cx: CX; name?: string; clipDepth?: number; ratio?: number }
export interface SpriteDef { kind: 'sprite'; id: number; frames: Placement[][]; labels: Map<string, number> }

function fillStyle(r: R, shape: number): Fill {
  const type = r.u8(), f: Fill = { type };
  if (type === 0x00) f.color = r.rgb(shape >= 3);
  else if (type === 0x10 || type === 0x12 || type === 0x13){
    f.matrix = r.matrix();
    const spread = r.read(2); r.read(2); const n = r.read(4);
    f.spread = spread; f.stops = [];
    for (let i = 0; i < n; i++){ const ratio = r.u8(); f.stops.push([ratio / 255, r.rgb(shape >= 3)]); }
    if (type === 0x13) f.focal = (r.u16() << 16 >> 16) / 256;
  } else if (type >= 0x40 && type <= 0x43){ f.bitmap = r.u16(); f.matrix = r.matrix(); }
  return f;
}
function styles(r: R, shape: number){
  let n = r.u8(); if (n === 0xff && shape >= 2) n = r.u16();
  const fills: Fill[] = []; for (let i = 0; i < n; i++) fills.push(fillStyle(r, shape));
  let m = r.u8(); if (m === 0xff) m = r.u16();
  const lines: Line[] = [];
  for (let i = 0; i < m; i++){
    const width = r.u16() / 20;
    if (shape === 4){
      r.read(2); const join = r.read(2); const hasFill = r.read(1); r.read(3); r.read(5); r.read(1); r.read(2);
      if (join === 2) r.u16();
      if (hasFill){ const fill = fillStyle(r, shape); lines.push({ width, color: fill.color ?? [0, 0, 0, 255], fill }); }
      else lines.push({ width, color: r.rgb(true) });
    } else lines.push({ width, color: r.rgb(shape >= 3) });
  }
  return { fills, lines, fillBits: r.read(4), lineBits: r.read(4) };
}

export function parseShape(code: number, data: Uint8Array): ShapeDef {
  const shape = code === 2 ? 1 : code === 22 ? 2 : code === 32 ? 3 : 4;
  const r = new R(data, 0);
  const id = r.u16(), bounds = r.rect();
  if (shape === 4){ r.rect(); r.u8(); }
  let st = styles(r, shape);
  const groups: Group[] = [];
  let g: Group = { fills: st.fills, lines: st.lines, fillSegs: new Map(), lineSegs: new Map() };
  groups.push(g);
  let x = 0, y = 0, f0 = 0, f1 = 0, ln = 0;
  let curLine: Seg[] | null = null;
  const add = (s: Seg) => {
    if (f0){ let l = g.fillSegs.get(f0); if (!l) g.fillSegs.set(f0, l = []); l.push({ x0: s.x1, y0: s.y1, x1: s.x0, y1: s.y0, cx: s.cx, cy: s.cy }); }
    if (f1){ let l = g.fillSegs.get(f1); if (!l) g.fillSegs.set(f1, l = []); l.push(s); }
    if (ln){ if (!curLine){ curLine = []; let l = g.lineSegs.get(ln); if (!l) g.lineSegs.set(ln, l = []); l.push(curLine); } curLine.push(s); }
  };
  for (;;){
    if (r.read(1) === 0){
      const newStyles = r.read(1), lineS = r.read(1), fill1S = r.read(1), fill0S = r.read(1), moveTo = r.read(1);
      if (!newStyles && !lineS && !fill1S && !fill0S && !moveTo) break;
      curLine = null;
      if (moveTo){ const n = r.read(5); x = r.signed(n) / 20; y = r.signed(n) / 20; }
      if (fill0S) f0 = r.read(st.fillBits);
      if (fill1S) f1 = r.read(st.fillBits);
      if (lineS) ln = r.read(st.lineBits);
      if (newStyles){
        st = styles(r, shape);
        g = { fills: st.fills, lines: st.lines, fillSegs: new Map(), lineSegs: new Map() };
        groups.push(g);
      }
    } else if (r.read(1) === 1){
      const n = r.read(4) + 2; let dx = 0, dy = 0;
      if (r.read(1)){ dx = r.signed(n); dy = r.signed(n); } else if (r.read(1)) dy = r.signed(n); else dx = r.signed(n);
      const nx = x + dx / 20, ny = y + dy / 20; add({ x0: x, y0: y, x1: nx, y1: ny }); x = nx; y = ny;
    } else {
      const n = r.read(4) + 2;
      const cx = x + r.signed(n) / 20, cy = y + r.signed(n) / 20, ax = cx + r.signed(n) / 20, ay = cy + r.signed(n) / 20;
      add({ x0: x, y0: y, x1: ax, y1: ay, cx, cy }); x = ax; y = ay;
    }
  }
  return { kind: 'shape', id, bounds, groups };
}

// A SWF's own (main) timeline as a sprite, from its top-level tags (a movie the client loaded and drove by code)
export function spriteFromTags(id: number, tags: Array<{ code: number; data: Uint8Array }>): SpriteDef {
  const frames: Placement[][] = [], labels = new Map<string, number>();
  const list = new Map<number, Placement>();
  for (const { code, data: t } of tags){
    if (code === 1){ frames.push([...list.values()].sort((a, b) => a.depth - b.depth)); }
    else if (code === 43){ let e = 0; while (t[e]) e++; labels.set(new TextDecoder().decode(t.subarray(0, e)), frames.length); }
    else if (code === 26 || code === 70) place(t, code === 70, list);
    else if (code === 28) list.delete(t[0] | t[1] << 8);
    else if (code === 5) list.delete(t[2] | t[3] << 8);
    else if (code === 4){ const r = new R(t, 0); const char = r.u16(), depth = r.u16(); list.set(depth, { depth, char, matrix: r.matrix(), cx: NO_CX }); }
  }
  if (!frames.length) frames.push([...list.values()]);
  return { kind: 'sprite', id, frames, labels };
}

export function parseSprite(data: Uint8Array): SpriteDef {
  const id = data[0] | data[1] << 8;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let p = 4;
  const frames: Placement[][] = [], labels = new Map<string, number>();
  const list = new Map<number, Placement>();
  while (p + 2 <= data.length){
    const head = dv.getUint16(p, true); p += 2;
    const code = head >> 6; let len = head & 0x3f;
    if (len === 0x3f){ len = dv.getUint32(p, true); p += 4; }
    const t = data.subarray(p, p + len); p += len;
    if (code === 0) break;
    if (code === 1){ frames.push([...list.values()].sort((a, b) => a.depth - b.depth)); }
    else if (code === 43){ let e = 0; while (t[e]) e++; labels.set(new TextDecoder().decode(t.subarray(0, e)), frames.length); }
    else if (code === 26 || code === 70) place(t, code === 70, list);
    else if (code === 28) list.delete(t[0] | t[1] << 8);
    else if (code === 5) list.delete(t[2] | t[3] << 8);
    else if (code === 4){ const r = new R(t, 0); const char = r.u16(), depth = r.u16(); list.set(depth, { depth, char, matrix: r.matrix(), cx: NO_CX }); }
  }
  if (!frames.length) frames.push([...list.values()]);
  return { kind: 'sprite', id, frames, labels };
}
function place(t: Uint8Array, v3: boolean, list: Map<number, Placement>){
  const r = new R(t, 0);
  const f = r.u8(), f2 = v3 ? r.u8() : 0;
  const depth = r.u16();
  // (a class name: HasClassName, or an image placed by class, HasImage without a character id; the SWF spec says
  // "and HasCharacter", but Flash writes it the other way round, as Ruffle reads it)
  if (v3 && ((f2 & 0x08) || ((f2 & 0x10) && !(f & 0x02)))) r.str();
  const old = list.get(depth);
  const move = f & 0x01, hasChar = f & 0x02;
  const p: Placement = move && old ? { ...old } : { depth, char: 0, matrix: IDENTITY, cx: NO_CX };
  if (hasChar){ p.char = r.u16(); if (!move || !old){ p.matrix = IDENTITY; p.cx = NO_CX; } }
  if (f & 0x04) p.matrix = r.matrix();
  if (f & 0x08) p.cx = r.cxform(true);
  if (f & 0x10) p.ratio = r.u16();
  if (f & 0x20) p.name = r.str();
  if (f & 0x40) p.clipDepth = r.u16();
  if (p.char) list.set(depth, p);
}

// ---------- a SWF's symbols ----------
export class Library {
  private defs = new Map<number, ShapeDef | SpriteDef | null>();
  private bitmaps = new Map<number, HTMLCanvasElement | null>();
  constructor(readonly swf: Swf){}

  // The SWF's main timeline, as sprite 0 (draw, render and bounds work on it like any sprite)
  mainTimeline(): SpriteDef {
    let d = this.defs.get(0) as SpriteDef | undefined;
    if (!d){ d = spriteFromTags(0, this.swf.tags); this.defs.set(0, d); }
    return d;
  }
  def(id: number): ShapeDef | SpriteDef | null {
    if (this.defs.has(id)) return this.defs.get(id)!;
    const t = this.swf.chars.get(id); let d: ShapeDef | SpriteDef | null = null;
    try {
      if (t && (t.code === 2 || t.code === 22 || t.code === 32 || t.code === 83)) d = parseShape(t.code, t.data);
      else if (t && t.code === 39) d = parseSprite(t.data);
    } catch (e){ console.warn(`symbol ${id}:`, e); }
    this.defs.set(id, d); return d;
  }
  // Every bitmap a symbol uses, decoded (drawing is synchronous; call this first).
  async prepare(id: number, seen = new Set<number>()): Promise<void> {
    if (seen.has(id)) return; seen.add(id);
    if (this.swf.isBitmap(id)){ if (!this.bitmaps.has(id)) this.bitmaps.set(id, await this.swf.bitmap(id)); return; }
    const d = this.def(id); if (!d) return;
    if (d.kind === 'shape'){ for (const g of d.groups) for (const f of g.fills) if (f.bitmap !== undefined && f.bitmap !== 0xffff) await this.prepare(f.bitmap, seen); }
    else for (const fr of d.frames) for (const pl of fr) await this.prepare(pl.char, seen);
  }
  frameCount(id: number){ const d = this.def(id); return d?.kind === 'sprite' ? d.frames.length : 1; }

  // The bounds of a symbol's frame, in its own coordinates.
  bounds(id: number, frame = 0, m: Matrix = IDENTITY, depth = 0): { xmin: number; ymin: number; xmax: number; ymax: number } | null {
    if (depth > 30) return null;
    if (this.swf.isBitmap(id)){ const c = this.bitmaps.get(id); if (!c) return null; return box([[0, 0], [c.width, 0], [0, c.height], [c.width, c.height]], m); }
    const d = this.def(id); if (!d) return null;
    if (d.kind === 'shape'){ const b = d.bounds; return box([[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmin, b.ymax], [b.xmax, b.ymax]], m); }
    const fr = d.frames[Math.min(frame, d.frames.length - 1)] ?? [];
    let out: any = null;
    for (const pl of fr){
      if (pl.clipDepth) continue;
      const b = this.bounds(pl.char, frame % Math.max(1, this.frameCount(pl.char)), mul(m, pl.matrix), depth + 1);
      if (b) out = out ? { xmin: Math.min(out.xmin, b.xmin), ymin: Math.min(out.ymin, b.ymin), xmax: Math.max(out.xmax, b.xmax), ymax: Math.max(out.ymax, b.ymax) } : b;
    }
    return out;
  }
  // Named children of a sprite's frame ("pos0"...), with their matrices.
  named(id: number, frame = 0): Map<string, Placement> {
    const d = this.def(id), out = new Map<string, Placement>();
    if (d?.kind === 'sprite') for (const pl of d.frames[Math.min(frame, d.frames.length - 1)] ?? []) if (pl.name) out.set(pl.name, pl);
    return out;
  }

  draw(g: CanvasRenderingContext2D, id: number, frame: number, m: Matrix, cx: CX = NO_CX, depth = 0){
    if (depth > 30) return;
    if (this.swf.isBitmap(id)){ const c = this.bitmaps.get(id); if (c){ g.save(); g.setTransform(...m); tinted(g, cx); g.drawImage(c, 0, 0); g.restore(); } return; }
    const d = this.def(id); if (!d) return;
    if (d.kind === 'shape'){ this.drawShape(g, d, m, cx); return; }
    const fr = d.frames[Math.min(frame, d.frames.length - 1)] ?? [];
    let clipUntil = -1;
    for (const pl of fr){
      if (pl.clipDepth){ // a mask: clip the layers up to clipDepth to it
        g.save(); clipUntil = pl.clipDepth;
        this.clip(g, pl.char, mul(m, pl.matrix));
        continue;
      }
      if (clipUntil >= 0 && pl.depth > clipUntil){ g.restore(); clipUntil = -1; }
      const sub = this.frameCount(pl.char);
      this.draw(g, pl.char, frame % Math.max(1, sub), mul(m, pl.matrix), mulCx(pl.cx, cx), depth + 1);
    }
    if (clipUntil >= 0) g.restore();
  }
  private clip(g: CanvasRenderingContext2D, id: number, m: Matrix){
    const d = this.def(id); if (!d || d.kind !== 'shape'){ return; }
    g.setTransform(...m);
    const path = new Path2D();
    for (const grp of d.groups) for (const segs of grp.fillSegs.values()) contour(path, segs);
    g.clip(path);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  private drawShape(g: CanvasRenderingContext2D, s: ShapeDef, m: Matrix, cx: CX){
    // Fills that follow one another with the same paint (a 9-slice skin is nine rectangles cut from one picture) are
    // filled as one path: filled one by one, the anti-aliased edges they share would leave hairline gaps, which
    // Flash's rasterizer never showed.
    let run: { key: string; f: Fill; path: Path2D } | null = null;
    const flush = () => {
      if (!run) return;
      g.save(); g.setTransform(...m);
      g.fillStyle = this.paint(g, run.f, cx);
      g.fill(run.path, 'nonzero');
      g.restore(); run = null;
    };
    for (const grp of s.groups){
      for (const [i, segs] of grp.fillSegs){
        const f = grp.fills[i - 1]; if (!f) continue;
        const one = new Path2D(); contour(one, segs);
        // (a fill with holes is drawn by itself with the even-odd rule, as before)
        if (hasHoles(segs)){
          flush();
          g.save(); g.setTransform(...m); g.fillStyle = this.paint(g, f, cx); g.fill(one, 'evenodd'); g.restore();
          continue;
        }
        const key = fillKey(f);
        if (!run || run.key !== key){ flush(); run = { key, f, path: new Path2D() }; }
        run.path.addPath(one);
      }
      if (grp.lineSegs.size) flush();
      for (const [i, runs] of grp.lineSegs){
        const l = grp.lines[i - 1]; if (!l) continue;
        g.save(); g.setTransform(...m);
        g.strokeStyle = css(l.color, cx); g.lineWidth = Math.max(l.width, 1 / Math.hypot(m[0], m[1]) || 1); g.lineCap = 'round'; g.lineJoin = 'round';
        const path = new Path2D();
        for (const run of runs){ path.moveTo(run[0].x0, run[0].y0); for (const sg of run) sg.cx !== undefined ? path.quadraticCurveTo(sg.cx, sg.cy!, sg.x1, sg.y1) : path.lineTo(sg.x1, sg.y1); }
        g.stroke(path); g.restore();
      }
    }
    flush();
  }
  private paint(g: CanvasRenderingContext2D, f: Fill, cx: CX): string | CanvasGradient | CanvasPattern {
    if (f.type === 0x00) return css(f.color!, cx);
    if (f.stops){
      // gradients are drawn in a -819.2..819.2 square, placed by the fill's matrix
      const m = f.matrix!;
      const map = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      let grad: CanvasGradient;
      if (f.type === 0x10){ const [x0, y0] = map(-819.2, 0), [x1, y1] = map(819.2, 0); grad = g.createLinearGradient(x0, y0, x1, y1); }
      else { const [x0, y0] = map(0, 0), [x1, y1] = map(819.2, 0), [x2, y2] = map(0, 819.2); grad = g.createRadialGradient(x0, y0, 0, x0, y0, Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x0, y2 - y0))); }
      for (const [r, c] of f.stops) grad.addColorStop(Math.max(0, Math.min(1, r)), css(c, cx));
      return grad;
    }
    if (f.bitmap !== undefined){
      const c = this.bitmaps.get(f.bitmap);
      if (!c) return 'rgba(0,0,0,0)';
      const pat = g.createPattern(c, f.type === 0x40 || f.type === 0x42 ? 'repeat' : 'no-repeat')!;
      // bitmap fill matrices are in twips per pixel
      const m = f.matrix!;
      pat.setTransform(new DOMMatrix([m[0] / 20, m[1] / 20, m[2] / 20, m[3] / 20, m[4], m[5]]));
      return pat;
    }
    return 'rgba(0,0,0,0)';
  }

  // A mask shape as Flash used it: only its outline counts (the fills' colours and alpha don't, nor its lines), so
  // it's drawn solid white.
  renderMask(id: number, scale = 1, pad = 1): { canvas: HTMLCanvasElement; ox: number; oy: number } | null {
    const d = this.def(id); if (!d || d.kind !== 'shape') return null;
    const b = this.bounds(id, 0); if (!b) return null;
    const w = Math.ceil((b.xmax - b.xmin) * scale) + 2 * pad, h = Math.ceil((b.ymax - b.ymin) * scale) + 2 * pad;
    if (w <= 2 * pad || h <= 2 * pad || w > 8192 || h > 8192) return null;
    const c = canvas(w, h), g = c.getContext('2d')!;
    const ox = -b.xmin * scale + pad, oy = -b.ymin * scale + pad;
    g.setTransform(scale, 0, 0, scale, ox, oy); g.fillStyle = '#fff';
    for (const grp of d.groups) for (const segs of grp.fillSegs.values()){ const path = new Path2D(); contour(path, segs); g.fill(path, 'evenodd'); }
    return { canvas: c, ox, oy };
  }

  // A frame drawn into a new canvas at a scale: the canvas and where the symbol's origin is in it.
  render(id: number, frame = 0, scale = 1, pad = 1): { canvas: HTMLCanvasElement; ox: number; oy: number } | null {
    const b = this.bounds(id, frame); if (!b) return null;
    const w = Math.ceil((b.xmax - b.xmin) * scale) + 2 * pad, h = Math.ceil((b.ymax - b.ymin) * scale) + 2 * pad;
    if (w <= 2 * pad || h <= 2 * pad || w > 8192 || h > 8192) return null;
    const c = canvas(w, h), g = c.getContext('2d')!;
    const ox = -b.xmin * scale + pad, oy = -b.ymin * scale + pad;
    this.draw(g, id, frame, [scale, 0, 0, scale, ox, oy]);
    return { canvas: c, ox, oy };
  }
}

function box(pts: number[][], m: Matrix){
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  for (const [x, y] of pts){ const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; xmin = Math.min(xmin, X); xmax = Math.max(xmax, X); ymin = Math.min(ymin, Y); ymax = Math.max(ymax, Y); }
  return { xmin, ymin, xmax, ymax };
}
// Chain one fill's edges into closed contours (edges meet end to start).
function contour(path: Path2D, segs: Seg[]){
  const key = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const byStart = new Map<string, Seg[]>();
  for (const s of segs){ const k = key(s.x0, s.y0); let l = byStart.get(k); if (!l) byStart.set(k, l = []); l.push(s); }
  const used = new Set<Seg>();
  for (const s0 of segs){
    if (used.has(s0)) continue;
    path.moveTo(s0.x0, s0.y0);
    let s: Seg | undefined = s0;
    while (s && !used.has(s)){
      used.add(s);
      s.cx !== undefined ? path.quadraticCurveTo(s.cx, s.cy!, s.x1, s.y1) : path.lineTo(s.x1, s.y1);
      const next: Seg[] | undefined = byStart.get(key(s.x1, s.y1));
      s = next?.find(n => !used.has(n));
    }
    path.closePath();
  }
}
// What a fill paints with, to tell fills that can be drawn together
function fillKey(f: Fill){ return JSON.stringify([f.type, f.color, f.bitmap, f.matrix, f.stops]); }
// A fill whose edges make more than one closed contour may have holes (evenodd); it's drawn on its own
function hasHoles(segs: Seg[]){
  let starts = 0;
  const end = new Set(segs.map(s => `${Math.round(s.x1 * 20)},${Math.round(s.y1 * 20)}`));
  for (const s of segs) if (!end.has(`${Math.round(s.x0 * 20)},${Math.round(s.y0 * 20)}`)) starts++;
  return contourCount(segs) > 1 || starts > 0;
}
function contourCount(segs: Seg[]){
  const key = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const byStart = new Map<string, Seg[]>();
  for (const s of segs){ const k = key(s.x0, s.y0); let l = byStart.get(k); if (!l) byStart.set(k, l = []); l.push(s); }
  const used = new Set<Seg>(); let n = 0;
  for (const s0 of segs){
    if (used.has(s0)) continue; n++;
    let s: Seg | undefined = s0;
    while (s && !used.has(s)){ used.add(s); s = byStart.get(key(s.x1, s.y1))?.find(x => !used.has(x)); }
  }
  return n;
}
function css(c: [number, number, number, number], cx: CX){
  const r = Math.max(0, Math.min(255, c[0] * cx[0] + cx[4])), g = Math.max(0, Math.min(255, c[1] * cx[1] + cx[5])), b = Math.max(0, Math.min(255, c[2] * cx[2] + cx[6]));
  const a = Math.max(0, Math.min(255, c[3] * cx[3] + cx[7])) / 255;
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}
function tinted(g: CanvasRenderingContext2D, cx: CX){ if (cx[3] !== 1 || cx[7] !== 0) g.globalAlpha *= Math.max(0, Math.min(1, cx[3] + cx[7] / 255)); }
