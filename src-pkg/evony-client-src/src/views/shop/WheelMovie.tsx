// The Wheel of Fortune's board, drawn from the art cache's fla/dynamic/turnTable.swf as the Flash client showed it.
// That SWF is a movie with its own code (turnTable_fla.MainTimeline), which this file follows:
//   startTurnTable(id, count, ids, counts, kind1, kind2, kind3, kind4): kinds 2-4 are shuffled and the 24 tiles
//   (small1_mc .. small24_mc, one symbol whose frames are labelled by item id, with a count text) are filled in kind
//   order; then on every frame (15 a second) the selector (select2_mc) moves on one tile round the board (numAry
//   order) and the centre tile (big_mc) shows that tile's item. From frame 74 on it stops as soon as it lands on the
//   prize won, lights the tile and the centre (turnTableLightEffect) and calls finishTurn.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { getSwf } from '../../art/art';
import { Library, type SpriteDef, type Placement, type Matrix } from '../../art/vector';
import type { Swf } from '../../data/swf';

const FILE = 'fla/dynamic/turnTable.swf';
const NUM_ARY = [5, 9, 10, 1, 11, 12, 6, 13, 14, 2, 15, 16, 7, 17, 18, 3, 19, 20, 8, 21, 22, 4, 23, 24];
const SEARCH_FROM = 74, FPS = 15;

interface Pic { url: string; left: number; top: number; w: number; h: number }   // CSS px, placed by the symbol's origin
interface TextBox { x: number; y: number; w: number; h: number; align: 'left' | 'right' | 'center'; size: number; color: string }
interface Art {
  lib: Library; swf: Swf; w: number; h: number; S: number;
  low: string | null; high: string | null;       // the board's own pictures under and over the tiles
  slots: Map<number, Matrix>; selectAt: Matrix | null;
  smallChar: number; bigChar: number; bigAt: Matrix;
  smallText: TextBox | null; bigText: TextBox | null;
  select: Pic | null; light: Pic[]; smallLightAt: Matrix | null; bigLightAt: Matrix | null;
  pics: Map<string, Pic | null>;
}

