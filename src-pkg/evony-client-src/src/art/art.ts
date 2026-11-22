// Art, loaded the way the Flash client loads it, from the local server (which keeps the art server's files in its
// cache folder):
//   "images/icon/hero/12.png"          a plain image file
//   "fla/dynamic/ui234.swf@copper.png" a symbol (bitmap class) inside a SWF library (EvonyImage, ResourceLoader)
//   "embed:view.MainWin__embed_..."    a bitmap embedded in the player's EvonyClient1921.swf
// Bitmaps from SWFs come back as object URLs (for <img> and CSS) or canvases (for Pixi textures).
import { Swf } from '../data/swf';
import { clientSwf } from '../data/client';

const swfs = new Map<string, Promise<Swf | null>>();
const urls = new Map<string, Promise<string | null>>();
const canvases = new Map<string, Promise<HTMLCanvasElement | null>>();
export const missing = new Set<string>();

export const artUrl = (path: string) => new URL('/' + path.replace(/^\/+/, ''), location.href).toString();

export function getSwf(path: string): Promise<Swf | null> {
  let p = swfs.get(path);
  if (!p){
    p = fetch(artUrl(path)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(b => Swf.parse(b))
      .catch(e => { missing.add(path); console.warn(`art ${path}: ${e.message}`); return null; });
    swfs.set(path, p);
  }
  return p;
}

// A SWF symbol or embedded class as a canvas (bitmaps only; vector symbols come later from art/vector.ts).
export function getCanvas(source: string): Promise<HTMLCanvasElement | null> {
  let p = canvases.get(source);
  if (!p){
    p = (async () => {
      if (source.startsWith('embed:')){
        const s = clientSwf(), id = s.idOf(source.slice(6));
        return id === undefined ? null : s.bitmap(id);
      }
      const at = source.indexOf('@');
      if (at < 0){
        const img = await loadImage(artUrl(source)); if (!img) return null;
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d')!.drawImage(img, 0, 0); return c;
      }
      const swf = await getSwf(source.slice(0, at)); if (!swf) return null;
      const sym = source.slice(at + 1).split('@')[0];
      const id = swf.idOf(sym);
      if (id === undefined){ missing.add(source); return null; }
      return swf.bitmap(id);
    })();
    canvases.set(source, p);
  }
  return p;
}

// A URL an <img> or CSS can use for any source.
export function getUrl(source: string): Promise<string | null> {
  if (!source.startsWith('embed:') && source.indexOf('@') < 0) return Promise.resolve(artUrl(source));
  let p = urls.get(source);
  if (!p){
    p = getCanvas(source).then(c => c ? new Promise<string | null>(res => c.toBlob(b => res(b ? URL.createObjectURL(b) : null), 'image/png')) : null);
    urls.set(source, p);
  }
  return p;
}

export function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { missing.add(url); res(null); }; i.src = url; });
}

// A skin picture: a bitmap class, or a drawn symbol (rendered once), with its 9-slice grid when the SWF gives one
// (DefineScalingGrid: the corners keep their size, the edges and middle stretch).
export interface SkinImage { url: string; w: number; h: number; grid: { l: number; t: number; r: number; b: number } | null }
const skins = new Map<string, Promise<SkinImage | null>>();
const libraries = new WeakMap<Swf, import('./vector').Library>();
export function getSkin(source: string): Promise<SkinImage | null> {
  let p = skins.get(source);
  if (!p){
    p = (async () => {
      let swf: Swf | null, sym: string;
      if (source.startsWith('embed:')){ swf = clientSwf(); sym = source.slice(6); }
      else {
        const at = source.indexOf('@');
        if (at < 0){ const img = await loadImage(artUrl(source)); return img ? { url: artUrl(source), w: img.naturalWidth, h: img.naturalHeight, grid: null } : null; }
        swf = await getSwf(source.slice(0, at)); sym = source.slice(at + 1).split('@')[0];
      }
      if (!swf) return null;
      const id = classId(swf, sym);
      if (id === undefined){ missing.add(source); return null; }
      let c: HTMLCanvasElement | null, grid: SkinImage['grid'] = null;
      if (swf.isBitmap(id)) c = await swf.bitmap(id);
      else {
        const { Library } = await import('./vector');
        let lib = libraries.get(swf); if (!lib){ lib = new Library(swf); libraries.set(swf, lib); }
        await lib.prepare(id);
        const r = lib.render(id, 0, 1, 0); c = r?.canvas ?? null;
        const g = swf.grids.get(id), b = lib.bounds(id, 0);
        if (c && g && b) grid = { l: Math.max(0, Math.round(g.xmin - b.xmin)), t: Math.max(0, Math.round(g.ymin - b.ymin)), r: Math.max(0, Math.round(b.xmax - g.xmax)), b: Math.max(0, Math.round(b.ymax - g.ymax)) };
      }
      if (!c) return null;
      const url = await new Promise<string | null>(res => c!.toBlob(bl => res(bl ? URL.createObjectURL(bl) : null), 'image/png'));
      return url ? { url, w: c.width, h: c.height, grid } : null;
    })().catch(e => { console.warn(`skin ${source}:`, e); return null; });
    skins.set(source, p);
  }
  return p;
}

// A class by name; a style's embedded picture ("_embed_css_..." as the style code names it) is bound in the SWF
// under its owner's name ("evonySkin__embed_css_...", "view.MainWin__embed_css_..."). A picture embedded from
// another SWF's symbol is a class that extends that symbol's class (registerClasses gives the code's classes).
const suffixes = new WeakMap<Swf, Map<string, string>>();
const supers = new WeakMap<Swf, Map<string, string>>();
export function registerClasses(swf: Swf, classes: Array<{ name: string; superName: string }>){
  const m = supers.get(swf) ?? new Map<string, string>();
  for (const c of classes) if (c.superName) m.set(c.name, c.superName);
  supers.set(swf, m); suffixes.delete(swf);
}
export function classId(swf: Swf, name: string): number | undefined {
  const id = swf.idOf(name); if (id !== undefined) return id;
  let full = name;
  if (name.startsWith('_embed_')){
    let m = suffixes.get(swf);
    if (!m){
      m = new Map();
      for (const k of [...swf.classes.keys(), ...(supers.get(swf)?.keys() ?? [])]){ const i = k.indexOf('__embed_'); if (i >= 0) m.set(k.slice(i + 1), k); }
      suffixes.set(swf, m);
    }
    full = m.get(name) ?? name;
  }
  const direct = swf.idOf(full); if (direct !== undefined) return direct;
  const sup = supers.get(swf)?.get(full);
  return sup ? swf.idOf(sup) : undefined;
}
