// A skin picture filling a box, under the box's content. A picture with a 9-slice grid (DefineScalingGrid: corners
// keep their size, edges and middle stretch) is drawn into a canvas at the box's exact size in device pixels, the
// nine pieces meeting on whole pixels. CSS border-image would do it too, but at a display scale that isn't a whole
// number (125%, 150%) browsers draw each slice on its own and the joins show as faint lines across buttons, tabs and
// window frames; Flash's scale-9 showed none.
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { SkinImage } from '../../art/art';
import { skinCss } from './skinart';

const images = new Map<string, Promise<HTMLImageElement | null>>();
function load(url: string){
  let p = images.get(url);
  if (!p){ p = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; }); images.set(url, p); }
  return p;
}

const LAYER: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

export function SkinFill({ img, stretch = true, style }: { img: SkinImage; stretch?: boolean; style?: CSSProperties }){
  if (!img.grid) return <span data-skin="" aria-hidden style={{ ...LAYER, ...skinCss(img, stretch), ...style }} />;
  return <NineSlice img={img} style={style} />;
}

function NineSlice({ img, style }: { img: SkinImage; style?: CSSProperties }){
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current; if (!c) return;
    let live = true, last = '';
    const draw = async () => {
      const dpr = window.devicePixelRatio || 1;
      const W = Math.max(1, Math.round(c.offsetWidth * dpr)), H = Math.max(1, Math.round(c.offsetHeight * dpr));
      const key = `${W}x${H}@${img.url}`;
      if (key === last) return; last = key;
      const im = await load(img.url);
      if (!live || !im || last !== key) return;
      c.width = W; c.height = H;
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const sw = im.naturalWidth, sh = im.naturalHeight, kx = sw / (img.w || sw), ky = sh / (img.h || sh);
      const gr = img.grid!;
      // source cuts (picture pixels) and destination cuts (device pixels, whole numbers); corners shrink together
      // when the box is smaller than the two of them
      const sx = [0, Math.round(gr.l * kx), sw - Math.round(gr.r * kx), sw], sy = [0, Math.round(gr.t * ky), sh - Math.round(gr.b * ky), sh];
      let dl = gr.l * dpr, dr = gr.r * dpr, dt = gr.t * dpr, db = gr.b * dpr;
      if (dl + dr > W){ const f = W / (dl + dr); dl *= f; dr *= f; }
      if (dt + db > H){ const f = H / (dt + db); dt *= f; db *= f; }
      const dx = [0, Math.round(dl), W - Math.round(dr), W], dy = [0, Math.round(dt), H - Math.round(db), H];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++){
        const w0 = sx[i + 1] - sx[i], h0 = sy[j + 1] - sy[j], w1 = dx[i + 1] - dx[i], h1 = dy[j + 1] - dy[j];
        if (w0 > 0 && h0 > 0 && w1 > 0 && h1 > 0) g.drawImage(im, sx[i], sy[j], w0, h0, dx[i], dy[j], w1, h1);
      }
    };
    void draw();
    const ro = new ResizeObserver(() => void draw()); ro.observe(c);
    // (a zoom or a move to another screen changes the device pixels without changing the box)
    const onResize = () => void draw(); window.addEventListener('resize', onResize);
    return () => { live = false; ro.disconnect(); window.removeEventListener('resize', onResize); };
  }, [img.url, img.grid?.l, img.grid?.t, img.grid?.r, img.grid?.b]);
  return <canvas data-skin="" ref={ref} aria-hidden style={{ ...LAYER, width: '100%', height: '100%', ...style }} />;
}