let artP: Promise<Art | null> | null = null;
function loadArt(): Promise<Art | null> {
  return artP ??= (async () => {
    const swf = await getSwf(FILE); if (!swf) return null;
    const lib = new Library(swf), main = lib.mainTimeline(), f0 = main.frames[0] ?? [];
    const S = Math.min(2, window.devicePixelRatio || 1);
    for (const pl of f0) await lib.prepare(pl.char);
    const byName = new Map(f0.filter(p => p.name).map(p => [p.name!, p]));
    const sel = byName.get('select2_mc'), big = byName.get('big_mc'), slot1 = byName.get('small1_mc');
    if (!big || !slot1) return null;
    const selectDepth = sel?.depth ?? 26;
    const board = (keep: (p: Placement) => boolean) => {
      const list = f0.filter(p => !p.name && keep(p)); if (!list.length) return null;
      const c = document.createElement('canvas'); c.width = Math.ceil(swf.width * S); c.height = Math.ceil(swf.height * S);
      const g = c.getContext('2d')!;
      for (const p of list) lib.draw(g, p.char, 0, scaled(p.matrix, S), p.cx);
      return c.toDataURL();
    };
    const slots = new Map<number, Matrix>();
    for (let i = 1; i <= 24; i++){ const p = byName.get(`small${i}_mc`); if (p) slots.set(i, p.matrix); }
    const art: Art = {
      lib, swf, w: swf.width, h: swf.height, S,
      low: board(p => p.depth < selectDepth), high: board(p => p.depth > selectDepth),
      slots, selectAt: sel?.matrix ?? null, smallChar: slot1.char, bigChar: big.char, bigAt: big.matrix,
      smallText: textBox(lib, swf, slot1.char), bigText: textBox(lib, swf, big.char),
      select: null, light: [], smallLightAt: byName.get('smalllight_mc')?.matrix ?? null, bigLightAt: byName.get('biglight_mc')?.matrix ?? null,
      pics: new Map(),
    };
    await lib.prepare(slot1.char); await lib.prepare(big.char);
    if (sel){ await lib.prepare(sel.char); art.select = pic(art, sel.char, 0); }
    const lightChar = byName.get('smalllight_mc')?.char ?? byName.get('biglight_mc')?.char;
    if (lightChar !== undefined){ await lib.prepare(lightChar); const n = Math.min(60, lib.frameCount(lightChar)); for (let f = 0; f < n; f++){ const p = pic(art, lightChar, f); if (p) art.light.push(p); } }
    return art;
  })().catch(e => { console.warn('wheel:', e); return null; });
}
const scaled = (m: Matrix, S: number): Matrix => [m[0] * S, m[1] * S, m[2] * S, m[3] * S, m[4] * S, m[5] * S];
// a symbol's frame as a picture, placed by its origin
function pic(art: Art, char: number, frame: number): Pic | null {
  const r = art.lib.render(char, frame, art.S, 1); if (!r) return null;
  return { url: r.canvas.toDataURL(), left: -r.ox / art.S, top: -r.oy / art.S, w: r.canvas.width / art.S, h: r.canvas.height / art.S };
}
// the item's frame of a tile symbol (frames labelled by item id)
function itemPic(art: Art, char: number, id: string): Pic | null {
  const key = `${char}:${id}`;
  if (art.pics.has(key)) return art.pics.get(key)!;
  const d = art.lib.def(char) as SpriteDef | null;
  const f = d?.labels.get(id) ?? (id === 'player.box.hero.a' ? d?.labels.get('.a') : undefined);
  const p = f === undefined ? null : pic(art, char, f);
  art.pics.set(key, p);
  return p;
}
// num_txt: the DefineEditText in the tile symbol (its box, size, colour and alignment)
function textBox(lib: Library, swf: Swf, char: number): TextBox | null {
  const d = lib.def(char) as SpriteDef | null;
  for (const pl of d?.frames[0] ?? []){
    const t = swf.chars.get(pl.char); if (!t || t.code !== 37) continue;
    const b = t.data, nb = b[2] >> 3;
    let bit = 2 * 8 + 5;
    const read = () => { let v = 0; for (let i = 0; i < nb; i++){ v = (v << 1) | ((b[bit >> 3] >> (7 - (bit & 7))) & 1); bit++; } return v & (1 << (nb - 1)) ? v - (1 << nb) : v; };
    const xmin = read() / 20, xmax = read() / 20, ymin = read() / 20, ymax = read() / 20;
    let q = (bit + 7) >> 3;
    const f1 = b[q], f2 = b[q + 1]; q += 2;
    let size = 10, color = '#ffffff', align: TextBox['align'] = 'left';
    if (f1 & 0x01) q += 2;                 // font id
    if (f2 & 0x80){ while (b[q]) q++; q++; } // font class
    if (f1 & 0x01){ size = (b[q] | b[q + 1] << 8) / 20; q += 2; }
    if (f1 & 0x04){ color = `rgba(${b[q]},${b[q + 1]},${b[q + 2]},${b[q + 3] / 255})`; q += 4; }
    if (f1 & 0x02) q += 2;
    if (f2 & 0x20){ align = b[q] === 1 ? 'right' : b[q] === 2 ? 'center' : 'left'; }
    // (Flash's align byte: 0 left, 1 right, 2 center, 3 justify)
    return { x: pl.matrix[4] + xmin, y: pl.matrix[5] + ymin, w: xmax - xmin, h: ymax - ymin, align, size, color };
  }
  return null;
}

export interface WheelSpin { seq: number; wonId: string; wonCount: number; ids: string[]; nums: number[]; kinds: number[] }

