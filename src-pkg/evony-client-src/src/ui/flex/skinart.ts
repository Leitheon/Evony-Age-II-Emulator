// Skin pictures: a style value naming a class in the skin SWF ({$ref: "..."}) or the client SWF (embed classes), as
// an image (and its 9-slice grid) once loaded. Lookups are synchronous for rendering; a picture that isn't loaded
// yet returns null and the views redraw when it arrives (stylesChanged).
import type { CSSProperties } from 'react';
import { getSkin, type SkinImage } from '../../art/art';
import { stylesChanged } from './skin';

const ready = new Map<string, SkinImage | null>();
const asked = new Set<string>();
let skinSwf: string | null = null;     // the skin SWF's path, once art/skinswf.ts has loaded it

export function setSkinSwf(path: string | null){ skinSwf = path; }

function keyOf(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v.includes('.') ? v : null;
  if (typeof v === 'object' && (v as any).$ref){
    const r = String((v as any).$ref);
    if (r.startsWith('mx.')) return null;       // Flex's own drawn skins (halo): the renderer's defaults stand in
    return r.includes('_embed_') && !skinSwf ? 'embed:' + r : skinSwf ? `${skinSwf}@${r}` : r.includes('_embed_') ? 'embed:' + r : null;
  }
  if (typeof v === 'object' && (v as any).$skin) return String((v as any).$skin);
  return null;
}
export function skinInfo(v: unknown): SkinImage | null {
  const key = keyOf(v);
  if (!key) return null;
  if (ready.has(key)) return ready.get(key)!;
  if (!asked.has(key)){
    asked.add(key);
    getSkin(key).then(s => {
      // a class the skin SWF doesn't have may be the client's own embedded one
      if (!s && key.startsWith(skinSwf + '@') && String((v as any)?.$ref ?? '').includes('_embed_')) return getSkin('embed:' + (v as any).$ref);
      return s;
    }).then(s => { ready.set(key, s); if (s) stylesChanged(); });
  }
  return null;
}
export const skinUrl = (v: unknown) => skinInfo(v)?.url ?? null;
// the same, waiting for it
export function loadSkinInfo(v: unknown): Promise<SkinImage | null> {
  const key = keyOf(v);
  if (!key) return Promise.resolve(null);
  if (ready.has(key)) return Promise.resolve(ready.get(key)!);
  return getSkin(key).then(s => (!s && key.startsWith(skinSwf + '@') && String((v as any)?.$ref ?? '').includes('_embed_')) ? getSkin('embed:' + (v as any).$ref) : s);
}

// The CSS that draws a skin over a whole box: 9-slice when it has a grid, else stretched.
export function skinCss(s: SkinImage, stretch = true): CSSProperties {
  if (s.grid){
    const { l, t, r, b } = s.grid;
    return { borderStyle: 'solid', borderColor: 'transparent', borderWidth: `${t}px ${r}px ${b}px ${l}px`, borderImageSource: `url("${s.url}")`, borderImageSlice: `${t} ${r} ${b} ${l} fill`, borderImageRepeat: 'stretch', boxSizing: 'border-box' };
  }
  return { backgroundImage: `url("${s.url}")`, backgroundSize: stretch ? '100% 100%' : 'auto', backgroundRepeat: 'no-repeat' };
}
