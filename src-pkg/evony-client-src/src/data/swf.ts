// A small SWF reader for the browser: the tags, the class names bound to characters (SymbolClass), embedded binary
// data (the client's XML tables), and bitmaps decoded into canvases. Used on the player's own EvonyClient1921.swf
// and on the art server's SWF libraries (fla/dynamic/ui234.swf, the skin, building art), the same files the Flash
// client loads. Shapes and sprites are kept as raw tags for the vector renderer (art/vector.ts).

export interface Tag { code: number; data: Uint8Array }

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
// zlib data that may be followed by junk (some SWF tools pad it): DecompressionStream rejects trailing bytes, so on
// failure try the raw deflate body without its 2-byte header and 4-byte checksum.
async function inflateLoose(bytes: Uint8Array): Promise<Uint8Array> {
  try { return await inflate(bytes); } catch {
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Blob([bytes.subarray(2)]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
}

export class Swf {
  readonly tags: Tag[] = [];
  readonly chars = new Map<number, Tag>();
  readonly classes = new Map<string, number>();
  // DefineScalingGrid: the 9-slice rectangle of a sprite (pixels), for skins that stretch
  readonly grids = new Map<number, { xmin: number; xmax: number; ymin: number; ymax: number }>();
  readonly version: number;
  frameRate = 24;
  width = 0; height = 0;
  private jpegTables: Uint8Array | null = null;
  private images = new Map<number, Promise<HTMLCanvasElement | null>>();

  private constructor(body: Uint8Array, version: number){
    this.version = version;
    const nbits = body[0] >> 3;
    // the stage size (twips): RECT xmin xmax ymin ymax
    const bits = new BitReader(body, 0); bits.read(5);
    const xmin = bits.signed(nbits), xmax = bits.signed(nbits), ymin = bits.signed(nbits), ymax = bits.signed(nbits);
    this.width = (xmax - xmin) / 20; this.height = (ymax - ymin) / 20;
    let p = Math.ceil((5 + 4 * nbits) / 8);
    this.frameRate = body[p + 1] + body[p] / 256; p += 4;
    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    while (p + 2 <= body.length){
      const head = dv.getUint16(p, true); p += 2;
      const code = head >> 6; let len = head & 0x3f;
      if (len === 0x3f){ len = dv.getUint32(p, true); p += 4; }
      const data = body.subarray(p, p + len); p += len;
      if (code === 0) break;
      const tag = { code, data };
      this.tags.push(tag);
      if (code === 8) this.jpegTables = data;
      else if (code === 78){
        const id = data[0] | data[1] << 8, n = data[2] >> 3, b = new BitReader(data, 2); b.read(5);
        if (n) this.grids.set(id, { xmin: b.signed(n) / 20, xmax: b.signed(n) / 20, ymin: b.signed(n) / 20, ymax: b.signed(n) / 20 });
      }
      else if (code === 76 || code === 56){
        const n = data[0] | data[1] << 8; let q = 2;
        for (let i = 0; i < n; i++){
          const id = data[q] | data[q + 1] << 8; q += 2;
          let e = q; while (data[e] !== 0 && e < data.length) e++;
          this.classes.set(new TextDecoder().decode(data.subarray(q, e)), id); q = e + 1;
        }
      } else if (DEFINES.has(code)){
        this.chars.set(data[0] | data[1] << 8, tag);
      }
    }
  }

  static async parse(buf: ArrayBuffer): Promise<Swf> {
    const u = new Uint8Array(buf);
    const sig = String.fromCharCode(u[0], u[1], u[2]);
    let body: Uint8Array;
    if (sig === 'FWS') body = u.subarray(8);
    else if (sig === 'CWS') body = await inflateLoose(u.subarray(8));
    else throw new Error(`Unsupported SWF (${sig})`);
    return new Swf(body, u[3]);
  }

  idOf(name: string): number | undefined { return this.classes.get(name); }
  binary(name: string): Uint8Array | null {
    const id = this.classes.get(name); if (id === undefined) return null;
    const t = this.chars.get(id); return t && t.code === 87 ? t.data.subarray(6) : null;
  }
  text(name: string): string | null { const b = this.binary(name); return b ? new TextDecoder().decode(b) : null; }
  isBitmap(id: number){ const t = this.chars.get(id); return !!t && BITMAPS.has(t.code); }

  // A bitmap character as a canvas (straight alpha), or null when the character isn't a bitmap.
  bitmap(id: number): Promise<HTMLCanvasElement | null> {
    let p = this.images.get(id);
    if (!p){ p = this.decode(id).catch(e => { console.warn(`bitmap ${id}:`, e); return null; }); this.images.set(id, p); }
    return p;
  }
  private async decode(id: number): Promise<HTMLCanvasElement | null> {
    const t = this.chars.get(id); if (!t) return null;
    const d = t.data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (t.code === 20 || t.code === 36){
      const fmt = d[2], w = dv.getUint16(3, true), h = dv.getUint16(5, true), alpha = t.code === 36;
      const colors = fmt === 3 ? d[7] + 1 : 0;
      const px = await inflateLoose(d.subarray(fmt === 3 ? 8 : 7));
      const img = new ImageData(w, h), o = img.data;
      if (fmt === 3){
        const pal = alpha ? 4 : 3, stride = (w + 3) & ~3, base = colors * pal;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
          const c = px[base + y * stride + x] * pal, k = (y * w + x) * 4;
          o[k] = px[c]; o[k + 1] = px[c + 1]; o[k + 2] = px[c + 2]; o[k + 3] = alpha ? px[c + 3] : 255;
        }
      } else if (fmt === 4){
        const stride = (w * 2 + 3) & ~3;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
          const v = px[y * stride + x * 2] << 8 | px[y * stride + x * 2 + 1], k = (y * w + x) * 4;
          o[k] = (v >> 10 & 31) * 255 / 31; o[k + 1] = (v >> 5 & 31) * 255 / 31; o[k + 2] = (v & 31) * 255 / 31; o[k + 3] = 255;
        }
      } else {
        for (let i = 0, n = w * h; i < n; i++){
          const a = alpha ? px[i * 4] : 255, k = i * 4;
          if (alpha && a > 0 && a < 255){ o[k] = Math.min(255, px[k + 1] * 255 / a); o[k + 1] = Math.min(255, px[k + 2] * 255 / a); o[k + 2] = Math.min(255, px[k + 3] * 255 / a); }
          else { o[k] = px[k + 1]; o[k + 1] = px[k + 2]; o[k + 2] = px[k + 3]; }
          o[k + 3] = a;
        }
      }
      const c = canvas(w, h); c.getContext('2d')!.putImageData(img, 0, 0); return c;
    }
    if (t.code === 6 || t.code === 21 || t.code === 35 || t.code === 90){
      let img: Uint8Array, alphaData: Uint8Array | null = null;
      if (t.code === 6){
        // the shared JPEGTables come first; with none (or an empty one) the character is a whole JPEG of its own
        const tables = this.jpegTables?.length ? stripEoi(this.jpegTables) : null;
        img = tables ? concat(tables, stripSoi(d.subarray(2))) : d.subarray(2);
      } else if (t.code === 21) img = d.subarray(2);
      else {
        const off = dv.getUint32(2, true), start = t.code === 90 ? 8 : 6;
        img = d.subarray(start, start + off); alphaData = d.subarray(start + off);
      }
      img = fixJpeg(img);
      const bmp = await createImageBitmap(new Blob([img]));
      const c = canvas(bmp.width, bmp.height), g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0); bmp.close();
      const isJpeg = img[0] === 0xff && img[1] === 0xd8;
      if (alphaData && alphaData.length && isJpeg){
        const a = await inflateLoose(alphaData);
        const id2 = g.getImageData(0, 0, c.width, c.height), o = id2.data;
        for (let i = 0, n = c.width * c.height; i < n; i++){
          const al = a[i] ?? 255, k = i * 4;
          // the colours are premultiplied by the alpha in DefineBitsJPEG3
          if (al > 0 && al < 255){ o[k] = Math.min(255, o[k] * 255 / al); o[k + 1] = Math.min(255, o[k + 1] * 255 / al); o[k + 2] = Math.min(255, o[k + 2] * 255 / al); }
          o[k + 3] = al;
        }
        g.putImageData(id2, 0, 0);
      }
      return c;
    }
    return null;
  }
}