export function WheelMovie({ spin, style, onDone, onOver, onOut, iconOf }: {
  spin: WheelSpin | null; style: CSSProperties; onDone: () => void; onOver: (index: number) => void; onOut: () => void; iconOf: (id: string) => string | undefined;
}){
  const [art, setArt] = useState<Art | null | undefined>(undefined);
  useEffect(() => { let live = true; loadArt().then(a => { if (live) setArt(a); }); return () => { live = false; }; }, []);
  // the board for this spin: which prize each tile shows (tempNumAry)
  const [order, setOrder] = useState<number[]>([]);
  const [st, setSt] = useState({ at: 0, big: -1, stopped: false });
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    if (!art || !spin || !spin.ids.length) return;
    const kinds: number[][] = [[], [], [], []];
    spin.kinds.forEach((k, i) => kinds[k >= 1 && k <= 3 ? k - 1 : 3].push(i));
    for (const a of kinds.slice(1)) for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const temp = kinds.flat();
    setOrder(temp);
    const wonIdx = (i: number) => spin.ids[i] === spin.wonId && spin.nums[i] === spin.wonCount;
    const anyWon = temp.some(wonIdx);
    let curNum = 0, curFrame = 1, search = false, steps = 0;
    setSt({ at: 0, big: -1, stopped: false });
    const t = window.setInterval(() => {
      // onEnterFrameFun
      const idx = temp[NUM_ARY[curNum] - 1];
      curNum++; curFrame++; steps++;
      if (curFrame === SEARCH_FROM) search = true;
      const hit = search && idx !== undefined && wonIdx(idx);
      setSt({ at: NUM_ARY[curNum - 1], big: idx ?? -1, stopped: hit });
      // (a prize that isn't on the board, which the server never sends: stop after two more turns anyway)
      if (hit || (!anyWon && steps > SEARCH_FROM + 48)){ clearInterval(t); done.current(); return; }
      if (curNum >= 24) curNum = 0;
    }, 1000 / FPS);
    return () => clearInterval(t);
  }, [art, spin?.seq]);
  // the lights' own animation while they show
  const [lf, setLf] = useState(0);
  useEffect(() => {
    if (!st.stopped || !art || art.light.length < 2) return;
    const t = window.setInterval(() => setLf(f => (f + 1) % art.light.length), 1000 / FPS);
    return () => clearInterval(t);
  }, [st.stopped, art]);

  if (!art) return <div data-v="itemboxUi" style={style}>{art === null ? <div style={{ color: '#fff', padding: 20 }}>The Wheel of Fortune picture (fla/dynamic/turnTable.swf) isn't in the art cache.</div> : null}</div>;
  const place = (p: Pic, x: number, y: number, sx = 1, extra?: CSSProperties) => (
    <img src={p.url} alt="" draggable={false} style={{ position: 'absolute', left: x + p.left * sx, top: y + p.top * sx, width: p.w * sx, height: p.h * sx, pointerEvents: 'none', ...extra }} />
  );
  const text = (b: TextBox | null, x: number, y: number, v: unknown) => b && (
    <div style={{ position: 'absolute', left: x + b.x, top: y + b.y, width: b.w, height: b.h, textAlign: b.align, fontSize: b.size, lineHeight: `${b.h}px`, color: b.color,
      fontFamily: 'Tahoma, Arial, sans-serif', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', pointerEvents: 'none', paddingRight: 2, boxSizing: 'border-box' }}>{v as any}</div>
  );
  const ids = spin?.ids ?? [], nums = spin?.nums ?? [];
  // a prize the movie has no frame for (an item newer than turnTable.swf) shows its shop icon in the tile's place
  const sample = (char: number) => { const d = art.lib.def(char) as SpriteDef | null; const first = d ? [...d.labels.keys()][0] : undefined; return first ? itemPic(art, char, first) : null; };
  const picOf = (char: number, id: string): Pic | null => {
    const p = itemPic(art, char, id); if (p) return p;
    const s = sample(char), url = iconOf(id); if (!s || !url) return null;
    return { ...s, url: new URL('/' + url.replace(/^\/+/, ''), location.href).toString() };
  };
  const slotAt = (n: number) => art.slots.get(n);
  const selM = st.at ? slotAt(st.at) : null;
  const bigIdx = st.big;
  return (
    <div data-v="itemboxUi" style={{ ...style, width: art.w, height: art.h }}>
      {art.low && <img src={art.low} alt="" draggable={false} style={{ position: 'absolute', left: 0, top: 0, width: art.w, height: art.h, pointerEvents: 'none' }} />}
      {art.select && selM && place(art.select, selM[4] + 20, selM[5] + 20)}
      {order.length > 0 && [...art.slots.entries()].map(([n, m]) => {
        const i = order[n - 1]; if (i === undefined) return null;
        const p = picOf(art.smallChar, ids[i]);
        return (
          <div key={n} onMouseEnter={() => onOver(i)} onMouseLeave={onOut}
            style={{ position: 'absolute', left: m[4] - 4, top: m[5] - 4, width: 56, height: 56 }}>
            {p && place(p, 4, 4)}
            {text(art.smallText, 4, 4, nums[i])}
          </div>
        );
      })}
      {st.stopped && art.light.length > 0 && selM && art.smallLightAt && place(art.light[lf], selM[4] - 1.6, selM[5] - 20.5, art.smallLightAt[0])}
      {art.high && <img src={art.high} alt="" draggable={false} style={{ position: 'absolute', left: 0, top: 0, width: art.w, height: art.h, pointerEvents: 'none' }} />}
      {st.stopped && art.light.length > 0 && art.bigLightAt && place(art.light[lf], art.bigLightAt[4], art.bigLightAt[5], art.bigLightAt[0])}
      {bigIdx >= 0 && (() => {
        const p = picOf(art.bigChar, ids[bigIdx]);
        return (
          <div onMouseEnter={() => st.stopped && onOver(bigIdx)} onMouseLeave={onOut} style={{ position: 'absolute', left: art.bigAt[4], top: art.bigAt[5], width: 1, height: 1 }}>
            {p && place(p, 0, 0, 1, { pointerEvents: 'auto' })}
            {text(art.bigText, 0, 0, nums[bigIdx])}
          </div>
        );
      })()}
    </div>
  );
}