const DEFINES = new Set([2, 22, 32, 83, 6, 21, 35, 90, 20, 36, 39, 87, 10, 48, 75, 91, 11, 33, 37, 14, 34, 7, 46, 84, 60]);
export const BITMAPS = new Set([6, 21, 35, 90, 20, 36]);

export function canvas(w: number, h: number){ const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
function concat(a: Uint8Array, b: Uint8Array){ const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function stripEoi(t: Uint8Array){ return t.length >= 2 && t[t.length - 2] === 0xff && t[t.length - 1] === 0xd9 ? t.subarray(0, t.length - 2) : t; }
function stripSoi(t: Uint8Array){ return t.length >= 2 && t[0] === 0xff && t[1] === 0xd8 ? t.subarray(2) : t; }
// Old SWF tools put an extra EOI+SOI (FF D9 FF D8) at the start of JPEG data; browsers reject it.
function fixJpeg(t: Uint8Array){
  if (t.length > 4 && t[0] === 0xff && t[1] === 0xd9 && t[2] === 0xff && t[3] === 0xd8) return t.subarray(4);
  // ...or in the middle, between the tables and the image
  for (let i = 2; i + 3 < t.length && i < 2048; i++){
    if (t[i] === 0xff && t[i + 1] === 0xd9 && t[i + 2] === 0xff && t[i + 3] === 0xd8) return concat(t.subarray(0, i), t.subarray(i + 4));
  }
  return t;
}

export class BitReader {
  private bit = 0;
  constructor(private d: Uint8Array, private pos: number){}
  read(n: number){ let v = 0; for (let i = 0; i < n; i++){ const b = (this.d[this.pos] >> (7 - this.bit)) & 1; v = v * 2 + b; if (++this.bit === 8){ this.bit = 0; this.pos++; } } return v; }
  signed(n: number){ if (!n) return 0; const v = this.read(n); return v >= 2 ** (n - 1) ? v - 2 ** n : v; }
  fixed(n: number){ return this.signed(n) / 65536; }
  align(){ if (this.bit){ this.bit = 0; this.pos++; } }
  get offset(){ return this.pos; }
}
